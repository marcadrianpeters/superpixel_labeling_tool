// The ways a person opens the file: double click in Chromium, and in Firefox (which cannot write into folders).
import test from 'node:test'; import assert from 'node:assert/strict'; import { firefox, chromium } from 'playwright-core'; import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'; import { join, dirname } from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
import { exe, page } from './browser.mjs'; import { encodePng } from '../src/core/png.js'; import { noise } from './fixture.mjs';
const here = dirname(fileURLToPath(import.meta.url)), work = join(here, '../work'); mkdirSync(work, { recursive: true });
const fox = () => exe('firefox');
async function use(type, opts) {
  const dir = mkdtempSync(join(work, 'pics-')), px = noise(300, 200), g = new Uint8Array(60000); for (let i = 0; i < g.length; i++) g[i] = px[i * 4]; for (const n of ['one.png', 'two.png']) writeFileSync(join(dir, n), await encodePng(g, 300, 200));
  const b = await type.launch(opts), c = await b.newContext({ acceptDownloads: true }), p = await c.newPage(), errors = []; p.setDefaultTimeout(15000); p.on('pageerror', e => errors.push(e.message)); await p.goto(pathToFileURL(page).href);
  await p.setInputFiles('#pick', dir); await p.waitForFunction(() => window.__sp.S.cur && !window.__sp.S.busy); assert.equal(await p.textContent('#pos'), '1 / 2'); await p.click('#rest'); await p.waitForFunction(() => !window.__sp.S.cur.doc.unsaved);
  await p.reload(); await p.setInputFiles('#pick', dir); await p.waitForFunction(() => window.__sp.S.cur && !window.__sp.S.busy); assert.equal(await p.evaluate(() => window.__sp.S.cur.doc.counts[0]), 0); // still there after closing
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#export')]); assert.match(d.suggestedFilename(), /labels\.zip$/); assert.deepEqual(errors, []); await b.close();
}
test('double click in Chromium: folder by dialog, work kept, zip out', () => use(chromium, { executablePath: exe(), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }));
test('double click in Firefox: the same', { skip: !fox() && 'no Firefox here' }, () => use(firefox, { executablePath: fox(), firefoxUserPrefs: { 'webgl.force-enabled': true } }));
