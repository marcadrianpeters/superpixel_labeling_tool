// How good is the very first proposal on a picture nobody touched, learned only from the pictures before it?
import { example } from '../src/demo.js'; import { superpixels } from '../src/core/superpixels.js'; import { features, samples, join, train, suggest, F } from '../src/core/learn.js';
const pool = [], all = [], spot = []; let line = '';
for (let i = 0; i < 10; i++) {
  const e = example(i, 800, 600, i > 1), sp = superpixels(e.rgba, 800, 600), f = features(e.rgba, 800, 600, sp.ids, sp.n), v = new Int32Array(sp.n * 4), best = new Uint8Array(sp.n); for (let p = 0; p < e.truth.length; p++) v[sp.ids[p] * 4 + e.truth[p]]++; for (let k = 0; k < sp.n; k++) for (let c = 1; c < 4; c++) if (v[k * 4 + c] > v[k * 4 + best[k]]) best[k] = c;
  if (i) { const s = join(pool.slice(-8)), r = suggest(train(s.X, s.y), f); let ok = 0, I = 0, U = 0, sure = 0, sureBad = 0; for (let p = 0; p < e.truth.length; p++) { const k = sp.ids[p], a = r.cls[k], t = e.truth[p]; ok += a === t; I += a === 3 && t === 3; U += a === 3 || t === 3; if (r.sure[k] > 100) { sure++; sureBad += a !== t; } } all.push(ok / 480000); spot.push(I / U); line += ` ${i + 1}:${(100 * ok / 480000).toFixed(0)}/${(I / U).toFixed(2)}(sure ${(100 * sure / 480000).toFixed(0)}% wrong ${(100 * sureBad / sure).toFixed(1)}%)`; }
  pool.push(samples(f, best));
}
const m = a => a.reduce((x, y) => x + y) / a.length; console.log(`right ${(100 * m(all)).toFixed(1)} %, worst ${(100 * Math.min(...all)).toFixed(0)} %, spot ${m(spot).toFixed(3)}, worst ${Math.min(...spot).toFixed(2)} |${line}`);
