import test from 'node:test'; import assert from 'node:assert/strict';
import { superpixels, regenerate } from '../src/core/superpixels.js'; import { Doc } from '../src/core/doc.js';
import { encodePng, decodePng } from '../src/core/png.js'; import { noise, pieces } from './fixture.mjs';
import { features, train, suggest, samples, F } from '../src/core/learn.js';
const w = 400, h = 300, img = noise(w, h), sp = superpixels(img, w, h, { count: 200, compactness: 10 });
const doc = () => { const d = new Doc(w, h); d.setSuperpixels(sp.ids, sp.n); return d; };
test('superpixels are connected and near the asked number', () => { const p = pieces(sp.ids, w, h); assert.equal(p.split, 0); assert.equal(p.n, sp.n); assert.ok(sp.n > 140 && sp.n < 280, sp.n); });
test('no split superpixel after regenerating thin and odd boxes', () => {
  let ids = sp.ids; for (const b of [[100, 60, 250, 68], [103, 57, 251, 181], [0, 0, 3, 300], [390, 290, 400, 300], [200, 0, 201, 300]]) { const r = regenerate(img, w, h, ids, b, { count: 40 }); ids = r.ids; const p = pieces(ids, w, h); assert.equal(p.split, 0); assert.equal(p.n, r.n); }
});
test('number, compactness and full auto all work', () => {
  const a = superpixels(img, w, h, { count: 100 }), b = superpixels(img, w, h, { count: 800 }), auto = superpixels(img, w, h); assert.ok(b.n > a.n * 4, `${a.n} ${b.n}`); assert.ok(auto.n > 50);
  const edge = r => { let e = 0; for (let i = 1; i < r.ids.length; i++) e += r.ids[i] !== r.ids[i - 1]; return e; };
  assert.ok(edge(superpixels(img, w, h, { count: 200, compactness: 40 })) < edge(superpixels(img, w, h, { count: 200, compactness: 2 })));
});
test('large photos take the two-step way and stay connected', () => { const W = 2000, H = 1500, r = superpixels(noise(W, H), W, H); assert.equal(pieces(r.ids, W, H).split, 0); assert.ok(r.n > 1500, r.n); });
test('regenerating never changes one labelled pixel', () => {
  const d = doc(); d.begin(); for (let i = 60; i < 110; i++) d.paintIds([i], 1 + i % 3); d.end(); const before = d.labels.slice(), rev = d.rev;
  const r = regenerate(img, w, h, d.ids, [103, 57, 251, 181], { count: 50 }); d.setSuperpixels(r.ids, r.n); assert.deepEqual(d.labels, before); assert.equal(d.rev, rev);
});
test('opening a label map leaves it as it was, one touched pixel does not grow', () => { const l = new Uint8Array(w * h); l[5000] = 2; const d = new Doc(w, h, l); d.setSuperpixels(sp.ids, sp.n); assert.equal(d.unsaved, false); assert.equal(d.counts[2], 1); });
test('undo and redo give back exact pixels, counts and the saved state', () => {
  const d = doc(), maps = [d.labels.slice()]; for (let i = 0; i < 6; i++) { d.begin(); if (i % 2) d.paintDots(30 * i, 40, 90, 200 - i, 9, 2); else d.paintIds(d.along(10, 10 * i, 300, 200, 12), i ? 3 : 1); d.end(); maps.push(d.labels.slice()); }
  for (let i = 5; i >= 0; i--) { d.undo(); assert.deepEqual(d.labels, maps[i]); } assert.equal(d.unsaved, false); assert.equal(d.counts[0], w * h);
  for (let i = 1; i <= 6; i++) { d.redo(); assert.deepEqual(d.labels, maps[i]); } let n = 0; for (const v of d.labels) n += v === 2; assert.equal(d.counts[2], n);
});
test('a line takes every superpixel it crosses; a closed outline takes the inside', () => {
  const d = doc(), s = d.along(20, 20, 380, 280, 0); for (let i = 0; i <= 50; i++) assert.ok(s.has(sp.ids[((20 + 260 * i / 50) | 0) * w + ((20 + 360 * i / 50) | 0)]));
  const inn = d.inside([[50, 50], [350, 50], [350, 250], [50, 250]]); assert.ok(inn.has(sp.ids[150 * w + 200])); assert.ok(!inn.has(sp.ids[5 * w + 5]));
});
test('fill the rest and accept touch only open pixels; protect keeps labels', () => {
  const d = doc(); d.begin(); d.paintIds([10, 11], 3); d.end(); const n = d.counts[3]; d.accept(new Uint8Array(sp.n).fill(2), [10, 12]); assert.equal(d.counts[3], n); assert.ok(d.counts[2] > 0);
  d.fillRest(1); assert.equal(d.counts[0], 0); assert.equal(d.counts[3], n); d.protect = true; d.begin(); d.paintIds([10], 1); assert.equal(d.end(), false); d.begin(); d.paintIds([10], 0); assert.equal(d.end(), true);
});
test('masks: exact values through PNG, palette and 16-bit', async () => {
  const l = Uint8Array.from({ length: w * h }, (_, i) => (i * 7) % 5), a = await decodePng(await encodePng(l, w, h, { palette: [[0, 0, 0], [255, 0, 0], [0, 255, 0], [0, 0, 255], [9, 9, 9]] })); assert.deepEqual(a.data, l); assert.equal(a.palette.length, 5);
  const b = await decodePng(await encodePng(sp.ids, w, h, { bits: 16 })); assert.deepEqual(Uint32Array.from(b.data), sp.ids);
});
test('helper: learns three classes from few strokes', () => {
  const px = noise(w, h, 5), truth = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const r = Math.hypot(x - 200, y - 150), c = r < 50 ? 3 : r < 110 ? 2 : 1, p = y * w + x; truth[p] = c; for (let k = 0; k < 3; k++) px[p * 4 + k] = px[p * 4 + k] * 0.12 + [0, 90, 170, 150][c] * [1, .8, .7][k] + (c === 3 && k ? -30 : 0); }
  const s = superpixels(px, w, h), d = new Doc(w, h); d.setSuperpixels(s.ids, s.n); const ft = features(px, w, h, s.ids, s.n);
  d.begin(); d.paintIds(d.along(20, 20, 60, 280, 3), 1); d.paintIds(d.under(120, 150, 8), 2); d.paintIds(d.under(200, 150, 8), 3); d.end();
  const m = d.majority(), t = samples(ft, m.cls); assert.equal(t.X.length, t.y.length * F); const r = suggest(train(t.X, t.y), ft, m.cls); let ok = 0; for (let p = 0; p < truth.length; p++) ok += r.cls[s.ids[p]] === truth[p]; assert.ok(ok / truth.length > 0.9, String(ok / truth.length));
});
