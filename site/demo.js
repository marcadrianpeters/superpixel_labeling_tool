// Live picture: paint a few pieces, the rest is proposed. Everything runs in this browser.
const W = 960, H = 720, PICTURES = [2, 4, 8], $ = s => document.querySelector(s);
const cv = $('#live'), ctx = cv.getContext('2d'), say = $('#say'), score = $('#score'), chips = [...document.querySelectorAll('[data-class]')];
const colours = [null, [91, 141, 239], [242, 193, 78], [229, 72, 77]];
// Two classes come with a stroke, so the first stroke of a visitor already completes the picture.
const GIVEN = [[1, [[.05, .35], [.07, .8]]], [1, [[.9, .36], [.88, .6]]], [1, [[.25, .05], [.78, .05]]], [1, [[.55, .655], [.96, .725]]], [2, [[.3, .57], [.41, .67]]], [2, [[.52, .2], [.64, .25]]], [2, [[.78, .5], [.74, .62]]]];
const lost = () => { say.textContent = 'The live picture could not start here. The tool itself may still work: open it above.'; cv.removeAttribute('aria-busy'); };
const worker = new Worker('demo-worker.js'), wait = new Map(); let seq = 0;
worker.onmessage = ({ data: { id, r } }) => { wait.get(id)(r); wait.delete(id); };
worker.onerror = e => { e.preventDefault(); lost(); };
const ask = (op, args) => new Promise(ok => { wait.set(++seq, ok); worker.postMessage({ id: seq, op, args }); });

let at = 0, pic = null, cls, prop, history = [], now = 3, hover = -1, strokes = 0, busy = false, again = false;
const pick = c => { now = c; for (const b of chips) b.setAttribute('aria-pressed', String(+b.dataset.class === c)); };

const img = ctx.createImageData(W, H), px = new Uint32Array(img.data.buffer); let before = null; // what each piece looked like last time
function draw() {
  if (!pic) return; const { rgba, ids, box, n } = pic, look = new Uint16Array(n); let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let k = 0; k < n; k++) { const own = cls[k], c = own || (prop ? prop[k] : 0), on = k === hover && !own; look[k] = on ? 200 + now : own ? 100 + own : c; if (!before || before[k] !== look[k]) { const o = k * 4; if (box[o] < x0) x0 = box[o]; if (box[o + 1] < y0) y0 = box[o + 1]; if (box[o + 2] > x1) x1 = box[o + 2]; if (box[o + 3] > y1) y1 = box[o + 3]; } } before = look; if (x1 < 0) return;
  for (let y = y0; y <= y1; y++) for (let x = x0, p = y * W + x0; x <= x1; x++, p++) {
    const k = ids[p], q = p * 4, l = look[k], t = colours[l % 100], a = l >= 200 ? .7 : l >= 100 ? .62 : l ? ((x + y) % 14 < 6 ? .52 : .2) : 0; let r = rgba[q], g = rgba[q + 1], b = rgba[q + 2]; if (a) { r = r * (1 - a) + t[0] * a; g = g * (1 - a) + t[1] * a; b = b * (1 - a) + t[2] * a; }
    if ((x + 1 < W && ids[p + 1] !== k) || (y + 1 < H && ids[p + W] !== k)) { r = r * .72 + 71.4; g = g * .72 + 71.4; b = b * .72 + 71.4; } px[p] = 0xff000000 | b << 16 | g << 8 | r;
  }
  ctx.putImageData(img, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
}
let asked = false; const redraw = () => { if (!asked) { asked = true; requestAnimationFrame(() => { asked = false; draw(); }); } };

const near = (x, y, r, f) => { for (let v = Math.max(0, y - r | 0); v <= Math.min(H - 1, y + r); v += 3) for (let u = Math.max(0, x - r | 0); u <= Math.min(W - 1, x + r); u += 3) if ((u - x) ** 2 + (v - y) ** 2 <= r * r) f(pic.ids[v * W + u]); };
const stroke = (a, b, c, r) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4) || 1; for (let i = 0; i <= n; i++) near(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, r, k => { cls[k] = c; }); };

async function propose() {
  if (busy) { again = true; return; } busy = true; const slow = setTimeout(() => { if (strokes) say.textContent = 'Working out the rest'; }, 300), mine = pic, r = await ask('suggest', { cls }); clearTimeout(slow); busy = false; if (mine !== pic) return;
  const show = r && (at > 0 || strokes > 0); prop = show ? r.cls : null; score.textContent = show ? `${(Math.floor(r.right * 1000) / 10).toFixed(1)} % match the true mask` : ''; $('#next').disabled = !show; $('#here').hidden = at > 0 || strokes > 0; redraw(); // the first picture stays a photo until the visitor draws
  if (again) { again = false; await propose(); }
}
async function open(i) {
  at = i; pic = null; before = null; $('#next').disabled = true; if (i) say.textContent = 'Making the next picture'; const r = await ask('open', { i: PICTURES[i], w: W, h: H }); pic = r; cls = new Uint8Array(r.n); prop = null; history = []; strokes = 0; $('#undo').disabled = true;
  if (i === 0) for (const [c, [a, b]] of GIVEN) stroke([a[0] * W, a[1] * H], [b[0] * W, b[1] * H], c, 4);
  pick(3); await propose(); $('#next').hidden = i === PICTURES.length - 1; cv.dataset.ready = String(i); cv.removeAttribute('aria-busy');
  say.textContent = i === 0 ? 'Background and leaf have a few strokes. Draw over the brown spot, the rest is proposed.' : `Picture ${i + 1}: proposed from what you accepted before. Paint over what is wrong.`;
}
const place = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) / b.width * W, (e.clientY - b.top) / b.height * H]; }, size = () => 5 * W / cv.getBoundingClientRect().width;
let from = null;
cv.addEventListener('pointerdown', e => { if (!pic || e.button) return; e.preventDefault(); cv.setPointerCapture(e.pointerId); history.push(cls.slice()); $('#undo').disabled = false; $('#here').hidden = true; from = place(e); stroke(from, from, now, size()); redraw(); });
cv.addEventListener('pointermove', e => { if (!pic) return; const p = place(e); if (from) { stroke(from, p, now, size()); from = p; redraw(); return; } if (e.pointerType === 'touch') return; const x = Math.min(W - 1, Math.max(0, p[0] | 0)), y = Math.min(H - 1, Math.max(0, p[1] | 0)), k = pic.ids[y * W + x]; if (k !== hover) { hover = k; redraw(); } });
const end = async () => { if (!from) return; from = null; hover = -1; strokes++; await propose(); say.textContent = `${strokes} ${strokes === 1 ? 'stroke' : 'strokes'} from you. Striped = proposed. Paint over what is wrong.`; };
cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end); cv.addEventListener('pointerleave', () => { hover = -1; redraw(); });
for (const b of chips) b.addEventListener('click', () => pick(+b.dataset.class));
$('#undo').addEventListener('click', async () => { if (!history.length) return; cls = history.pop(); strokes = Math.max(0, strokes - 1); $('#undo').disabled = !history.length; redraw(); await propose(); });
$('#next').addEventListener('click', async () => { if (busy || !pic) return; await ask('accept'); await open(at + 1); });
$('#again').addEventListener('click', async () => { await ask('forget'); await open(0); });
cv.width = W; cv.height = H; open(0);
