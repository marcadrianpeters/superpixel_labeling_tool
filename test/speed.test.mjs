import test from 'node:test'; import assert from 'node:assert/strict';
import { superpixels } from '../src/core/superpixels.js'; import { Doc } from '../src/core/doc.js'; import { features } from '../src/core/learn.js'; import { noise } from './fixture.mjs';
test('speed on 12 megapixels', () => {
  const W = 4000, H = 3000, px = noise(W, H); let t = performance.now(); const r = superpixels(px, W, H), a = performance.now() - t, d = new Doc(W, H); d.setSuperpixels(r.ids, r.n);
  d.begin(); d.paintIds(d.under(1000, 1500, 60), 1); t = performance.now(); d.paintIds(d.under(2000, 1500, 60), 1); const b = performance.now() - t; d.end(); t = performance.now(); features(px, W, H, r.ids, r.n);
  console.log(`12 MP: superpixels ${a | 0} ms (${r.n}), brush step ${b.toFixed(1)} ms, features ${(performance.now() - t) | 0} ms`); assert.ok(b < 60);
});
