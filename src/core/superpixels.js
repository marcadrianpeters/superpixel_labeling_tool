// Superpixels: SLIC in Lab colour. Every result is connected: one id is one piece, always.
const lin = new Float32Array(256);
for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
const CB = new Float32Array(4097);
for (let i = 0; i <= 4096; i++) { const t = i / 4096; CB[i] = t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; }

export function toLab(rgba, n = rgba.length / 4) {
  const lab = new Float32Array(n * 3);
  for (let i = 0, p = 0, q = 0; i < n; i++, p += 4, q += 3) {
    const r = lin[rgba[p]], g = lin[rgba[p + 1]], b = lin[rgba[p + 2]];
    const x = CB[Math.min(4096, ((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047 * 4096 + 0.5) | 0)];
    const y = CB[Math.min(4096, ((0.2126 * r + 0.7152 * g + 0.0722 * b) * 4096 + 0.5) | 0)];
    const z = CB[Math.min(4096, ((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883 * 4096 + 0.5) | 0)];
    lab[q] = 116 * y - 16; lab[q + 1] = 500 * (x - y); lab[q + 2] = 200 * (y - z);
  }
  return lab;
}

export const MAX_COUNT = 60000; // ids are stored as 16-bit PNG
export function autoCount(w, h) { return Math.max(4, Math.min(6000, Math.round(Math.sqrt(w * h) * 1.6))); }

function shrink(rgba, w, h, f) {
  const W = Math.ceil(w / f), H = Math.ceil(h / f), out = new Uint8ClampedArray(W * H * 4);
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let y = Y * f; y < Math.min(h, Y * f + f); y++) for (let x = X * f; x < Math.min(w, X * f + f); x++) {
      const p = (y * w + x) * 4; r += rgba[p]; g += rgba[p + 1]; b += rgba[p + 2]; n++;
    }
    const q = (Y * W + X) * 4; out[q] = r / n; out[q + 1] = g / n; out[q + 2] = b / n; out[q + 3] = 255;
  }
  return { data: out, w: W, h: H };
}

