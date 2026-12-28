import test, { before, after } from 'node:test'; import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
import { start, folder, openFolder, ready, read, saved } from './browser.mjs'; import { encodePng, decodePng } from '../src/core/png.js'; import { noise } from './fixture.mjs';
const UTIF = createRequire(import.meta.url)('utif2'), w = 400, h = 300, px = noise(w, h); let t, p, img = {};
const J = f => p.evaluate(f), box = async () => (await p.locator('#over').boundingBox());
const doc = () => J(() => { const d = window.__sp.S.cur.doc; return { counts: [...d.counts.slice(0, 5)], n: d.n, w: d.w, h: d.h, rev: d.rev }; });
const drag = async (a, b, o = {}) => { const s = await box(); await p.mouse.move(s.x + s.width * a[0], s.y + s.height * a[1]); await p.mouse.down(o); await p.mouse.move(s.x + s.width * b[0], s.y + s.height * b[1], { steps: 6 }); await p.mouse.up(o); };
function exif6(jpg) { const seg = Buffer.from('ffe1002245786966000049492a000800000001001201030001000000060000000000000000', 'hex'); seg.writeUInt16BE(seg.length - 2, 2); return Buffer.concat([jpg.subarray(0, 2), seg, jpg.subarray(2)]); }
before(async () => {
  t = await start(); p = t.p; const rgb = new Uint8Array(w * h * 3); for (let i = 0; i < w * h; i++) for (let k = 0; k < 3; k++) rgb[i * 3 + k] = px[i * 4 + k];
  const gray16 = Uint16Array.from({ length: w * h }, (_, i) => 1000 + px[i * 4] * 4), [png, jpg] = await p.evaluate(async ([w, h, b]) => { const c = new OffscreenCanvas(w, h), d = Uint8ClampedArray.from(atob(b), x => x.charCodeAt(0)); c.getContext('2d').putImageData(new ImageData(d, w, h), 0, 0); const o = []; for (const type of ['image/png', 'image/jpeg']) { const u = new Uint8Array(await (await c.convertToBlob({ type, quality: 0.95 })).arrayBuffer()); let s = ''; for (const v of u) s += String.fromCharCode(v); o.push(btoa(s)); } return o; }, [w, h, Buffer.from(px).toString('base64')]);
  img = { png: Buffer.from(png, 'base64'), jpg: Buffer.from(jpg, 'base64'), tif: Buffer.from(UTIF.encodeImage(px, w, h)), p16: await encodePng(gray16, w, h, { bits: 16 }) };
  const old = new Uint8Array(w * h); old.fill(255, 3000, 3100); old[60000] = 255;
  await folder(p, 'old', { 'input/a.png': img.png, 'input/b.png': img.png, 'segmentation_masks/a_binary.png': await encodePng(old, w, h) });
  await folder(p, 'mix', { 'a.jpg': img.jpg, 'a.png': img.png, 'phone.jpg': exif6(img.jpg), 's.tif': img.tif, 'x16.png': img.p16 });
});
after(() => t?.stop());
test('an old folder opens, looking at it writes no label and changes none', async () => {
  await openFolder(p, 'old'); assert.equal((await doc()).counts[1], 101); assert.deepEqual(await J(() => window.__sp.S.meta.classes.map(c => c.name)), ['Object', 'Background']); await p.keyboard.press('ArrowRight'); await ready(p); await p.keyboard.press('ArrowLeft'); await ready(p); assert.equal((await doc()).counts[1], 101); assert.equal(await read(p, 'old', 'labels/a.png'), null);
});
test('the active image name is shown', async () => assert.equal(await p.textContent('#name'), 'a.png'));
test('paint and erase are two tools, right mouse erases, size and preview', async () => {
  await p.click('[data-tool=paint]'); await p.keyboard.press('2'); await drag([.35, .4], [.6, .4]); const a = (await doc()).counts; assert.ok(a[2] > 500); await drag([.35, .4], [.45, .4], { button: 'right' }); const b = (await doc()).counts; assert.ok(b[2] < a[2] && b[2] > 0);
  await p.click('[data-tool=erase]'); await drag([.3, .4], [.65, .4]); assert.equal((await doc()).counts[2], 0); await p.click('[data-tool=paint]');
  const one = await J(() => window.__sp.view.marked.length); await p.fill('#size', '30'); const s = await box(); await p.mouse.move(s.x + s.width / 2, s.y + s.height / 2); const many = await J(() => window.__sp.view.marked.length); assert.ok(many > one && many > 5); assert.equal(await p.textContent('#sizeOut'), '60 px'); await p.fill('#size', '0');
});
test('pixel brush is exact and saved values are class numbers', async () => {
  await p.click('#snap button:last-child'); await p.fill('#size', '5'); const s = await box(); await p.mouse.click(s.x + s.width / 2, s.y + s.height * .7); const c = (await doc()).counts[2]; assert.ok(c > 60 && c < 100, c); await p.click('#snap button:first-child'); await p.fill('#size', '0');
  await saved(p); const m = await decodePng(await read(p, 'old', 'labels/a.png')); assert.equal(m.palette, null); assert.equal(m.data.filter(v => v === 2).length, c); assert.equal(m.data.filter(v => v === 1).length, 101 - 0); const o = await decodePng(await read(p, 'old', 'segmentation_masks/a_binary.png')); assert.equal(o.data.filter(Boolean).length, 101);
});
test('regenerate keeps labels, zoom and view; survives next and back', async () => {
  const s = await box(); await p.mouse.move(s.x + 500, s.y + 300); await p.mouse.wheel(0, -500); const v0 = await J(() => [window.__sp.view.x, window.__sp.view.y, window.__sp.view.scale]), a = await doc(); await p.keyboard.press('r'); await drag([.3, .3], [.6, .35]); await p.waitForFunction(n => window.__sp.S.cur.doc.n !== n, a.n); await ready(p);
  await p.fill('#count', '60'); await p.waitForTimeout(450); await ready(p); const b = await doc(); assert.deepEqual(b.counts, a.counts); assert.equal(b.rev, a.rev); assert.deepEqual(await J(() => [window.__sp.view.x, window.__sp.view.y, window.__sp.view.scale]), v0);
  await p.fill('#compact', '30'); await p.waitForTimeout(350); await ready(p); assert.equal(await p.getAttribute('#auto', 'aria-pressed'), 'false'); const n = (await doc()).n; await p.waitForTimeout(300); await p.keyboard.press('ArrowRight'); await ready(p); await p.keyboard.press('ArrowLeft'); await ready(p); assert.equal((await doc()).n, n);
  await openFolder(p, 'old'); assert.equal((await doc()).n, n); assert.deepEqual((await doc()).counts, a.counts);
});
test('line tool, open and closed', async () => {
  const n0 = (await doc()).counts[2]; await p.keyboard.press('2'); await p.keyboard.press('l'); const s = await box(), at = (x, y) => p.mouse.click(s.x + s.width * x, s.y + s.height * y); await at(.35, .6); await at(.6, .6); await p.keyboard.press('Enter'); const a = (await doc()).counts[2] - n0; assert.ok(a > 300); await p.keyboard.press('Control+z'); assert.equal((await doc()).counts[2], n0);
  await at(.35, .3); await at(.62, .3); await at(.62, .7); await at(.35, .7); await at(.35, .3); assert.ok((await doc()).counts[2] - n0 > a * 3); await p.keyboard.press('Control+z'); await p.keyboard.press('b');
});
test('colour and opacity change at once', async () => {
  const shot = async () => { const at = await J(() => window.__sp.view.toScreen(250.5, 7.5)), b = await box(); return [...await p.screenshot({ clip: { x: b.x + at[0], y: b.y + at[1], width: 4, height: 4 } })]; };
  await p.keyboard.press('f'); await p.mouse.move(5, 5); await p.waitForTimeout(100); await p.fill('#alpha', '100'); const a = await shot(); await p.fill('.cls:first-child input[type=color]', '#00ff00'); const b = await shot(); assert.notDeepEqual(a, b); await p.fill('#alpha', '0'); assert.notDeepEqual(await shot(), b); await p.fill('#alpha', '45');
});
test('the picture can be moved so that its border is in the middle', async () => { await p.keyboard.press('h'); await drag([.2, .2], [.9, .9]); const [x] = await J(() => window.__sp.view.toScreen(0, 0)); assert.ok(x > 450, x); await p.keyboard.press('f'); await p.keyboard.press('b'); });
test('layer buttons show whether they are on', async () => { for (const id of ['lLabels', 'lEdges', 'lOpen']) { const v = await p.getAttribute(`#${id}`, 'aria-pressed'); await p.click(`#${id}`); assert.notEqual(await p.getAttribute(`#${id}`, 'aria-pressed'), v); await p.click(`#${id}`); } });
test('.tif found, phone photo upright with its mask, a.jpg and a.png kept apart, 16 bit', async () => {
  await openFolder(p, 'mix'); assert.equal(await J(() => window.__sp.S.images.length), 5); await p.click('#rest'); await saved(p); await p.keyboard.press('ArrowRight'); await ready(p); assert.equal((await doc()).counts[0], w * h); assert.ok(await read(p, 'mix', 'labels/a.jpg.png')); assert.equal(await read(p, 'mix', 'labels/a.png.png'), null);
  await p.keyboard.press('ArrowRight'); await ready(p); let d = await doc(); assert.deepEqual([d.w, d.h], [h, w]); await p.click('#rest'); await saved(p); const m = await decodePng(await read(p, 'mix', 'labels/phone.png')); assert.deepEqual([m.w, m.h], [h, w]);
  for (const n of ['s.tif', 'x16.png']) { await p.keyboard.press('ArrowRight'); await ready(p); assert.equal(await p.textContent('#name'), n); d = await doc(); assert.ok(d.n > 50); const sp = await J(() => { let a = 255, b = 0; for (let i = 0; i < 480000; i += 4) { const v = window.__sp.S.cur.rgba[i]; a = Math.min(a, v); b = Math.max(b, v); } return b - a; }); assert.ok(sp > 200, `${n} ${sp}`); }
});
test('time counts in ms, goes on after "next" on the last image, stops while superpixels are made', async () => {
  const ms = () => J(() => window.__sp.S.meta.images['x16.png'].ms); await p.keyboard.press('ArrowRight'); await p.mouse.move(600, 400); const a = await ms(); await p.waitForTimeout(700); await p.mouse.move(610, 400); const b = await ms(); assert.ok(b - a > 300 && b - a < 1100, b - a); await J(() => { window.__sp.S.busy++; }); await p.waitForTimeout(250); const c = await ms(); await p.waitForTimeout(500); assert.equal(await ms(), c); await J(() => { window.__sp.S.busy--; });
  await p.click('#save'); await p.waitForTimeout(300); const csv = Buffer.from(await read(p, 'mix', 'labels/time.csv')).toString(); assert.match(csv, /^image,ms\n/); assert.match(csv, /x16\.png,\d{3,}/);
});
test('neighbours are ready, superpixels of the whole folder are made in advance', async () => {
  await folder(p, 'many', Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`i${i}.png`, img.png]))); await openFolder(p, 'many'); await p.waitForFunction(() => window.__sp.S.prepared, null, { timeout: 20000 }); await p.waitForTimeout(500); for (let i = 1; i < 6; i++) assert.ok(await read(p, 'many', `superpixel_masks/i${i}.png`), i);
  await p.keyboard.press('ArrowRight'); await ready(p); const ms = await J(() => window.__sp.S.shown); assert.ok(ms < 200, ms);
});
test('save, read again, and at most five last folders', async () => {
  await p.keyboard.press('1'); await drag([.3, .3], [.6, .6]); await p.keyboard.press('Control+s'); await saved(p); const a = (await doc()).counts; await p.click('#reload'); await p.waitForTimeout(400); await ready(p); assert.equal(await p.textContent('#name'), 'i1.png'); assert.deepEqual((await doc()).counts, a);
  for (let i = 0; i < 4; i++) { await folder(p, `f${i}`, { 'a.png': img.png }); await openFolder(p, `f${i}`); } await p.click('#folder'); await p.waitForSelector('#folderPop small'); const l = await p.$$eval('#folderPop button', b => b.map(x => x.textContent)); assert.equal(l.length, 8); assert.equal(l[3], 'f3'); await p.click('#folderPop button:last-child'); await p.waitForTimeout(300); await ready(p); assert.equal(await p.textContent('#project'), 'many');
});
test('saving does not wait behind background work', async () => {
  await folder(p, 'load', Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`i${i}.png`, img.png]))); await openFolder(p, 'load'); await p.keyboard.press('1'); await drag([.3, .3], [.5, .5]); await p.keyboard.press('Control+s'); const t0 = Date.now(); await saved(p); assert.ok(Date.now() - t0 < 1500); assert.ok(await read(p, 'load', 'labels/i0.png'));
});
test('helper: proposes the rest, nothing is saved until accepted, undo takes it back', async () => {
  await openFolder(p, 'f0'); await p.keyboard.press('1'); await drag([.3, .2], [.35, .3]); assert.match(await p.textContent('#sugState'), /two classes/); await p.keyboard.press('2'); await drag([.6, .6], [.65, .7]); await p.waitForSelector('#sugBtns:not([hidden])'); const a = (await doc()).counts; assert.ok(a[0] > w * h / 2); await p.keyboard.press('Enter'); assert.equal((await doc()).counts[0], 0); await p.keyboard.press('Control+z'); assert.deepEqual((await doc()).counts, a);
});
test('helper: moving on right after accepting keeps what was learned, the next image starts with a proposal', async () => {
  await folder(p, 'pair', { 'a.png': img.png, 'b.png': img.png, 'c.png': img.png }); await openFolder(p, 'pair'); await p.keyboard.press('1'); await drag([.3, .2], [.35, .3]); await p.keyboard.press('2'); await drag([.6, .6], [.65, .7]); await p.waitForSelector('#sugBtns:not([hidden])'); await p.keyboard.press('Enter'); await p.keyboard.press('ArrowRight'); await p.waitForSelector('#sugBtns', { state: 'hidden' }); await ready(p); await p.waitForSelector('#sugBtns:not([hidden])'); assert.ok(await J(() => window.__sp.S.sug.learned) > 0); assert.equal((await doc()).counts[0], w * h); assert.equal((await doc()).rev, 0);
});
test('helper: opening the folder again on another day still knows the earlier images', async () => {
  await openFolder(p, 'f1'); await openFolder(p, 'pair'); await p.waitForFunction(() => /earlier images/.test(document.getElementById('sugState').textContent)); assert.equal((await doc()).counts[0], w * h);
});
test('opening again shows the image last looked at, also without an edit', async () => {
  await openFolder(p, 'many'); await p.click('#strip button:nth-child(5)'); await ready(p); await p.waitForTimeout(1000); await openFolder(p, 'f1'); await openFolder(p, 'many'); assert.equal(await p.textContent('#name'), 'i4.png');
});
test('after reopening no proposal comes before the earlier images are learned; a class that is missing is named', async () => {
  const three = Uint8Array.from({ length: w * h }, (_, i) => 1 + Math.min(2, ((i % w) / 134) | 0)); await folder(p, 'day2', { 'a.png': img.png, 'b.png': img.png, 'labels/a.png': await encodePng(three, w, h), 'superpixel.json': JSON.stringify({ version: 1, classes: [{ id: 1, name: 'A', color: '#5b8def' }, { id: 2, name: 'B', color: '#f2c14e' }, { id: 3, name: 'C', color: '#e5484d' }], images: { 'a.png': { mask: 'a.png', ms: 0, open: 0 } }, last: 'b.png' }) });
  await openFolder(p, 'day2'); await p.keyboard.press('2'); await drag([.45, .4], [.5, .45]); await p.keyboard.press('3'); await drag([.6, .6], [.62, .65]); await p.waitForSelector('#sugBtns:not([hidden])'); assert.equal(await J(() => new Set(window.__sp.S.sug.classes).size), 3);
  await folder(p, 'fresh', { 'a.png': img.png }); await openFolder(p, 'fresh'); await p.keyboard.press('2'); await drag([.45, .4], [.5, .45]); await p.keyboard.press('3'); await drag([.6, .6], [.62, .65]); await p.waitForSelector('#sugBtns:not([hidden])'); assert.match(await p.textContent('#sugState'), /^Background not painted yet/);
});
test('small left-over pieces are pointed at, never changed', async () => {
  await p.keyboard.press('1'); await p.click('#rest'); await p.click('#snap button:last-child'); await p.keyboard.press('3'); const s = await box(); await p.mouse.click(s.x + s.width * .3, s.y + s.height * .8); await p.click('#snap button:first-child'); await p.waitForSelector('#small:not([hidden])'); const a = (await doc()).counts, v = await J(() => window.__sp.view.scale); await p.click('#small'); assert.ok(await J(() => window.__sp.view.scale) > v); assert.match(await p.textContent('#small'), /^Piece 1 of|^Paint over/); assert.deepEqual((await doc()).counts, a);
});
test('a class in use cannot be removed, a new one can', async () => { await p.click('.cls:first-child', { button: 'right' }); await p.waitForTimeout(300); assert.equal(await p.locator('.cls').count(), 3); await p.click('#addClass'); await p.keyboard.press('Enter'); await p.click('.cls:last-child', { button: 'right' }); await p.waitForTimeout(500); assert.equal(await p.locator('.cls').count(), 3); });
test('labels kept in the browser survive when the browser throws its database away', async () => {
  const q = await t.ctx.newPage(), counts = () => q.evaluate(() => [...window.__sp.S.cur.doc.counts.slice(0, 4)]), example = async () => { await q.goto(t.url); await q.click('#demo'); await ready(q); };
  await example(); await q.keyboard.press('b'); const s = await q.locator('#over').boundingBox(); await q.mouse.move(s.x + s.width * .3, s.y + s.height * .5); await q.mouse.down(); await q.mouse.move(s.x + s.width * .4, s.y + s.height * .5, { steps: 6 }); await q.mouse.up();
  const n = await counts(); assert.ok(n[1] > 0); await saved(q); await q.waitForTimeout(500);
  const gone = await q.evaluate(() => new Promise((ok, no) => { const r = indexedDB.open('superpixel', 1); r.onerror = no; r.onsuccess = () => { const x = r.result.transaction('files', 'readwrite'), f = x.objectStore('files'), k = f.count(); f.clear(); x.oncomplete = () => { r.result.close(); ok(k.result); }; }; }));
  assert.ok(gone > 1); await example(); assert.deepEqual(await counts(), n); await q.close();
});
test('Labels off hides the proposal too; accepting shows them again', async () => {
  const on = () => J(() => window.__sp.view.look.suggest); assert.equal(await on(), true); await p.click('#lLabels'); assert.equal(await on(), false); await p.click('#lLabels'); assert.equal(await on(), true);
});
test('Photo: a click shows only the photo until the next click or stroke, holding shows it while held', async () => {
  const on = () => J(() => [window.__sp.view.look.labels, document.getElementById('photo').getAttribute('aria-pressed')]), s = await p.locator('#photo').boundingBox();
  await p.click('#photo'); assert.deepEqual(await on(), [false, 'true']); await p.click('#photo'); assert.deepEqual(await on(), [true, 'false']);
  await p.mouse.move(s.x + 5, s.y + 5); await p.mouse.down(); assert.equal((await on())[0], false); await p.waitForTimeout(450); await p.mouse.up(); assert.deepEqual(await on(), [true, 'false']);
  await p.click('#photo'); await p.keyboard.press('b'); await drag([.5, .5], [.52, .5]); assert.deepEqual(await on(), [true, 'false']); await saved(p);
});
test('every button does something', async () => assert.deepEqual(await J(() => ['undo', 'redo', 'fit', 'rest', 'suggest', 'protect', 'save', 'accept', 'small', 'photo', 'export', 'prev', 'next', 'lLabels', 'lEdges', 'lOpen', 'folder', 'demo', 'open1'].filter(i => !document.getElementById(i).onclick)), []));
test('no errors, and no request except the page itself', () => { assert.deepEqual(t.errors, []); assert.deepEqual(t.net.filter(u => !/^(blob|data):/.test(u)), [t.url]); });
