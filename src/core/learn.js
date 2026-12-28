// Learns while you label: a small forest on superpixel features, trained in moments on this device.
import { toLab } from './superpixels.js';
export const F = 13;

/** Features per superpixel plus its neighbours (for smoothing). */
export function features(rgba, w, h, ids, n) {
  const lab = toLab(rgba), s = new Float64Array(n * 10), N = w * h; let mL = 0;
  const pair = new Map(), meet = (i, j) => { const k = i < j ? i * n + j : j * n + i; pair.set(k, (pair.get(k) || 0) + 1); };
  for (let y = 0, p = 0, q = 0; y < h; y++) for (let x = 0; x < w; x++, p++, q += 3) {
    const i = ids[p], o = i * 10, L = lab[q], a = lab[q + 1], b = lab[q + 2]; mL += L;
    s[o] += L; s[o + 1] += a; s[o + 2] += b; s[o + 3] += L * L; s[o + 4] += a * a; s[o + 5] += b * b; s[o + 6] += x; s[o + 7] += y; s[o + 8]++;
    if (x + 1 < w) { s[o + 9] += Math.abs(lab[q + 3] - L); if (ids[p + 1] !== i) meet(i, ids[p + 1]); }
    if (y + 1 < h) { s[o + 9] += Math.abs(lab[q + 3 * w] - L); if (ids[p + w] !== i) meet(i, ids[p + w]); }
  }
  mL /= N;
  const f = new Float32Array(n * F), near = new Float32Array(n * 3), deg = new Float32Array(n), edges = new Float32Array(pair.size * 3); let e = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 10, v = i * F, c = s[o + 8] || 1;
    for (let d = 0; d < 3; d++) { f[v + d] = s[o + d] / c; f[v + 3 + d] = Math.sqrt(Math.max(0, s[o + 3 + d] / c - (s[o + d] / c) ** 2)); }
    { const k = 60 / (f[v] + 16); f[v + 1] *= k; f[v + 2] *= k; } // colour that stays the same in shadow and in light
    f[v + 6] = s[o + 9] / c; f[v + 7] = s[o + 6] / c / w; f[v + 8] = s[o + 7] / c / h; f[v + 9] = f[v] - mL; { f[v] = f[v + 9]; const k = 60 / (mL + 16); f[v + 3] *= k; f[v + 6] *= k; } // brightness only against this image's own average
  }
  for (const [k, len] of pair) {
    const i = Math.floor(k / n), j = k % n; edges[e++] = i; edges[e++] = j; edges[e++] = len; deg[i] += len; deg[j] += len;
    for (let d = 0; d < 3; d++) { near[i * 3 + d] += len * f[j * F + d]; near[j * 3 + d] += len * f[i * F + d]; }
  }
  for (let i = 0; i < n; i++) for (let d = 0; d < 3; d++) f[i * F + 10 + d] = deg[i] ? near[i * 3 + d] / deg[i] : f[i * F + d];
  return { f, edges, deg, n };
}

