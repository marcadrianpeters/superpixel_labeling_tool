// Example pictures, computed on the spot: a leaf with a rust spot on soil. The soil and the spot share their colours on purpose.
// hard: the spot fades into its halo, a hard shadow crosses the leaf, and a scale bar, a cover strip and a red-brown pebble (all soil class) lie around.
export function example(i, w = 1200, h = 900, hard = false) {
  let a = 7919 * (i + 1) + 13; const r = () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const G = 257, g = Float32Array.from({ length: G * G }, r), n1 = (x, y) => { const X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v), p = (q, z) => g[(((z % G) + G) % G) * G + (((q % G) + G) % G)]; return (p(X, Y) * (1 - s) + p(X + 1, Y) * s) * (1 - t) + (p(X, Y + 1) * (1 - s) + p(X + 1, Y + 1) * s) * t; };
  const fb = (x, y) => (n1(x, y) * 0.5 + n1(x * 2.1 + 7, y * 2.1) * 0.27 + n1(x * 4.3, y * 4.3 + 3) * 0.15 + n1(x * 9, y * 9) * 0.08) - 0.5;
  const cx = w * (0.44 + r() * 0.12), cy = h * (0.44 + r() * 0.12), rx = w * (0.32 + r() * 0.07), ry = h * (0.3 + r() * 0.06), rot = (r() - 0.5) * 1.2, sx = cx + (r() - 0.5) * rx * 0.7, sy = cy + (r() - 0.5) * ry * 0.5, sr = h * (0.09 + r() * 0.08), lx = r() - 0.5, ly = r() - 0.5, green = 0.8 + r() * 0.4, light = 0.85 + r() * 0.25;
  const hx = (r() - 0.5) * 0.8, side = r() < 0.5 ? -1 : 1, pebX = cx + side * rx * 1.12, pebY = cy + (r() - 0.5) * ry, pr = h * 0.09, stripY = cy + ry * (0.35 + r() * 0.3), px = new Uint8ClampedArray(w * h * 4), truth = new Uint8Array(w * h), co = Math.cos(rot), si = Math.sin(rot);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = x - cx, dy = y - cy, u = (dx * co + dy * si) / rx, v = (-dx * si + dy * co) / ry, q = fb(x / 90, y / 90), fine = fb(x / 9 + 50, y / 9), leaf = Math.hypot(u, v * (1 + 0.35 * u)) + q * 0.28, sp = Math.hypot(x - sx, (y - sy) * 1.2) / sr + fb(x / 40 + 90, y / 40) * 0.9; let c, k;
    if (leaf > 1) { const m = 0.75 + q * 0.9 + fine * 0.9, sh = leaf < 1.12 ? 0.55 + (leaf - 1) * 3.7 : 1; c = [118 * m * sh, 84 * m * sh, 58 * m * sh]; k = 1; }
    else { const vein = Math.abs(v) < 0.012 || Math.abs(((u * 7 + Math.abs(v) * 3) % 1 + 1) % 1 - 0.5) < 0.035 ? 1.22 : 1, m = (0.9 + q * 0.35 + fine * 0.18) * vein; c = [96 * m, 138 * m * green, 62 * m]; k = 2;
      if (hard && sp < 1) { const z = 0.85 + fb(x / 14, y / 14 + 40) * 0.8, t = Math.min(1, 0.3 + (1 - sp) * 5), H = [176, 140, 62]; c = [146, 92, 54].map((v, j) => (v * t + H[j] * (1 - t)) * z); k = 3; } else if (sp < 1) { const z = 0.8 + fb(x / 14, y / 14 + 40) * 1.1; c = [138 * z + 14, 78 * z + 8, 46 * z + 4]; k = 3; } else if (sp < 1.45) { const t = (1.45 - sp) / 0.45 * 0.75; c = [c[0] * (1 - t) + 178 * t * m, c[1] * (1 - t) + 142 * t * m, c[2] * (1 - t) + 58 * t * m]; } }
    if (hard) {
      if (Math.hypot(x - pebX, y - pebY) / pr + q * 0.3 < 1) { const z = 0.85 + fine * 0.5; c = [150 * z, 88 * z, 54 * z]; k = 1; }
      if (Math.abs(y - stripY - (x - cx) * 0.12) < h * 0.035 && (x - cx) * side > -rx * 0.1) { const z = 0.95 + fine * 0.15; c = [206 * z, 190 * z, 160 * z]; k = 1; }
      if (y < h * 0.09 && x > w * 0.2 && x < w * 0.8) { c = ((x * 40 / w) | 0) % 2 ? [225, 222, 214] : [40, 40, 42]; k = 1; }
      if ((x - cx) / rx - hx + (y - cy) / ry * 0.4 > 0.35) c = c.map(v => v * 0.52);
    }
    const L = light * (1 + lx * (x / w - 0.5) * 0.7 + ly * (y / h - 0.5) * 0.7), p = y * w + x; for (let j = 0; j < 3; j++) px[p * 4 + j] = c[j] * L + (r() - 0.5) * 9; px[p * 4 + 3] = 255; truth[p] = k;
  }
  return { w, h, rgba: px, truth };
}
export const exampleClasses = [{ id: 1, name: 'Soil', color: '#5b8def' }, { id: 2, name: 'Leaf', color: '#f2c14e' }, { id: 3, name: 'Rust spot', color: '#e5484d' }];
