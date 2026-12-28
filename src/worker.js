// All slow work happens here, so the picture never stutters. Nothing in this file can reach a network.
import UTIF from 'utif2';
import { superpixels, regenerate, connect, boxes, pack } from './core/superpixels.js';
import { encodePng, decodePng } from './core/png.js';
import { features, train, suggest, samples, join } from './core/learn.js';
import { regions, cocoFile, zip } from './core/export.js';
import { example } from './demo.js';

for (const k of ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts']) try { self[k] = undefined; } catch { /* already gone */ }
const u8 = async f => new Uint8Array(await f.arrayBuffer());

function stretch(d, n, ch, keep = ch) { // more than 8 bits: spread the values that are really used
  const h = new Uint32Array(65536), step = Math.max(1, Math.floor(n * ch / 2e6)); let c = 0; for (let i = 0; i < n * ch; i += step) { if (ch > 3 && i % ch === 3) continue; h[d[i]]++; c++; }
  let lo = 0, hi = 65535, s = 0; for (; lo < 65535 && (s += h[lo]) < c * 0.002; lo++); s = 0; for (; hi > lo + 1 && (s += h[hi]) < c * 0.002; hi--);
  const o = new Uint8ClampedArray(n * 4), k = 255 / Math.max(1, hi - lo);
  for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) o[i * 4 + j] = (d[i * ch + (keep > 2 ? j : 0)] - lo) * k; o[i * 4 + 3] = 255; } return o;
}
/** Width and height from the first bytes, before anything big is unpacked. null = not known. */
async function measure(file) {
  const b = new Uint8Array(await file.slice(0, 262144).arrayBuffer()), v = new DataView(b.buffer); if (b.length > 24 && b[0] === 137 && b[1] === 80) return [v.getUint32(16), v.getUint32(20)];
  if (b[0] === 255 && b[1] === 216) for (let o = 2; o + 9 < b.length && b[o] === 255;) { const m = b[o + 1]; if (m >= 192 && m < 208 && ![196, 200, 204].includes(m)) return [v.getUint16(o + 7), v.getUint16(o + 5)]; o += 2 + v.getUint16(o + 2); } return null;
}
const mp = (w, h) => Math.round(w * h / 1e6);
function fits(w, h, most) { if (w * h > most) throw new Error(`it has ${mp(w, h)} megapixels, this browser can handle about ${Math.round(most / 1e6)}. Save it smaller or cut it into parts, then it opens.`); }
export async function readImage(file, most = Infinity) {
  const name = file.name.toLowerCase(), head = new Uint8Array(await file.slice(0, 32).arrayBuffer()), m = await measure(file); if (m) fits(...m, most);
  if (/\.tiff?$/.test(name)) {
    const b = await file.arrayBuffer(), ifds = UTIF.decode(b), t = ifds.reduce((a, c) => ((c.t256?.[0] || 0) * (c.t257?.[0] || 0) > (a.t256?.[0] || 0) * (a.t257?.[0] || 0) ? c : a)); fits(t.t256?.[0] || 0, t.t257?.[0] || 0, most); UTIF.decodeImage(b, t);
    const w = t.width, h = t.height, bits = t.t258?.[0] || 1, ch = t.t277?.[0] || 1;
    if (bits === 16 && t.t339?.[0] !== 3) return { w, h, rgba: stretch(new Uint16Array(t.data.slice().buffer, 0, w * h * ch), w * h, ch) };
    const rgba = new Uint8ClampedArray(UTIF.toRGBA8(t)); for (let i = 3; i < rgba.length; i += 4) rgba[i] = 255; return { w, h, rgba };
  }
  if (/\.png$/.test(name) && head[24] === 16) try { const p = await decodePng(await u8(file)); return { w: p.w, h: p.h, rgba: stretch(p.data, p.w * p.h, p.channels) }; } catch { /* the browser can still show it */ }
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image', colorSpaceConversion: 'none' }), { width: w, height: h } = bmp; fits(w, h, most); // turned as the camera meant it
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0); bmp.close(); return { w, h, rgba: g.getImageData(0, 0, w, h).data };
}
async function mask(bytes, w, h) { // {data} or {problem}
  if (!bytes) return {}; try { const p = await decodePng(bytes); if (p.w !== w || p.h !== h) return { problem: 'size' }; if (p.channels === 1) return { data: p.data }; const d = new Uint8Array(w * h); for (let i = 0; i < d.length; i++) d[i] = p.data[i * p.channels]; return { data: d }; } catch { return { problem: 'damaged' }; }
}
async function kept(labels, old, w, h) { // the labels on the disk, or those of the old tool
  const m = await mask(labels, w, h); if (m.data) return { data: Uint8Array.from(m.data), from: 'labels' };
  if (old) { const o = await mask(old, w, h); if (o.data) return { data: Uint8Array.from(o.data, v => (v ? 1 : 0)), from: 'old', problem: m.problem }; } return { data: null, from: null, problem: m.problem };
}
/** Width and height as the picture is shown. */
async function sizeOf(file) {
  if (/\.tiff?$/i.test(file.name)) { const l = UTIF.decode(await file.arrayBuffer()).map(t => [t.t256?.[0] || 0, t.t257?.[0] || 0]); return l.reduce((a, c) => (c[0] * c[1] > a[0] * a[1] ? c : a)); }
  const b = await createImageBitmap(file, { imageOrientation: 'from-image' }), r = [b.width, b.height]; b.close(); return r;
}
const png16 = (r, w, h) => (r.n <= 65536 ? encodePng(r.ids, w, h, { bits: 16 }) : null);

