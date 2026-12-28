// Draws the picture without the graphics chip: the photo as one layer, labels and borders as a second one.
// A stroke only repaints the part it touched, so painting stays quick even on a slow computer.
const BACK = '#1b1d20', EDGE = 131, MARK = 262, LE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

export class Paint2d {
  constructor(view) { this.v = view; this.photo = canvas(1, 1); this.top = canvas(1, 1); this.el = [this.photo, this.top]; this.top.style.imageRendering = 'pixelated'; this.p2 = this.photo.getContext('2d', { alpha: false }); this.t2 = this.top.getContext('2d'); this.levels = []; this.full = true; this.marks = []; this.max = Infinity; }
  close() { this.levels = []; for (const c of this.el) c.remove(); }
  size(w, h, d) { this.photo.width = w; this.photo.height = h; this.W = Math.max(1, Math.round(w / d)); this.H = Math.max(1, Math.round(h / d)); this.top.width = this.W; this.top.height = this.H; this.img = this.t2.createImageData(this.W, this.H); this.px = new Uint32Array(this.img.data.buffer); this.full = true; }
  picture(w, h, rgba) { this.w = w; this.h = h; const c = canvas(w, h); c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.length), w, h), 0, 0); this.levels = [c]; this.full = true; }
  labels() { this.full = true; }
  pieces() { this.full = true; this.marks = []; }
  /** Half, quarter … of the photo: shrinking in steps keeps it smooth and quick. */
  level(s) { let k = 0; while (s <= 0.5 && Math.min(this.w, this.h) >> k > 64) { k++; s *= 2; if (!this.levels[k]) { const a = this.levels[k - 1], c = canvas(Math.max(1, a.width >> 1), Math.max(1, a.height >> 1)); c.getContext('2d').drawImage(a, 0, 0, c.width, c.height); this.levels[k] = c; } } return this.levels[k]; }
  colours() { // every mixture that can occur, once per frame
    const { look: k, edgeA } = this.v, lut = this.lut ||= new Uint32Array(393), pal = i => k.palette[i] || [0, 0, 0], brush = k.active > 0 ? pal(k.active) : [255, 255, 255];
    const put = (i, c, a, e) => { for (let m = 0; m < 3; m++) { let C = c, A = a; const over = (d, b) => { const n = b + A * (1 - b); C = n ? [0, 1, 2].map(j => (d[j] * b + C[j] * A * (1 - b)) / n) : C; A = n; }; if (m) over([255, 255, 255], e); if (m === 2) over(brush, 0.45); const [r, g, b] = C.map(Math.round), o = Math.round(A * 255); lut[i + (m === 1 ? EDGE : m === 2 ? MARK : 0)] = LE ? (o << 24 | b << 16 | g << 8 | r) >>> 0 : (r << 24 | g << 16 | b << 8 | o) >>> 0; } };
    put(0, [0, 0, 0], 0, edgeA); for (let c = 1; c < 33; c++) { put(c, pal(c), k.alpha, edgeA * 0.3); put(c + 32, pal(c), 1 - (1 - k.alpha) * 0.1, edgeA * 0.3); put(c + 64, pal(c), 0.62, edgeA); put(c + 96, pal(c), 0.06, edgeA); } put(129, [255, 255, 255], 0.45, edgeA); put(130, [0, 0, 0], 0.45, edgeA); return lut;
  }
  paint(moved, dirty, infoDirty) {
    const v = this.v, d = v.dpr; if (!v.doc) { this.p2.fillStyle = BACK; this.p2.fillRect(0, 0, this.photo.width, this.photo.height); this.t2.clearRect(0, 0, this.W, this.H); this.full = true; return; }
    if (moved || this.full) { const p = this.p2, c = this.level(v.scale); p.fillStyle = BACK; p.fillRect(0, 0, this.photo.width, this.photo.height); p.imageSmoothingEnabled = v.scale < 2 * d; p.imageSmoothingQuality = 'low'; p.drawImage(c, v.x, v.y, this.w * v.scale, this.h * v.scale); }
    if (!v.doc.ids) { this.t2.clearRect(0, 0, this.W, this.H); return; }
    let r = null; const s = v.scale / d, X = v.x / d, Y = v.y / d, add = (x0, y0, x1, y1) => { const q = [Math.floor(x0 * s + X) - 3, Math.floor(y0 * s + Y) - 3, Math.ceil((x1 + 1) * s + X) + 3, Math.ceil((y1 + 1) * s + Y) + 3]; r = r ? [Math.min(r[0], q[0]), Math.min(r[1], q[1]), Math.max(r[2], q[2]), Math.max(r[3], q[3])] : q; };
    if (moved || this.full || infoDirty === 'all') r = [0, 0, this.W, this.H]; else { if (dirty) add(...dirty); if (infoDirty) for (const l of [this.marks, v.marked]) for (const i of l) { const o = i * 4, b = v.doc.box; add(b[o], b[o + 1], b[o + 2], b[o + 3]); } }
    this.marks = v.marked; this.full = false; if (!r) return; const x0 = Math.max(0, r[0]), y0 = Math.max(0, r[1]), x1 = Math.min(this.W, r[2]), y1 = Math.min(this.H, r[3]); if (x1 <= x0 || y1 <= y0) return; this.layer(x0, y0, x1, y1, s, X, Y); this.t2.putImageData(this.img, 0, 0, x0, y0, x1 - x0, y1 - y0);
  }
  layer(x0, y0, x1, y1, s, X, Y) {
    const { doc, look: k, info } = this.v, { ids, labels, w, h } = doc, out = this.px, lut = this.colours(), W = this.W, n = x1 - x0, col = new Int32Array(n + 2), row = y => Math.max(0, Math.min(h - 1, Math.floor((y + 0.5 - Y) / s))) * w, on = k.labels, edges = k.edges, sug = k.suggest, open = k.open;
    for (let x = -1; x <= n; x++) col[x + 1] = Math.max(0, Math.min(w - 1, Math.floor((x0 + x + 0.5 - X) / s)));
    const inX0 = Math.max(x0, Math.ceil(X - 0.5)), inX1 = Math.min(x1, Math.ceil(X + w * s - 0.5));
    for (let y = y0; y < y1; y++) {
      const o = y * W; if (y + 0.5 < Y || y + 0.5 >= Y + h * s || inX1 <= inX0) { out.fill(0, o + x0, o + x1); continue; } if (inX0 > x0) out.fill(0, o + x0, o + inX0); if (inX1 < x1) out.fill(0, o + inX1, o + x1);
      const up = row(y - 1), at = row(y), down = row(y + 1);
      for (let x = inX0; x < inX1; x++) {
        const j = x - x0 + 1, c = col[j], p = at + c, l = labels[p], i = ids[p], q = i * 4; let t = 0;
        if (l) { if (on) t = labels[at + col[j + 1]] !== l || labels[at + col[j - 1]] !== l || labels[up + c] !== l || labels[down + c] !== l ? l + 32 : l; }
        else if (sug && info[q]) t = info[q] + ((x + y + 1) % 8 < 1 + 3 * info[q + 1] / 255 ? 64 : 96); else if (open) t = (x + y + 1) % 8 < 4 ? 129 : 130;
        if (info[q + 2]) { out[o + x] = info[ids[at + col[j + 1]] * 4 + 2] && info[ids[at + col[j - 1]] * 4 + 2] && info[ids[up + c] * 4 + 2] && info[ids[down + c] * 4 + 2] ? lut[MARK + t] : 0xffffffff; continue; }
        out[o + x] = lut[edges && (ids[at + col[j + 1]] !== i || ids[down + c] !== i) ? EDGE + t : t];
      }
    }
  }
}
