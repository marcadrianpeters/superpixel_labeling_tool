// It never hangs: helpers that die or fall silent, graphics that are missing, slow or lost.
import test from 'node:test'; import assert from 'node:assert/strict'; import { folder, openFolder, ready, saved, read } from './browser.mjs'; import { encodePng, decodePng } from '../src/core/png.js';
import { SOFT, NONE, run, files, paint, count, using, shown, differ } from './hang.mjs';
run('a worker that dies is started again, the labels stay', SOFT, async p => {
  await folder(p, 'a', await files()); await openFolder(p, 'a'); await p.keyboard.press('2'); await paint(p); const n = await count(p); assert.ok(n > 0);
  await p.evaluate(() => { for (const k of ['front', 'pen']) { window.__sp[k].worker()?.terminate(); Object.assign(window.__sp[k], { limit: 1200, every: 100 }); } }); await p.keyboard.press('Control+s'); await p.waitForFunction(() => window.__sp.pen.restarts > 0); await saved(p); assert.equal(await count(p), n);
  assert.equal((await decodePng(await read(p, 'a', 'labels/i0.png'))).data.filter(Boolean).length, n); await paint(p, .6); await saved(p);
});
run('a worker that never answers: one sentence, a retry that works, nothing lost', SOFT, async p => {
  await folder(p, 'a', await files()); await openFolder(p, 'a'); await p.keyboard.press('2'); await paint(p); await saved(p); const n = await count(p); await p.waitForFunction(() => window.__sp.S.prepared);
  await p.evaluate(() => { const { S, front } = window.__sp, W = window.__post = Worker.prototype.postMessage; S.cache.clear(); Object.assign(front, { limit: 900, every: 100 }); Worker.prototype.postMessage = function (m) { if (m.op !== 'open') W.call(this, m); }; }); await p.keyboard.press('ArrowRight');
  await p.waitForSelector('#busy:not([hidden])'); await p.waitForFunction(() => /longer than usual/.test(document.querySelector('#busy').textContent)); await p.waitForSelector('#fail:not([hidden])'); assert.match(await p.textContent('#failText'), /i1\.png.*gave no answer, twice\. Your labels are safe/); assert.ok(await p.isHidden('#busy'));
  await p.evaluate(() => { Worker.prototype.postMessage = window.__post; }); await p.click('#retry'); await ready(p); assert.equal(await p.textContent('#name'), 'i1.png'); assert.ok(await p.isHidden('#fail')); await p.keyboard.press('ArrowLeft'); await ready(p); assert.equal(await count(p), n);
});
for (const [name, args] of [['without WebGL', NONE], ['with WebGL in software', SOFT]]) run(`${name} it draws by the processor: paint, undo, zoom, wide screen, save`, args, async p => {
  await folder(p, 'a', await files()); await openFolder(p, 'a'); const before = await shown(p); await p.keyboard.press('2'); await paint(p); assert.ok(await count(p) > 0); const after = await shown(p); assert.notEqual(after.sum, before.sum); assert.ok(after.colours > 40); await p.keyboard.press('Control+z'); assert.equal(await count(p), 0);
  await p.mouse.wheel(0, -600); await p.setViewportSize({ width: 1000, height: 700 }); await paint(p); await saved(p); assert.ok(await count(p) > 0);
});
run('the software WebGL is found by measuring, not by its name', SOFT, async p => { await p.waitForFunction(() => window.__sp.view.frame !== null); const [ms, gl] = await p.evaluate(() => [window.__sp.view.frame, !!window.__sp.view.gl]); assert.equal(gl, ms <= 16); });
run('both ways of drawing show the same', SOFT, async p => {
  await p.evaluate(() => { window.__sp.view.frame = 0; }); await folder(p, 'a', await files()); await openFolder(p, 'a'); await p.keyboard.press('2'); await paint(p); await p.keyboard.press('3'); await paint(p, .7); await p.waitForFunction(() => window.__sp.S.sug); await p.keyboard.press('f'); await p.mouse.move(5, 5); await p.waitForTimeout(200);
  assert.equal(await using(p), 'gl'); await shown(p, 'gl'); await p.evaluate(() => window.__sp.view.lost(window.__sp.view.pen)); assert.equal(await using(p), '2d'); await shown(p, '2d'); const far = await differ(p, 'gl', '2d'); assert.ok(far < 0.06, `${(100 * far).toFixed(1)} % of the values differ`);
});
run('the graphics card drops out: the picture stays, then the card comes back', SOFT, async p => {
  await p.evaluate(() => { window.__sp.view.frame = 0; }); await folder(p, 'a', await files()); await openFolder(p, 'a'); await p.keyboard.press('2'); await paint(p); const n = await count(p); await p.evaluate(() => { const g = window.__sp.view.gl; window.__x = g.getExtension('WEBGL_lose_context'); window.__x.loseContext(); }); await p.waitForFunction(() => !window.__sp.view.gl);
  assert.ok((await shown(p)).colours > 40); await paint(p, .6); assert.ok(await count(p) >= n); await p.evaluate(() => window.__x.restoreContext()); await p.waitForFunction(() => window.__sp.view.gl); assert.ok((await shown(p)).colours > 40); await saved(p);
});