function slicCore(lab, w, h, count, compactness, iterations, step) {
  const N = w * h, S = Math.max(1, Math.sqrt(N / count));
  const nx = Math.max(1, Math.round(w / S)), ny = Math.max(1, Math.round(h / S)), K = nx * ny;
  const c = new Float32Array(K * 5), adaptive = compactness == null;
  for (let j = 0, k = 0; j < ny; j++) for (let i = 0; i < nx; i++, k++) {
    let bx = Math.min(w - 1, ((i + 0.5) * w / nx) | 0), by = Math.min(h - 1, ((j + 0.5) * h / ny) | 0), best = Infinity, X = bx, Y = by;
    if (S > 4) for (let y = Math.max(1, by - 1); y <= Math.min(h - 2, by + 1); y++) for (let x = Math.max(1, bx - 1); x <= Math.min(w - 2, bx + 1); x++) {
      const p = y * w + x; let g = 0;
      for (let d = 0; d < 3; d++) g += (lab[(p + 1) * 3 + d] - lab[(p - 1) * 3 + d]) ** 2 + (lab[(p + w) * 3 + d] - lab[(p - w) * 3 + d]) ** 2;
      if (g < best) { best = g; X = x; Y = y; }
    }
    const p = (Y * w + X) * 3; c.set([lab[p], lab[p + 1], lab[p + 2], X, Y], k * 5);
  }
  const ids = new Int32Array(N).fill(-1), dist = new Float32Array(N), sum = new Float64Array(K * 6);
  const m2 = new Float32Array(K).fill(adaptive ? 100 : 1); // auto: each piece learns its own colour range (SLIC-zero)
  const sw = (adaptive ? 1 : compactness * compactness) / (S * S), R = Math.ceil(S * 1.5);
  for (let it = 0; it < iterations; it++) {
    dist.fill(Infinity);
    for (let k = 0; k < K; k++) {
      const o = k * 5, L = c[o], A = c[o + 1], B = c[o + 2], cx = c[o + 3], cy = c[o + 4], cw = 1 / m2[k];
      const x0 = Math.max(0, (cx - R) | 0), x1 = Math.min(w - 1, (cx + R) | 0), y1 = Math.min(h - 1, (cy + R) | 0);
      for (let y = Math.max(0, (cy - R) | 0); y <= y1; y++) {
        const dy = (y - cy) * (y - cy);
        for (let x = x0, p = y * w + x0, q = p * 3; x <= x1; x++, p++, q += 3) {
          const a = lab[q] - L, b = lab[q + 1] - A, e = lab[q + 2] - B, dx = x - cx;
          const D = (a * a + b * b + e * e) * cw + (dx * dx + dy) * sw;
          if (D < dist[p]) { dist[p] = D; ids[p] = k; }
        }
      }
    }
    sum.fill(0); const mx = adaptive ? new Float32Array(K) : null;
    for (let p = 0, q = 0, y = 0; y < h; y++) for (let x = 0; x < w; x++, p++, q += 3) {
      const k = ids[p]; if (k < 0) continue; const o = k * 6;
      if (adaptive) { const v = k * 5, d = (lab[q] - c[v]) ** 2 + (lab[q + 1] - c[v + 1]) ** 2 + (lab[q + 2] - c[v + 2]) ** 2; if (d > mx[k]) mx[k] = d; }
      sum[o] += lab[q]; sum[o + 1] += lab[q + 1]; sum[o + 2] += lab[q + 2]; sum[o + 3] += x; sum[o + 4] += y; sum[o + 5]++;
    }
    for (let k = 0; k < K; k++) {
      const n = sum[k * 6 + 5]; if (!n) continue;
      for (let d = 0; d < 5; d++) c[k * 5 + d] = sum[k * 6 + d] / n;
      if (adaptive) m2[k] = Math.max(25, mx[k]);
    }
    step((it + 1) / iterations);
  }
  return { ids, centres: c, m2, sw, S, K };
}

/** Superpixels of an RGBA image. count/compactness null = automatic. */
export function superpixels(rgba, w, h, { count = null, compactness = null, iterations = 8, step = () => {} } = {}) {
  const N = w * h; count = Math.max(1, Math.min(MAX_COUNT, N, count || autoCount(w, h)));
  let f = 1; while (N / (f * f) > 1.6e6 && N / (f * f) / count > 60) f++;
  let ids;
  if (f === 1) ids = slicCore(toLab(rgba), w, h, count, compactness, iterations, v => step(v * 0.9)).ids;
  else { // large photo: find the pieces small, then decide every border pixel in full resolution
    const s = shrink(rgba, w, h, f), r = slicCore(toLab(s.data), s.w, s.h, count, compactness, iterations, v => step(0.1 + v * 0.45)), lo = r.ids, W = s.w, H = s.h, c = r.centres;
    ids = new Int32Array(N); const row = new Uint8ClampedArray(4), cand = new Int32Array(9);
    for (let Y = 0; Y < H; Y++) { if (!(Y & 63)) step(0.55 + 0.35 * Y / H); for (let X = 0; X < W; X++) {
      let n = 0;
      for (let y = Math.max(0, Y - 1); y <= Math.min(H - 1, Y + 1); y++) for (let x = Math.max(0, X - 1); x <= Math.min(W - 1, X + 1); x++) {
        const k = lo[y * W + x]; let has = false; for (let i = 0; i < n; i++) if (cand[i] === k) has = true; if (!has) cand[n++] = k;
      }
      const y1 = Math.min(h, Y * f + f), x1 = Math.min(w, X * f + f);
      for (let y = Y * f; y < y1; y++) for (let x = X * f; x < x1; x++) {
        const p = y * w + x;
        if (n === 1) { ids[p] = cand[0]; continue; }
        row[0] = rgba[p * 4]; row[1] = rgba[p * 4 + 1]; row[2] = rgba[p * 4 + 2];
        const l = toLab(row, 1), fx = (x + 0.5) / f - 0.5, fy = (y + 0.5) / f - 0.5; let best = Infinity, bk = cand[0];
        for (let i = 0; i < n; i++) {
          const k = cand[i], o = k * 5;
          const D = ((l[0] - c[o]) ** 2 + (l[1] - c[o + 1]) ** 2 + (l[2] - c[o + 2]) ** 2) / r.m2[k] + ((fx - c[o + 3]) ** 2 + (fy - c[o + 4]) ** 2) * r.sw;
          if (D < best) { best = D; bk = k; }
        }
        ids[p] = bk;
      }
    } }
  }
  return connect(ids, w, h, Math.max(1, (N / count) >> 2));
}

