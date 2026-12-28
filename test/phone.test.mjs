// The tool on a phone: the picture gets the width, fingers paint, two fingers zoom and never leave a label.
import test, { before, after } from 'node:test'; import assert from 'node:assert/strict'; import { start, ready } from './browser.mjs';
let t, p, cdp; const J = f => p.evaluate(f);
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
const stage = () => p.locator('#over').boundingBox(), counts = () => J(() => [...window.__sp.S.cur.doc.counts.slice(0, 4)]);
const swipe = async (a, b) => { await touch('touchStart', [a]); for (let i = 1; i <= 5; i++) await touch('touchMove', [[a[0] + (b[0] - a[0]) * i / 5, a[1] + (b[1] - a[1]) * i / 5]]); await touch('touchEnd', []); };
before(async () => { t = await start({ width: 390, height: 660 }, { hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); p = t.p; cdp = await t.ctx.newCDPSession(p); await p.tap('#demo'); await p.waitForFunction(() => window.__sp.S.cur, null, { timeout: 20000 }); await ready(p); });
after(() => t?.stop());
test('the picture has the full width, everything needed lies on the screen, targets are big enough', async () => {
  const s = await stage(); assert.equal(s.width, 390); assert.ok(s.height > 300, String(s.height)); assert.ok(await J(() => document.documentElement.scrollWidth <= 390 && window.__sp.S.cur.doc.w * window.__sp.view.scale / window.__sp.view.dpr > 340));
  for (const q of ['[data-tool]', '#undo', '#fit', '.cls', '#more', '#next', '#export', '#protect']) for (const b of await p.locator(q).all()) { const r = await b.boundingBox(); assert.ok(r.x >= 0 && r.x + r.width <= 391 && r.y + r.height <= 660, `${q} ${JSON.stringify(r)}`); assert.ok(r.height >= 40 && r.width >= 40, `${q} ${JSON.stringify(r)}`); }
});
test('a finger paints, a tap on the colour chooses the class', async () => {
  const s = await stage(), y = s.y + s.height / 2; await swipe([60, y], [120, y]); const a = await counts(); assert.ok(a[1] > 500); await p.locator('.cls').nth(1).tap({ position: { x: 14, y: 20 } }); await swipe([180, y], [240, y]); assert.ok((await counts())[2] > 500);
});
test('two fingers zoom and move at the fingers, the stroke the first one began is gone, redo stays', async () => {
  await p.tap('#undo'); const s = await stage(), y = s.y + s.height / 2, a = await counts(), st = () => J(() => [window.__sp.S.cur.doc.undoStack.length, window.__sp.S.cur.doc.redoStack.length, window.__sp.S.cur.doc.rev]), u = await st(), k = await J(() => window.__sp.view.scale), under = () => p.evaluate(([x, y]) => window.__sp.view.toImage(x, y), [195, s.height / 2]), i0 = await under();
  await touch('touchStart', [[165, y]]); await touch('touchMove', [[160, y]]); assert.notDeepEqual(await counts(), a); await touch('touchStart', [[160, y], [230, y]]); for (let i = 1; i <= 5; i++) await touch('touchMove', [[160 - i * 7, y], [230 + i * 7, y]]); await touch('touchEnd', []);
  assert.deepEqual(await counts(), a); assert.deepEqual(await st(), u); const z = await J(() => window.__sp.view.scale) / k, i1 = await under(); assert.ok(Math.abs(z - 2) < .05, String(z)); assert.ok(Math.abs(i1[0] - i0[0]) < 12 && Math.abs(i1[1] - i0[1]) < 12, `${i0} ${i1}`);
  await p.tap('#redo'); assert.ok((await counts())[2] > 500); await p.tap('#fit'); assert.ok(Math.abs(await J(() => window.__sp.view.scale) - k) < 1e-6);
});
test('the line ends with a button; two fingers take back the corner the first one set', async () => {
  await p.tap('[data-tool=line]'); assert.ok(!await p.isVisible('#endLine')); const s = await stage(), y = s.y + s.height * .3; await p.touchscreen.tap(120, y); await p.touchscreen.tap(260, y); await p.waitForSelector('#endLine', { state: 'visible' }); const e = await p.locator('#endLine').boundingBox(); assert.ok(e.x >= 0 && e.x + e.width <= 390, 'the button is on the screen without scrolling');
  await touch('touchStart', [[150, y + 60]]); await touch('touchStart', [[150, y + 60], [220, y + 60]]); await touch('touchEnd', []); assert.equal(await J(() => window.__sp.ses.points.length), 2);
  const a = (await counts())[2]; await p.touchscreen.tap(e.x + e.width / 2, e.y + e.height / 2); assert.ok((await counts())[2] > a); await p.waitForSelector('#endLine', { state: 'hidden' }); await p.tap('[data-tool=paint]');
});
test('More holds the rest and the picture stays whole', async () => {
  await p.tap('#fit'); assert.ok(!await p.isVisible('#rest')); await p.tap('#more'); await p.waitForTimeout(150); for (const q of ['#rest', '#addClass', '#lLabels', '#photo', '#alpha', '#suggest']) { const r = await p.locator(q).boundingBox(); assert.ok(r && r.y + r.height <= 660 && r.x + r.width <= 390, q); }
  const s = await stage(), b = await J(() => window.__sp.view.toScreen(0, window.__sp.S.cur.doc.h)); assert.ok(b[1] <= s.height && s.height > 150); await p.tap('#more'); await p.waitForTimeout(150); assert.ok(!await p.isVisible('#rest'));
});
test('no errors on the phone', () => assert.deepEqual(t.errors, []));
