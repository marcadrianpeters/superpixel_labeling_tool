// The page around the tool, served under the repository's name as GitHub Pages does.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, existsSync } from 'node:fs'; import { join } from 'node:path';
import { site, draw, loaded, web, BASE } from './site.mjs';
const right = async p => parseFloat(await p.textContent('#score')), spot = [[.4, .33], [.45, .42], [.5, .35]], run = (name, size, more, f) => test(name, { timeout: 60000 }, async () => { const t = await site(size, more); try { await f(t); } finally { await t.stop(); } });
const own = t => assert.deepEqual([t.errors, t.net.filter(u => /^http/.test(u) && !u.startsWith(t.url))], [[], []]);
run('one stroke on the spot completes the picture, undo takes it back, the next picture is proposed', undefined, {}, async t => {
  await loaded(t.p); assert.ok(await t.p.isVisible('#here') && await t.p.isDisabled('#next')); await draw(t.p, spot); assert.ok(await right(t.p) > 99);
  await t.p.click('#undo'); await t.p.waitForFunction(() => document.querySelector('#score').textContent === ''); await draw(t.p, spot); await t.p.click('#next'); await loaded(t.p, 1); assert.ok(await right(t.p) > 90); own(t);
});
run('on a phone: works by touch, nothing wider than the screen', { width: 360, height: 740 }, { hasTouch: true, isMobile: true }, async t => {
  await loaded(t.p); await t.p.locator('#live').scrollIntoViewIfNeeded(); const b = await t.p.locator('#live').boundingBox(); await t.p.touchscreen.tap(b.x + b.width * .45, b.y + b.height * .38);
  await t.p.waitForFunction(() => /1 stroke from you/.test(document.querySelector('#say').textContent)); assert.ok(await t.p.evaluate(() => document.documentElement.scrollWidth <= 360));
});
run('the tool opens from the page and works', undefined, {}, async t => {
  await t.p.click('a.go'); await t.p.waitForSelector('#demo'); assert.equal(await t.p.locator('.about a').count(), 3); await t.p.click('#demo'); await t.p.waitForFunction(() => window.__sp.S.cur && !window.__sp.S.busy); assert.equal(await t.p.textContent('#name'), 'leaf_01.png'); own(t);
});
run('the tool cannot send anything, neither the page nor its helpers: nothing arrives at the server', undefined, {}, async t => {
  await t.p.goto(`${t.url}tool.html`); await t.p.click('#demo'); await t.p.waitForFunction(() => window.__sp.S.cur && !window.__sp.S.busy); await t.p.waitForTimeout(300); t.got.length = 0;
  const tries = await t.p.evaluate(async url => {
    const ask = `fetch(${JSON.stringify(`${url}?worker`)}).then(() => postMessage('sent'), () => postMessage('refused'))`; navigator.sendBeacon(`${url}?beacon`, 'x');
    const page = await fetch(`${url}?page`).then(() => 'sent', () => 'refused'), worker = await new Promise(ok => { new Worker(URL.createObjectURL(new Blob([ask], { type: 'text/javascript' }))).onmessage = e => ok(e.data); });
    const image = await new Promise(ok => { const i = new Image(); i.onload = () => ok('sent'); i.onerror = () => ok('refused'); i.src = `${url}tool.webp?image`; }); return [page, worker, image];
  }, t.url); await t.p.waitForTimeout(500);
  assert.deepEqual(tries, ['refused', 'refused', 'refused']); assert.deepEqual(t.got, []);
});
run('an unknown address says so and leads back', undefined, {}, async t => {
  const r = await t.p.goto(`${t.url}no/such/page`); assert.equal(r.status(), 404); assert.match(await t.p.textContent('h1'), /no page/); await t.p.click('a.go'); await t.p.waitForSelector('#demo');
});
run('when the live picture cannot start, it says so', undefined, { serviceWorkers: 'block' }, async t => { await t.p.route('**/demo-worker.js', r => r.abort()); await t.p.reload(); await t.p.waitForFunction(() => /could not start/.test(document.querySelector('#say').textContent)); });
test('every page forbids foreign content, every local link and picture exists, the download is one file', () => {
  for (const f of ['index.html', 'privacy.html', 'notice.html', '404.html', 'tool.html', 'superpixel.html']) {
    const html = readFileSync(join(web, f), 'utf8'), policy = html.indexOf('http-equiv="Content-Security-Policy" content="default-src \'none\''); assert.ok(policy > 0 && policy < html.search(/<(script|style|link)/), `${f}: policy comes first`); if (/tool|superpixel/.test(f)) { assert.match(html, /connect-src 'none'/); continue; }
    for (const [, u] of html.matchAll(/(?:href|src)="([^"#&]+)"/g)) if (!/^https?:/.test(u) && !['./', BASE].includes(u)) assert.ok(existsSync(join(web, u.replace(BASE, ''))), `${f}: ${u}`);
  }
  assert.doesNotMatch(readFileSync(join(web, 'superpixel.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, ''), /<(script|link|img)[^>]+(src|href)="(?!#)/);
});
