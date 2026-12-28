import { connect } from './superpixels.js';
import { crc32 } from './png.js';

/** COCO's compressed run-length string (column by column), readable by pycocotools. */
export function rle(mask, w, h) {
  const c = []; let v = 0, n = 0;
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++) { const m = mask[y * w + x] ? 1 : 0; if (m !== v) { c.push(n); n = 0; v = m; } n++; }
  c.push(n); return rleString(c);
}
/** One annotation per connected region, still without numbers. */
export function regions(labels, w, h) {
  const r = connect(labels, w, h, 1), b = new Map();
  for (let p = 0; p < labels.length; p++) if (labels[p]) {
    const x = p % w, y = (p / w) | 0; let e = b.get(r.ids[p]); if (!e) b.set(r.ids[p], e = { cls: labels[p], x0: x, y0: y, x1: x, y1: y, n: 0 });
    if (x < e.x0) e.x0 = x; if (x > e.x1) e.x1 = x; e.y1 = y; e.n++;
  }
  return [...b].map(([k, e]) => ({ category_id: e.cls, iscrowd: 0, area: e.n, bbox: [e.x0, e.y0, e.x1 - e.x0 + 1, e.y1 - e.y0 + 1], segmentation: { size: [h, w], counts: rleBox({ w, h, get: p => r.ids[p] === k }, e) } })); // the box part is walked per region, the empty rest is added as runs
}
/** items: [{name, w, h, regions}] */
export function cocoFile(items, classes) {
  const out = { images: [], annotations: [], categories: classes.map(c => ({ id: c.id, name: c.name })) }; let id = 1;
  items.forEach((it, i) => { out.images.push({ id: i + 1, file_name: it.name, width: it.w, height: it.h }); for (const r of it.regions) out.annotations.push({ id: id++, image_id: i + 1, ...r }); }); return out;
}
/** items: async iterable of {name,w,h,labels} */
export async function coco(items, classes) { const l = []; for await (const it of items) l.push({ ...it, regions: regions(it.labels, it.w, it.h) }); return cocoFile(l, classes); }
function rleBox(m, e) {
  const c = []; let v = 0, n = e.x0 * m.h; const push = (bit, k) => { if (!k) return; if (bit !== v) { c.push(n); n = 0; v = bit; } n += k; };
  for (let x = e.x0; x <= e.x1; x++) { push(0, e.y0); for (let y = e.y0; y <= e.y1; y++) push(m.get(y * m.w + x) ? 1 : 0, 1); push(0, m.h - 1 - e.y1); }
  push(0, (m.w - 1 - e.x1) * m.h); c.push(n); return rleString(c);
}
function rleString(c) {
  let s = ''; for (let i = 0; i < c.length; i++) { let x = c[i]; if (i > 2) x -= c[i - 2]; let more = true; while (more) { let k = x & 31; x >>= 5; more = k & 16 ? x !== -1 : x !== 0; if (more) k |= 32; s += String.fromCharCode(k + 48); } } return s;
}
/** Plain zip without compression (PNG is already packed). files: [[path, Uint8Array]] */
export function zip(files) {
  const te = new TextEncoder(), parts = [], dir = []; let off = 0;
  for (const [name, data] of files) {
    const n = te.encode(name), crc = (crc32(data) ^ 0xffffffff) >>> 0, l = new DataView(new ArrayBuffer(30)), d = new DataView(new ArrayBuffer(46));
    l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint16(6, 0x800, true); l.setUint16(12, 33, true); l.setUint32(14, crc, true); l.setUint32(18, data.length, true); l.setUint32(22, data.length, true); l.setUint16(26, n.length, true);
    d.setUint32(0, 0x02014b50, true); d.setUint16(4, 20, true); d.setUint16(6, 20, true); d.setUint16(8, 0x800, true); d.setUint16(14, 33, true); d.setUint32(16, crc, true); d.setUint32(20, data.length, true); d.setUint32(24, data.length, true); d.setUint16(28, n.length, true); d.setUint32(42, off, true);
    parts.push(new Uint8Array(l.buffer), n, data); dir.push(new Uint8Array(d.buffer), n); off += 30 + n.length + data.length;
  }
  const e = new DataView(new ArrayBuffer(22)), size = dir.reduce((s, p) => s + p.length, 0);
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...dir, new Uint8Array(e.buffer)], { type: 'application/zip' });
}
