import { chromium, firefox } from 'playwright-core'; import http from 'node:http'; import { readFileSync, existsSync } from 'node:fs'; import { join, dirname } from 'node:path'; import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)); export const page = join(here, '../docs/superpixel.html');
/** Chromium: whatever playwright-core finds. Firefox: its path, or null when it is not installed. */
export const exe = kind => kind === 'firefox' ? [firefox.executablePath()].find(existsSync) || null : undefined;
export async function start(size = { width: 1280, height: 800 }, more = {}) {
  const executablePath = exe(), srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(readFileSync(page)); }); await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  const b = await chromium.launch({ executablePath, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), ctx = await b.newContext({ viewport: size, acceptDownloads: true, ...more }), p = await ctx.newPage(), errors = [], net = [];
  p.setDefaultTimeout(20000);
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); p.on('request', q => net.push(q.url())); const url = `http://127.0.0.1:${srv.address().port}/`; await p.goto(url);
  return { p, ctx, url, errors, net, stop: async () => { await b.close(); srv.close(); } };
}
/** A real writable folder inside the browser, filled with files {path: Buffer}. */
export async function folder(p, name, files) {
  await p.evaluate(async ([name, files]) => { const root = await navigator.storage.getDirectory(), top = await root.getDirectoryHandle(name, { create: true }); for (const [path, b64] of files) { const s = path.split('/'), f = s.pop(); let d = top; for (const x of s) d = await d.getDirectoryHandle(x, { create: true }); const w = await (await d.getFileHandle(f, { create: true })).createWritable(); await w.write(Uint8Array.from(atob(b64), c => c.charCodeAt(0))); await w.close(); } }, [name, Object.entries(files).map(([k, v]) => [k, Buffer.from(v).toString('base64')])]);
}
export const openFolder = async (p, name) => { await p.evaluate(async n => { const h = await (await navigator.storage.getDirectory()).getDirectoryHandle(n); await window.__sp.openStore(new window.__sp.FolderStore(h)); }, name); await ready(p); };
export const ready = p => p.waitForFunction(() => window.__sp.S.cur && window.__sp.S.busy === 0);
export const read = async (p, name, path) => { const s = await p.evaluate(async ([n, path]) => { try { let d = await (await navigator.storage.getDirectory()).getDirectoryHandle(n); const s = path.split('/'), f = s.pop(); for (const x of s) d = await d.getDirectoryHandle(x); const b = new Uint8Array(await (await (await d.getFileHandle(f)).getFile()).arrayBuffer()); let o = ''; for (const v of b) o += String.fromCharCode(v); return btoa(o); } catch { return null; } }, [name, path]); return s === null ? null : new Uint8Array(Buffer.from(s, 'base64')); };
export const saved = p => p.waitForFunction(() => !window.__sp.S.cur.doc.unsaved && document.getElementById('state').textContent !== 'Saving');
