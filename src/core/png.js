// PNG for masks: exact values in and out (a canvas would change them). Uses the built-in zlib streams.
const crcT = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
export function crc32(b, c = 0xffffffff) { for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return c; }
const pipe = async (bytes, S) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(S)).arrayBuffer());
const SIG = [137, 80, 78, 71, 13, 10, 26, 10];

function chunk(type, data) {
  const o = new Uint8Array(12 + data.length), v = new DataView(o.buffer); v.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) o[4 + i] = type.charCodeAt(i); o.set(data, 8);
  v.setUint32(8 + data.length, (crc32(o.subarray(4, 8 + data.length)) ^ 0xffffffff) >>> 0); return o;
}
/** data: Uint8Array (8 bit) or Uint16Array/Uint32Array with bits:16. palette: [[r,g,b],…] keeps the index as pixel value. */
export async function encodePng(data, w, h, { bits = 8, palette = null } = {}) {
  const bpp = bits / 8, row = w * bpp, raw = new Uint8Array(h * (row + 1));
  for (let y = 0; y < h; y++) {
    const o = y * (row + 1); raw[o] = y ? 2 : 0; // "up" filter: masks repeat from row to row
    for (let x = 0; x < w; x++) {
      const v = data[y * w + x], u = y ? data[(y - 1) * w + x] : 0;
      if (bits === 8) raw[o + 1 + x] = v - u; else { raw[o + 1 + 2 * x] = (v >> 8) - (u >> 8); raw[o + 2 + 2 * x] = v - u; }
    }
  }
  const hd = new Uint8Array(13), v = new DataView(hd.buffer); v.setUint32(0, w); v.setUint32(4, h); hd[8] = bits; hd[9] = palette ? 3 : 0;
  const parts = [new Uint8Array(SIG), chunk('IHDR', hd)];
  if (palette) parts.push(chunk('PLTE', Uint8Array.from(palette.flat())));
  parts.push(chunk('IDAT', await pipe(raw, new CompressionStream('deflate'))), chunk('IEND', new Uint8Array(0)));
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
/** Returns {w,h,bits,channels,data,palette}: raw samples, first channel first. */
export async function decodePng(b) {
  if (SIG.some((x, i) => b[i] !== x)) throw new Error('not a PNG');
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength); let o = 8, w, h, bits, type, lace, palette = null; const idat = [];
  while (o + 8 <= b.length) {
    const len = dv.getUint32(o), t = String.fromCharCode(b[o + 4], b[o + 5], b[o + 6], b[o + 7]), d = b.subarray(o + 8, o + 8 + len);
    if (t === 'IHDR') { w = dv.getUint32(o + 8); h = dv.getUint32(o + 12); bits = d[8]; type = d[9]; lace = d[12]; }
    else if (t === 'PLTE') { palette = []; for (let i = 0; i < len; i += 3) palette.push([d[i], d[i + 1], d[i + 2]]); }
    else if (t === 'IDAT') idat.push(d); else if (t === 'IEND') break;
    o += 12 + len;
  }
  if (lace) throw new Error('interlaced PNG');
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type], raw = await pipe(new Blob(idat), new DecompressionStream('deflate'));
  const row = Math.ceil(w * ch * bits / 8), bp = Math.max(1, ch * bits >> 3), px = new Uint8Array(row * h);
  if (raw.length < h * (row + 1)) throw new Error('damaged PNG');
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)], s = y * (row + 1) + 1, q = y * row;
    for (let x = 0; x < row; x++) {
      const a = x >= bp ? px[q + x - bp] : 0, u = y ? px[q + x - row] : 0, c = x >= bp && y ? px[q + x - row - bp] : 0; let p = 0;
      if (f === 1) p = a; else if (f === 2) p = u; else if (f === 3) p = (a + u) >> 1;
      else if (f === 4) { const e = a + u - c, pa = Math.abs(e - a), pb = Math.abs(e - u), pc = Math.abs(e - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
      px[q + x] = raw[s + x] + p;
    }
  }
  const n = w * h * ch; let data;
  if (bits === 8) data = px;
  else if (bits === 16) { data = new Uint16Array(n); for (let i = 0; i < n; i++) data[i] = px[2 * i] << 8 | px[2 * i + 1]; }
  else { data = new Uint8Array(n); const m = (1 << bits) - 1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = px[y * row + (x * bits >> 3)] >> (8 - bits - (x * bits & 7)) & m; }
  return { w, h, bits, channels: ch, data, palette };
}
