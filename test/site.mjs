// Serves docs/ the way GitHub Pages does: under the repository's name, without headers of our own.
import http from 'node:http'; import { readFileSync, existsSync, statSync } from 'node:fs'; import { join, dirname, extname } from 'node:path'; import { fileURLToPath } from 'node:url'; import { chromium } from 'playwright-core'; import { exe } from './browser.mjs';
export const web = join(dirname(fileURLToPath(import.meta.url)), '../docs'), BASE = '/superpixel_labeling_tool/';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.txt': 'text/plain', '.xml': 'application/xml' };
export async function serve() {
  const got = [], srv = http.createServer((q, r) => {
    got.push(q.url);
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname), rel = path.startsWith(BASE) ? path.slice(BASE.length) || 'index.html' : null;
    const f = rel === null || rel.includes('..') ? null : [rel, `${rel}.html`].map(x => join(web, x)).find(x => existsSync(x) && statSync(x).isFile());
    r.writeHead(f ? 200 : 404, { 'content-type': f ? types[extname(f)] || 'application/octet-stream' : 'text/html' }); r.end(readFileSync(f || join(web, '404.html')));
  });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok)); return { srv, got, url: `http://127.0.0.1:${srv.address().port}${BASE}` };
}
export async function site(size = { width: 1280, height: 800 }, more = {}) {
  const { srv, got, url } = await serve(), b = await chromium.launch({ executablePath: exe(), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), ctx = await b.newContext({ viewport: size, acceptDownloads: true, ...more }), p = await ctx.newPage(), errors = [], net = [];
  p.setDefaultTimeout(20000); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); p.on('request', q => net.push(q.url())); await p.goto(url);
  return { p, ctx, url, errors, net, got, stop: async () => { await b.close(); srv.close(); } };
}
/** Draw on the live picture, points as shares of its width and height. */
export async function draw(p, pts) { const b = await p.locator('#live').boundingBox(), at = ([x, y]) => [b.x + x * b.width, b.y + y * b.height]; await p.mouse.move(...at(pts[0])); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...at(q), { steps: 6 }); await p.mouse.up(); await p.waitForFunction(() => /from you/.test(document.querySelector('#say').textContent)); }
export const loaded = (p, i = 0) => p.waitForSelector(`#live[data-ready="${i}"]`);