/** Make every id one connected piece (4-neighbours); pieces under minSize join a neighbour. */
export function connect(src, w, h, minSize = 1) {
  const N = w * h, out = new Uint32Array(N).fill(0xffffffff), stack = new Int32Array(N); let n = 0;
  for (let s = 0; s < N; s++) {
    if (out[s] !== 0xffffffff) continue;
    const id = src[s]; let a = 0, z = 0; stack[z++] = s; out[s] = n;
    while (a < z) {
      const p = stack[a++], x = p % w;
      if (x > 0 && out[p - 1] === 0xffffffff && src[p - 1] === id) { out[p - 1] = n; stack[z++] = p - 1; }
      if (x < w - 1 && out[p + 1] === 0xffffffff && src[p + 1] === id) { out[p + 1] = n; stack[z++] = p + 1; }
      if (p >= w && out[p - w] === 0xffffffff && src[p - w] === id) { out[p - w] = n; stack[z++] = p - w; }
      if (p < N - w && out[p + w] === 0xffffffff && src[p + w] === id) { out[p + w] = n; stack[z++] = p + w; }
    }
    const nb = s % w > 0 ? out[s - 1] : s >= w ? out[s - w] : -1;
    if (z < minSize && nb >= 0) for (let i = 0; i < z; i++) out[stack[i]] = nb; else n++;
  }
  return { ids: out, n };
}

/** New superpixels inside a box, the rest stays; anything the box cut apart gets its own id. */
export function regenerate(rgba, w, h, ids, box, opts) {
  const [x0, y0, x1, y1] = box, bw = x1 - x0, bh = y1 - y0, crop = new Uint8ClampedArray(bw * bh * 4);
  for (let y = 0; y < bh; y++) crop.set(rgba.subarray(((y0 + y) * w + x0) * 4, ((y0 + y) * w + x1) * 4), y * bw * 4);
  const r = superpixels(crop, bw, bh, opts), mix = new Int32Array(ids); let base = 0;
  for (let i = 0; i < ids.length; i++) if (ids[i] >= base) base = ids[i] + 1;
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) mix[(y0 + y) * w + x0 + x] = base + r.ids[y * bw + x];
  return connect(mix, w, h, 4);
}

/** Bounding boxes [x0,y0,x1,y1] (inclusive) per id. */
export function boxes(ids, w, h, n) {
  const b = new Int32Array(n * 4); for (let i = 0; i < n; i++) { b[i * 4] = w; b[i * 4 + 1] = h; b[i * 4 + 2] = -1; b[i * 4 + 3] = -1; }
  for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) {
    const o = ids[p] * 4; if (x < b[o]) b[o] = x; if (y < b[o + 1]) b[o + 1] = y; if (x > b[o + 2]) b[o + 2] = x; b[o + 3] = y;
  }
  return b;
}

/** Two bytes per pixel are enough for up to 65536 pieces: half the memory, half the way to the graphics chip. */
export const pack = (ids, n) => (n <= 65536 && !(ids instanceof Uint16Array) ? new Uint16Array(ids) : ids);