function random(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** X: rows of F features, y: class per row. */
export function train(X, y, { trees = 40, depth = 12, seed = 1 } = {}) {
  const n = y.length, classes = [...new Set(y)].sort((a, b) => a - b), C = classes.length, yi = Uint8Array.from(y, v => classes.indexOf(v)), r = random(seed), forest = [];
  const by = classes.map(() => []); yi.forEach((c, i) => by[c].push(i)); const per = Math.min(250, Math.max(20, Math.ceil(n / C)));
  for (let t = 0; t < trees; t++) {
    const bag = [], nodes = []; for (const l of by) for (let i = 0; i < per; i++) bag.push(l[(r() * l.length) | 0]); // equal say for every class
    const grow = (rows, d) => {
      const me = nodes.length, cnt = new Float32Array(C), node = { p: null, k: 0, v: 0, a: 0, b: 0 }; for (const i of rows) cnt[yi[i]]++; nodes.push(node);
      let best = -1, bk, bv;
      if (!cnt.some(c => c === rows.length) && d < depth) for (let c = 0; c < 6; c++) {
        const k = (r() * F) | 0; let lo = Infinity, hi = -Infinity; for (const i of rows) { const v = X[i * F + k]; if (v < lo) lo = v; if (v > hi) hi = v; } if (hi <= lo) continue;
        for (let q = 0; q < 2; q++) {
          const v = lo + r() * (hi - lo), L = new Float32Array(C); let nl = 0; for (const i of rows) if (X[i * F + k] <= v) { L[yi[i]]++; nl++; }
          const nr = rows.length - nl; if (!nl || !nr) continue; let g = 0; for (let z = 0; z < C; z++) g += L[z] * L[z] / nl + (cnt[z] - L[z]) ** 2 / nr; if (g > best) { best = g; bk = k; bv = v; }
        }
      }
      if (best < 0) { node.p = cnt.map(c => c / rows.length); return me; }
      node.k = bk; node.v = bv; node.a = grow(rows.filter(i => X[i * F + bk] <= bv), d + 1); node.b = grow(rows.filter(i => X[i * F + bk] > bv), d + 1); return me;
    };
    grow(bag, 0); forest.push(nodes);
  }
  return { forest, classes };
}

/** Suggest a class and a certainty (0 to 255) per superpixel. known: class per superpixel or 0. */
export function suggest(model, feat, known = null) {
  const { forest, classes } = model, { f, edges, deg, n } = feat, C = classes.length, P = new Float32Array(n * C);
  for (let i = 0; i < n; i++) {
    const v = i * F, k = known && known[i] ? classes.indexOf(known[i]) : -1; if (k >= 0) { P[i * C + k] = 1; continue; }
    for (const t of forest) { let q = t[0]; while (!q.p) q = t[f[v + q.k] <= q.v ? q.a : q.b]; for (let c = 0; c < C; c++) P[i * C + c] += q.p[c] / forest.length; }
  }
  let Q = P.slice(); // neighbours of like colour pull towards the same class
  for (let it = 0; it < 4; it++) {
    const M = new Float32Array(n * C), R = new Float32Array(n * C);
    for (let e = 0; e < edges.length; e += 3) {
      const i = edges[e], j = edges[e + 1], a = i * F, b = j * F, d = (f[a] - f[b]) ** 2 + (f[a + 1] - f[b + 1]) ** 2 + (f[a + 2] - f[b + 2]) ** 2, wt = edges[e + 2] * Math.exp(-d / 120);
      for (let c = 0; c < C; c++) { M[i * C + c] += wt / deg[i] * Q[j * C + c]; M[j * C + c] += wt / deg[j] * Q[i * C + c]; }
    }
    for (let i = 0; i < n; i++) {
      if (known && known[i]) { for (let c = 0; c < C; c++) R[i * C + c] = P[i * C + c]; continue; }
      let s = 0; for (let c = 0; c < C; c++) s += R[i * C + c] = (P[i * C + c] + 0.02) * Math.exp(2.5 * M[i * C + c]); for (let c = 0; c < C; c++) R[i * C + c] /= s;
    }
    Q = R;
  }
  const cls = new Uint8Array(n), sure = new Uint8Array(n);
  for (let i = 0; i < n; i++) { let a = 0, b = 0, k = 0; for (let c = 0; c < C; c++) { const q = Q[i * C + c]; if (q > a) { b = a; a = q; k = c; } else if (q > b) b = q; } cls[i] = classes[k]; sure[i] = Math.round((a - b) * 255); }
  return { cls, sure };
}

/** Rows to learn from: labelled superpixels of one image, at most cap per class. */
export function samples(feat, cls, cap = 600) {
  const by = new Map(); for (let i = 0; i < feat.n; i++) if (cls[i]) { if (!by.has(cls[i])) by.set(cls[i], []); by.get(cls[i]).push(i); }
  const X = [], y = []; for (const [c, l] of by) { const step = Math.max(1, l.length / cap); for (let i = 0; i < l.length; i += step) { const k = l[i | 0] * F; for (let d = 0; d < F; d++) X.push(feat.f[k + d]); y.push(c); } }
  return { X: Float32Array.from(X), y: Uint8Array.from(y) };
}
export function join(sets) {
  const X = new Float32Array(sets.reduce((s, a) => s + a.X.length, 0)), y = new Uint8Array(X.length / F); let o = 0; for (const s of sets) { X.set(s.X, o * F); y.set(s.y, o); o += s.y.length; } return { X, y };
}