const jobs = {
  /** The photo first, then the pieces, then what the proposals need; the file for the disk comes last. */
  async open({ file, labels, old, sp, most, only }, { step, part }) {
    const { w, h, rgba } = await readImage(file, most); step(0.15); if (!only) part('picture', { w, h, rgba: rgba.slice() });
    const m = only ? {} : await kept(labels, old, w, h), counts = new Float64Array(256), map = m.data || (only ? null : new Uint8Array(w * h)); if (map) for (let p = 0; p < map.length; p++) counts[map[p]]++; step(0.2);
    const s = await mask(sp, w, h); let r, fresh = false; if (s.data) { let n = 0; for (let p = 0; p < s.data.length; p++) if (s.data[p] >= n) n = s.data[p] + 1; r = { ids: s.data, n }; } else { r = superpixels(rgba, w, h, { step: v => step(0.2 + v * 0.7) }); fresh = true; }
    r.ids = pack(r.ids, r.n); if (only) return { made: await png16(r, w, h) }; step(0.95); part('pieces', { w, h, labels: map, counts, from: m.from, problem: m.problem, ids: r.ids.slice(), n: r.n, box: boxes(r.ids, w, h, r.n) });
    part('feat', features(rgba, w, h, r.ids, r.n)); return { made: fresh ? await png16(r, w, h) : null };
  },
  async regen({ rgba, w, h, ids, box, opts }, { step, part }) {
    const whole = box[0] <= 0 && box[1] <= 0 && box[2] >= w && box[3] >= h, o = { ...opts, step: v => step(v * 0.9) }, r = whole ? superpixels(rgba, w, h, o) : regenerate(rgba, w, h, ids, box, o); r.ids = pack(r.ids, r.n);
    part('pieces', { ids: r.ids.slice(), n: r.n, box: boxes(r.ids, w, h, r.n) }); part('feat', features(rgba, w, h, r.ids, r.n)); return { png: await png16(r, w, h) };
  },
  pieces({ ids, n, w, h }) { return png16({ ids, n }, w, h); },
  /** Everything it learns from comes with the question; this image counts three times. */
  suggest({ feat: f, cls, valid, others }) {
    if (f.n !== cls.length) return null; const own = samples(f, cls), all = join([own, own, own, ...others]);
    const ok = new Set(valid), keep = [...all.y.keys()].filter(i => ok.has(all.y[i])), F = all.X.length / Math.max(1, all.y.length), X = new Float32Array(keep.length * F), y = new Uint8Array(keep.length); keep.forEach((i, j) => { X.set(all.X.subarray(i * F, i * F + F), j * F); y[j] = all.y[i]; });
    if (new Set(y).size < 2) return null; return { ...suggest(train(X, y), f, cls), classes: [...new Set(y)], learned: others.length };
  },
  async example({ i }) { const e = example(i, 1200, 900, i > 1), c = new OffscreenCanvas(e.w, e.h); c.getContext('2d').putImageData(new ImageData(e.rgba, e.w, e.h), 0, 0); return u8(await c.convertToBlob({ type: 'image/png' })); },
  /** Small connected pieces of a class: worth a look, never changed. */
  small({ labels, w, h }) { const r = connect(labels, w, h, 1), a = new Uint32Array(r.n), at = new Uint32Array(r.n), out = [], max = w * h * 0.0015; for (let p = 0; p < labels.length; p++) { const k = r.ids[p]; if (!a[k]++) at[k] = p; } for (let k = 0; k < r.n; k++) if (a[k] < max && labels[at[k]]) out.push([at[k] % w, (at[k] / w) | 0, a[k]]); return out.sort((x, y) => y[2] - x[2]); },
  encode({ labels, w, h }) { return encodePng(labels, w, h); }, // plain grey: every tool reads the class number, OpenCV would turn a palette into colours
  async thumb({ file }) { const b = await createImageBitmap(file, { resizeWidth: 156, imageOrientation: 'from-image' }), c = new OffscreenCanvas(b.width, b.height); c.getContext('2d').drawImage(b, 0, 0); b.close(); return c.convertToBlob({ type: 'image/jpeg', quality: 0.8 }); },
  /** Is this class painted anywhere in the labels on the disk? */
  async uses({ labels, old, id }) { if (labels) try { const p = await decodePng(labels), ch = p.channels; for (let i = 0; i < p.data.length; i += ch) if (p.data[i] === id) return true; return false; } catch { /* a damaged file counts as no labels */ } if (id !== 1 || !old) return false; try { return (await decodePng(old)).data.some(Boolean); } catch { return false; } },
  /** One image for the export: mask and regions. null = nothing labelled. */
  async pack({ name, file, labels, old, raw, w, h }, { step }) {
    if (!raw) { [w, h] = await sizeOf(file); raw = (await kept(labels, old, w, h)).data; } if (!raw) return null; step(0.3); let open = 0; for (let p = 0; p < raw.length; p++) if (!raw[p]) open++;
    if (open === raw.length) return null; const r = regions(raw, w, h); step(0.7); return { name, w, h, open, regions: r, png: await encodePng(raw, w, h) };
  },
  bundle({ items, classes, files, zipped }) { const all = [...files, ['coco.json', new TextEncoder().encode(JSON.stringify(cocoFile(items, classes)))]]; return zipped ? zip(all) : all.at(-1)[1]; },
};
const buffers = r => { const l = []; if (r && typeof r === 'object' && !(r instanceof Blob)) for (const v of ArrayBuffer.isView(r) ? [r] : Object.values(r)) if (ArrayBuffer.isView(v) && !l.includes(v.buffer)) l.push(v.buffer); return l; };
self.onmessage = async ({ data: { id, op, args } }) => {
  const say = { step: (step, text) => self.postMessage({ id, step, text }), part: (part, r) => self.postMessage({ id, part, r }, buffers(r)) };
  try { const r = await jobs[op](args, say); self.postMessage({ id, r }, buffers(r)); } catch (e) { const memory = e instanceof RangeError || /memory|allocation/i.test(e.message || ''); self.postMessage({ id, memory, error: e.message || String(e) }); }
};
self.postMessage({ id: 0 }); // alive
