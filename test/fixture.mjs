export function noise(w, h, seed = 1) { // smooth coloured blobs with grain
  const px = new Uint8ClampedArray(w * h * 4); let a = seed; const r = () => (a = (a * 16807) % 2147483647) / 2147483647;
  const G = 40, W = Math.ceil(w / G) + 2, H = Math.ceil(h / G) + 2, g = Array.from({ length: 3 }, () => Float32Array.from({ length: W * H }, () => r() * 255));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) {
    const X = x / G, Y = y / G, i = X | 0, j = Y | 0, u = X - i, v = Y - j, k = j * W + i;
    px[(y * w + x) * 4 + c] = c === 3 ? 255 : g[c][k] * (1 - u) * (1 - v) + g[c][k + 1] * u * (1 - v) + g[c][k + W] * (1 - u) * v + g[c][k + W + 1] * u * v + r() * 8;
  }
  return px;
}
export function pieces(ids, w, h) { // how many ids are split in more than one piece
  const seen = new Uint8Array(ids.length), first = new Set(), split = new Set();
  for (let s = 0; s < ids.length; s++) {
    if (seen[s]) continue; const id = ids[s]; if (first.has(id)) split.add(id); first.add(id); const q = [s]; seen[s] = 1;
    while (q.length) { const p = q.pop(), x = p % w; for (const t of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (t >= 0 && t < ids.length && !seen[t] && ids[t] === id) { seen[t] = 1; q.push(t); } }
  }
  return { split: split.size, n: first.size };
}
