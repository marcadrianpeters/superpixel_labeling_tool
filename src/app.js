/* global __WORKER__, __VERSION__ */
import { Doc } from './core/doc.js';
import { autoCount } from './core/superpixels.js';
import { samples } from './core/learn.js';
import { helper, Stopped } from './helper.js';
import { FolderStore, BrowserStore, ExampleStore, recent } from './store.js';
import { View } from './view.js';
import { exampleClasses } from './demo.js';
import { about, hint, computer } from './about.js';

const $ = id => document.getElementById(id), stage = $('stage'), over = $('over');
const HOME = [{ id: 1, name: 'Background', color: '#5b8def' }, { id: 2, name: 'Skin', color: '#f2c14e' }, { id: 3, name: 'Wound', color: '#e5484d' }];
const OLD = [{ id: 1, name: 'Object', color: '#e5484d' }, { id: 2, name: 'Background', color: '#5b8def' }]; // a folder of the Python version: its one class was whatever had been marked
const COLORS = ['#5b8def', '#f2c14e', '#e5484d', '#4fb286', '#b07cd8', '#ef8a3c', '#58c4d4', '#d86a9e', '#9aa83a', '#8d6e54'];
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));

// --- three helpers: the front one answers the user, the back one prepares images, the pen writes labels and never waits for the others
const makers = [() => new Worker(URL.createObjectURL(new Blob([__WORKER__], { type: 'text/javascript' })))];
const front = helper(makers), back = helper(makers), pen = helper(makers);
const view = new View(stage, over);
const phone = matchMedia('(max-width:700px)'), room = () => { view.top = phone.matches ? 10 : 52; if (view.fitted) view.fit(); }; phone.onchange = room; room(); // on a phone the options lie below the picture, not on it

const S = { store: null, images: [], meta: null, i: -1, cache: new Map(), cur: null, tool: 'paint', snap: true, size: 0, cls: 1, sug: null, busy: 0, run: 0, pool: new Map() };
const ses = { drag: null, points: [], mouse: null, box: null, base: null, space: false };

// --- small helpers
let toastT; function toast(t, ms = 4000) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { $('toast').hidden = true; }, ms); }
// Whatever takes longer than a moment says what it is, how far it is, and can be stopped where that makes sense.
const works = []; function work(text, cancel) {
  const w = { text, cancel, share: null, note: '', open: false, step(share, note) { if (share !== null && share !== undefined) { w.share = share; w.note = ''; } if (note) w.note = note; drawBusy(); }, say(t) { w.text = t; drawBusy(); }, done() { clearTimeout(w.t); const i = works.indexOf(w); if (i >= 0) works.splice(i, 1); S.busy = works.length; drawBusy(); } };
  w.t = setTimeout(() => { w.open = true; drawBusy(); }, 150); works.push(w); S.busy = works.length; return w;
}
function drawBusy() { const w = works.findLast(x => x.open), b = $('busy'); b.hidden = !w; if (!w) return; b.querySelector('span').textContent = `${w.text}${w.share === null ? '' : ` ${Math.round(w.share * 100)} %`}${w.note ? `. ${w.note}` : ''}`; b.querySelector('progress').hidden = w.share === null; b.querySelector('progress').value = w.share || 0; const c = b.querySelector('button'); c.hidden = !w.cancel; c.onclick = () => { w.cancel?.(); }; }
const press = (b, on) => b.setAttribute('aria-pressed', String(!!on)), pressed = b => b.getAttribute('aria-pressed') === 'true';
const info = name => (S.meta.images[name] ||= { mask: null, ms: 0, open: 1 });
const palette = () => { const p = Array.from({ length: Math.max(...S.meta.classes.map(c => c.id)) + 1 }, () => [0, 0, 0]); for (const c of S.meta.classes) p[c.id] = rgb(c.color); return p; };
const stem = n => n.replace(/\.[^.]+$/, '');
function maskName(name) { // a.png and a.jpg never share a file; a name once given stays
  const m = info(name); if (m.mask) return m.mask; const used = new Set(Object.values(S.meta.images).map(v => v.mask)), twins = S.images.filter(i => stem(i.name).toLowerCase() === stem(name).toLowerCase()).length > 1;
  let n = twins ? `${name}.png` : `${stem(name)}.png`; for (let k = 2; used.has(n); k++) n = `${stem(name)}_${k}.png`; return (m.mask = n);
}

// --- project
async function openStore(store) {
  if (!await store.allowed()) return toast('The browser was not allowed to use this folder.');
  await saveAll(); const run = ++S.run, wk = work('Reading the folder', () => { if (S.run === run) S.run++; });
  try {
    const images = await store.images(n => { if (run !== S.run) throw new Stopped(); wk.say(`Reading the folder, ${n} images`); }); if (run !== S.run) return; if (!images.length) return toast('No images in this folder. PNG, JPEG, TIFF, WebP, BMP and GIF work.', 6000);
    let meta = null; const raw = await store.read('superpixel.json'); if (raw) try { meta = JSON.parse(new TextDecoder().decode(raw)); } catch { await store.write(`superpixel.damaged-${Date.now()}.json`, raw); toast('The project file was damaged. A copy was kept, the labels are untouched.', 8000); }
    let old = false; if (!meta?.classes?.length && !store.example) for (const im of images) if (old = !!await store.read(`segmentation_masks/${stem(im.name)}_binary.png`)) break;
    if (!meta?.classes?.length) meta = { version: 1, classes: structuredClone(store.example ? exampleClasses : old ? OLD : HOME), images: {} }; meta.images ||= {};
    clearTimeout(saveT); clearTimeout(metaT); for (const p of S.cache.values()) p.cancel(); S.pool.clear();
    Object.assign(S, { store, images, meta, i: -1, cur: null, sug: null, prepared: false, cls: meta.classes[0].id }); S.cache.clear(); for (const im of images) maskName(im.name);
    $('start').hidden = true; document.body.classList.remove('empty'); $('project').textContent = store.name; $('folderPop').hidden = true; if (store.folder) recent.add(store.root);
    wk.done(); let first; S.first = new Promise(ok => { first = ok; }); drawClasses(); drawStrip(); const last = Math.max(0, images.findIndex(im => im.name === meta.last)), opened = go(last); (S.cache.get(images[last].name)?.picture || opened).then(first); opened.then(first); await opened; S.recall = recall(run); S.recall.then(() => { S.waiting = run === S.run ? false : S.waiting; S.recall = null; prepareAll(run); if (run === S.run) learn(true); });
    if (!store.folder && !store.example) toast('This browser cannot write into folders. Your work is kept in the browser (not in a private window); Export gives you all files.', 9000);
    if (!store.folder) room4(store);
  } catch (e) { if (!(e instanceof Stopped)) toast(`This folder could not be opened: ${e.message}`, 8000); } finally { wk.done(); }
}
async function room4(store) { try { const { quota, usage } = await navigator.storage.estimate(), left = Math.round((quota - usage) / 1e6); if (left < 300 && S.store === store) hint('room', `This browser has only ${left} MB left for your labels. Export now and then, or make room on the disk.`); } catch { /* not told */ } }
async function pickFolder() {
  if (!window.showDirectoryPicker) return $('pick').click();
  try { await openStore(new FolderStore(await window.showDirectoryPicker({ mode: 'readwrite', id: 'superpixel' }))); } catch (e) { if (e.name !== 'AbortError') toast(e.message); }
}
const GIB = navigator.deviceMemory || 8, MOST = (GIB >= 8 ? 150 : GIB >= 4 ? 80 : 40) * 1e6; // pixels one picture may have: about 20 bytes each while it is cut
/** One image with labels and superpixels, from the cache or the disk. The promise is the finished image; .picture comes earlier, .cancel() stops it. */
function load(i, who = back, hold = false) {
  const im = S.images[i], store = S.store, key = im.name, was = S.cache.get(key);
  if (was) { if (who === front && !was.entry && !was.began()) was.cancel(); else { was.hold ||= hold; return was; } }
  let job = null, off = false, seen, fine, gave; const picture = new Promise(ok => { seen = ok; }), feat = new Promise((ok, no) => { fine = ok; gave = no; }); feat.catch(() => {});
  const p = (async () => {
    const mk = maskName(key), [file, labels, old, sp] = await Promise.all([im.file(), store.read(`labels/${mk}`), store.read(`segmentation_masks/${stem(key)}_binary.png`), store.read(`superpixel_masks/${mk}`)]); if (off) throw new Stopped();
    let photo; const e = await new Promise((ok, no) => {
      job = who('open', { file, labels, old, sp, most: MOST }, { first: true, step: (v, t) => { p.share = v; p.watch?.(v, t); }, part: (name, r) => {
        if (name === 'picture') { photo ||= r; seen(photo); } else if (name === 'feat') fine(r); else if (!p.entry) { const doc = new Doc(r.w, r.h, r.labels, r.counts); doc.setSuperpixels(r.ids, r.n, r.box); p.entry = { key, doc, rgba: photo.rgba, v: 0, from: r.from, feat, problem: labels && r.problem }; ok(p.entry); }
      } }); job.then(r => { if (r.made) store.write(`superpixel_masks/${mk}`, r.made).catch(() => {}); }).catch(x => { gave(x); no(x); });
    });
    if (e.problem) { const m = info(key); m.mask = null; maskName(key); m.mask = m.mask === mk ? `${stem(key)}_${Date.now()}.png` : m.mask; setTimeout(() => toast(`${mk} does not fit ${key}. It was left as it is; new labels go to ${m.mask}.`, 9000)); }
    if (e.doc.counts[0] < e.doc.labels.length) info(key).open = e.doc.counts[0] / e.doc.labels.length;
    return e;
  })();
  Object.assign(p, { picture, hold, entry: null, share: null, began: () => !!job?.running(), cancel() { if (p.entry) return; off = true; if (S.cache.get(key) === p) S.cache.delete(key); job?.cancel(); } });
  S.cache.set(key, p); p.catch(() => { if (S.cache.get(key) === p) S.cache.delete(key); }); return p;
}
async function go(i) {
  if (!S.store || i < 0 || i >= S.images.length || (i === S.i && S.cur)) return;
  cancelTool(); save(); teach(); const run = S.run; S.i = i; S.cur = null; S.sug = null; clearTimeout(smallT); $('small').hidden = $('sugBtns').hidden = true; $('sugState').textContent = ''; $('time').textContent = ''; S.meta.last = S.images[i].name; metaLater(); $('name').textContent = S.images[i].name; $('name').title = S.images[i].name; $('pos').textContent = `${i + 1} / ${S.images.length}`; $('prev').disabled = i === 0; $('next').disabled = i === S.images.length - 1; markStrip();
  const near = new Set([i - 1, i, i + 1].map(k => S.images[k]?.name)); for (const [k, p] of S.cache) if (!near.has(k) && !p.hold) p.cancel(); // nobody waits for an image that was only passed by
  $('fail').hidden = true; document.body.classList.add('wait'); const wk = work('Opening the picture'), here = () => S.i === i && S.run === run, t = performance.now(); let p;
  try {
    p = load(i, front); p.watch = (v, n) => { if (v > 0.15) wk.say('Making superpixels'); wk.step(v, n); };
    if (!p.entry) { let first = false; p.picture.then(x => { if (!here() || p.entry) return; first = true; view.picture({ w: x.w, h: x.h, ids: null, takeDirty() {} }, x.rgba); view.fit(); }); setTimeout(() => { if (here() && !first && !p.entry) view.clear(); }, 150); } // the old picture never stands under a new name
    const e = await p; if (!here()) return;
    S.cur = e; const seen = view.rgba === e.rgba; view.show(e.doc, e.rgba); if (!seen) view.fit(); S.shown = performance.now() - t; $('state').className = ''; state(); refresh(); slowHint(); learn(true);
    const big = e.doc.labels.length / 1e6, keep = big * GIB > 240 || big > 40 ? [i + 1] : [i + 1, i - 1]; for (const [k, q] of S.cache) if (k !== e.key && !q.hold && !keep.some(j => S.images[j]?.name === k)) { if (!q.entry) q.cancel(); else if (!q.entry.doc.unsaved) S.cache.delete(k); }
    if (big < 80) for (const k of keep) if (S.images[k]) load(k).catch(() => {});
  } catch (e) { if (here() && !(e instanceof Stopped)) { view.clear(); if (e.memory) for (const [k, q] of S.cache) if (!q.entry?.doc.unsaved) { q.cancel(); S.cache.delete(k); } state('Cannot read this image', true); $('fail').hidden = false; $('failText').textContent = e.memory ? 'There is not enough memory for this picture. Close other tabs or programs, then try again. Your labels are safe.' : `Cannot open ${S.images[i].name}: ${e.message}`; } } finally { wk.done(); if (S.i === i) document.body.classList.remove('wait'); if (p) p.watch = null; }
}
$('retry').onclick = () => { const i = S.i; S.i = -1; go(i); };
/** Learn again from up to four images that were finished on another day. */
async function recall(run) {
  const done = S.images.filter((x, i) => i !== S.i && info(x.name).open < 0.2).slice(-4); S.waiting = done.length > 0; learn(true); // no proposal from half the knowledge
  for (const im of done) { if (run !== S.run) return; const i = S.images.indexOf(im); try { const p = load(i, back, true), { doc: d, key, feat } = await p, f = await feat; if (run !== S.run) return; learned(key, f, d.majority().cls); p.hold = false; if (Math.abs(i - S.i) > 1 && !d.unsaved) S.cache.delete(key); } catch { /* one image less to learn from */ } }
}
/** Superpixels for the whole folder, one after the other, while the user already works. */
async function prepareAll(run) {
  for (const im of S.images) {
    if (run !== S.run) return; const mk = maskName(im.name); try { if (S.cache.has(im.name) || await S.store.read(`superpixel_masks/${mk}`)) continue; const store = S.store, r = await back('open', { file: await im.file(), most: MOST, only: true }); if (run === S.run && r.made && !await store.read(`superpixel_masks/${mk}`)) await store.write(`superpixel_masks/${mk}`, r.made); } catch { /* shown when the image is opened */ }
  }
  if (run === S.run) S.prepared = true;
}

// --- saving: only after an edit, never by looking
let saveT, metaT, chain = Promise.resolve();
const later = () => { clearTimeout(saveT); saveT = setTimeout(save, 700); };
const metaLater = () => { clearTimeout(metaT); metaT = setTimeout(() => saveMeta().catch(() => {}), 700); };
const csv = v => (/[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
const times = () => `image,ms\n${Object.entries(S.meta.images).filter(([, m]) => m.ms).map(([n, m]) => `${csv(n)},${Math.round(m.ms)}`).join('\n')}\n`;
async function saveMeta() { const s = S.store; if (!s) return; const enc = new TextEncoder(); await s.write('superpixel.json', enc.encode(JSON.stringify(S.meta, null, 1))); await s.write('labels/time.csv', enc.encode(times())); }
function save() {
  const e = S.cur, store = S.store; if (!e) return chain; clearTimeout(saveT); if (!e.doc.unsaved) return chain;
  const d = e.doc, mk = maskName(e.key); let rev; info(e.key).open = d.counts[0] / d.labels.length; state('Saving');
  chain = chain.then(async () => { try { await store.write(`labels/${mk}`, await pen('encode', () => { rev = d.rev; return { labels: d.labels, w: d.w, h: d.h }; }, { first: true })); d.savedRev = rev; if (S.store === store) await saveMeta(); state(); } catch (x) { state('Not saved', true); toast(`Saving failed: ${x.message}. Your labels are still here; free the folder and press Save.`, 9000); } }); return chain;
}
const saveAll = () => { save(); return chain; };
function state(t, bad) { const e = S.cur; $('state').textContent = t || (!e ? '' : e.doc.unsaved ? 'Unsaved' : e.doc.counts[0] < e.doc.labels.length ? 'Saved' : ''); $('state').classList.toggle('bad', !!bad); }

// --- after every change
function refresh() {
  const e = S.cur; if (!e) return; const N = e.doc.labels.length; for (const el of document.querySelectorAll('.cls')) { const c = e.doc.counts[+el.dataset.id] / N; el.querySelector('span').textContent = c ? `${c < 0.01 ? '<1' : Math.round(c * 100)} %` : ''; }
  const open = e.doc.counts[0] / N; $('lOpen').textContent = `Open ${open > 0 && open < 0.01 ? '<1' : Math.round(open * 100)} %`; $('rest').disabled = !open; $('undo').disabled = !e.doc.undoStack.length; $('redo').disabled = !e.doc.redoStack.length; stripBar(S.i, open);
}
function changed() { view.draw(); refresh(); state(); later(); learn(); }
function edit(f) { const d = S.cur?.doc; if (!d) return; d.begin(); f(d); if (d.end()) changed(); else view.draw(); }

// --- the helper that learns while you label
let learnT, learnRun = 0;
function learn(now) { clearTimeout(learnT); learnT = setTimeout(learnNow, now ? 0 : 90); }
function learned(key, feat, cls) { if (feat.n !== cls.length) return; const own = samples(feat, cls); if (own.y.length) S.pool.set(key, own); else S.pool.delete(key); }
async function teach() { const e = S.cur, run = S.run; if (e && e.taught !== e.doc.rev) { clearTimeout(learnT); learnRun++; e.taught = e.doc.rev; const v = e.v, cls = e.doc.majority().cls.slice(); try { const f = await e.feat; if (v === e.v && run === S.run) learned(e.key, f, cls); } catch { /* one image less to learn from */ } } } // leaving an image: keep what it taught
async function learnNow() {
  const e = S.cur, my = ++learnRun, on = pressed($('suggest')); if (!e) return; if (!on || S.waiting) return showSug(null); const v = e.v, still = () => my === learnRun && S.cur === e && v === e.v;
  if (!e.doc.counts[0]) say('Every pixel has a label.'); const wait = setTimeout(() => { if (still() && e.doc.counts[0] && (S.pool.size || e.doc.counts[0] < e.doc.labels.length)) say('Working out the proposal'); }, S.sug ? 300 : 0); // the old sentence never stands beside new strokes
  try {
    const feat = await e.feat; if (!still()) return; const m = e.doc.majority(), rev = e.doc.rev; learned(e.key, feat, m.cls); e.taught = rev; if (S.asked && !S.asked.running()) S.asked.cancel(); // only the newest question counts
    const r = await (S.asked = front('suggest', { feat, cls: m.cls, valid: S.meta.classes.map(c => c.id), others: [...S.pool].filter(([k]) => k !== e.key).slice(-8).map(([, x]) => x) })); if (still()) showSug(r);
  } catch (x) { if (!(x instanceof Stopped) && still()) showSug(null); } finally { clearTimeout(wait); }
}
function say(t) { $('sugState').textContent = t; $('sugState').classList.remove('warn'); }
const missing = r => { const has = new Set(r.classes); return S.meta.classes.filter(c => !has.has(c.id)).map(c => c.name); };
function showSug(r) {
  S.sug = r; view.suggest(r); const e = S.cur, open = e ? e.doc.counts[0] : 0, on = pressed($('suggest')); $('sugBtns').hidden = !r || !open;
  const gone = r && open ? missing(r) : []; $('sugState').classList.toggle('warn', gone.length > 0); lookSmall();
  $('sugState').textContent = !on ? 'Off' : S.waiting && open ? 'Learning from your earlier images' : !open ? 'Every pixel has a label.' : gone.length ? `${gone.join(', ')} not painted yet, so it is missing in the stripes.` : r ? (r.learned ? 'Striped = proposed, also from your earlier images. Paint over what is wrong.' : 'Striped = proposed. Paint over what is wrong.') : 'Paint a little of two classes, then the rest is proposed.';
}
function accept() { const d = S.cur?.doc; if (!d) return; if (!S.sug || S.sug.cls.length !== d.n) return toast(!pressed($('suggest')) ? 'Suggestions are switched off.' : d.counts[0] ? 'No suggestion yet. Paint a little of two classes.' : 'Every pixel has a label already.'); if (!pressed($('lLabels'))) flip($('lLabels')); else look(); if (d.accept(S.sug.cls)) { $('sugBtns').hidden = true; say(d.counts[0] ? '' : 'Every pixel has a label.'); changed(); } }

// small left-over pieces: only pointed at
let smallT, smallJob; function lookSmall() {
  clearTimeout(smallT); smallJob?.cancel(); // only the newest labels count
  $('small').hidden = true; S.small = []; const e = S.cur; if (!e || e.doc.counts[0] > e.doc.labels.length * 0.02) return;
  smallT = setTimeout(async () => { const rev = e.doc.rev, job = smallJob = back('small', () => ({ labels: e.doc.labels, w: e.doc.w, h: e.doc.h }), { first: true }), l = await job.catch(() => []); if (S.cur !== e || e.doc.rev !== rev) return; S.small = l; $('small').hidden = !l.length; $('small').textContent = `Check ${l.length} small piece${l.length > 1 ? 's' : ''}`; S.smallAt = 0; }, 250);
}
function nextSmall() { const d = S.cur?.doc, s = S.small?.shift(); if (!d || !s) return; S.small.push(s); const n = S.small.length; S.smallAt = S.smallAt % n + 1; $('small').textContent = n > 1 ? `Piece ${S.smallAt} of ${n}, next` : 'Paint over it if it is wrong'; view.centre(s[0], s[1], Math.min(4, 60 / Math.sqrt(s[2]))); view.mark([d.ids[s[1] * d.w + s[0]]]); }

// --- superpixels again: labels stay, zoom stays
let regenT, regenRun = 0, regenJob = null;
async function regen() {
  const e = S.cur, box = ses.box; if (!e || !box) return; const my = ++regenRun, auto = pressed($('auto')); ses.base ||= { ids: e.doc.ids, n: e.doc.n, box: e.doc.box, feat: e.feat }; $('revert').hidden = false; regenJob?.cancel();
  const wk = work('Making superpixels', () => job.cancel()); let fine, gave; const feat = new Promise((ok, no) => { fine = ok; gave = no; }); feat.catch(() => {});
  const mk = maskName(e.key), store = S.store, job = regenJob = front('regen', () => ({ rgba: e.rgba, w: e.doc.w, h: e.doc.h, ids: ses.base?.ids || e.doc.ids, box, opts: { count: +$('count').value || null, compactness: auto ? null : +$('compact').value } }), { step: (v, t) => wk.step(v, t), part: (name, r) => { if (name === 'feat') return fine(r); wk.done(); if (my === regenRun) putPieces(e, { ...r, feat }); } });
  try { const r = await job; if (my === regenRun && r.png) store.write(`superpixel_masks/${mk}`, r.png).catch(() => toast('The superpixels could not be saved. Labels are not affected.')); } catch (x) { gave(x); if (my === regenRun && S.cur === e && ses.base?.ids === e.doc.ids) endBox(); if (!(x instanceof Stopped)) toast(x.memory ? 'Not enough memory for that. Try a smaller box, or close other tabs.' : x.message, 8000); } finally { wk.done(); }
}
function putPieces(e, r) { e.doc.setSuperpixels(r.ids, r.n, r.box); e.feat = r.feat; e.v++; if (S.cur === e) { view.pieces(); showSug(null); learn(true); } }
function startBox(b) { ses.box = b; ses.base = null; const [x0, y0, x1, y1] = b, d = S.cur.doc, area = (x1 - x0) * (y1 - y0), all = area === d.labels.length; $('count').value = all ? autoCount(d.w, d.h) : Math.max(4, Math.round(area / (d.labels.length / d.n) * 4)); $('boxHint').textContent = all ? 'Whole image' : 'In the box'; $('whole').hidden = all; press($('auto'), true); regen(); view.draw(); }
function endBox() { ses.box = ses.base = null; $('revert').hidden = true; $('whole').hidden = false; $('boxHint').textContent = 'Drag a box, or take the'; view.draw(); }
async function revert() { const e = S.cur, b = ses.base; if (!b || !e) return; regenRun++; regenJob?.cancel(); putPieces(e, b); endBox(); const png = await back('pieces', { ids: b.ids, n: b.n, w: e.doc.w, h: e.doc.h }); if (png) S.store.write(`superpixel_masks/${maskName(e.key)}`, png).catch(() => {}); }

// --- tools
function setTool(t) { cancelTool(); S.tool = t; for (const b of document.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === t); for (const o of $('opts').children) o.hidden = !o.dataset.for.split(' ').includes(t); over.className = t === 'hand' ? 'pan' : t === 'pieces' ? 'box' : ''; hover(); }
function cancelTool() { ses.points = []; ses.drag = null; S.cur?.doc.end(); endBox(); }
function setSize(v) { S.size = Math.max(0, Math.min(100, v)); $('size').value = S.size; $('sizeOut').textContent = S.size ? `${S.size * 2} px` : S.snap ? 'one' : '1 px'; hover(); }
function setSnap(v) { S.snap = v; for (const b of $('snap').children) b.classList.toggle('on', (b.dataset.v === '1') === v); setSize(S.size); }
const brush = erase => (erase || S.tool === 'erase' ? 0 : S.cls);
function hover() {
  const d = S.cur?.doc; if (!d) return; const m = ses.mouse; let set = [];
  if (m && S.snap && !ses.space && !ses.pan) { const [x, y] = view.toImage(...m); if (S.tool === 'line' && ses.points.length) set = closing() ? d.inside(ses.points) : d.along(...ses.points.at(-1), x, y, S.size); else if (['paint', 'erase', 'line'].includes(S.tool)) set = d.under(x, y, S.size); }
  view.look.active = brush(ses.drag?.erase); view.mark(set); view.draw();
}
function closing() { if (ses.points.length < 3 || !ses.mouse) return false; const [x, y] = view.toScreen(...ses.points[0]); return Math.hypot(x - ses.mouse[0], y - ses.mouse[1]) < (ses.touch ? 22 : 11); }
function stroke(d, a, b, erase) { if (S.snap) d.paintIds(d.along(...a, ...b, S.size), brush(erase)); else d.paintDots(...a, ...b, S.size, brush(erase)); view.draw(); }
function endLine(closed) {
  const p = ses.points; ses.points = []; if (p.length > 1) edit(d => { if (closed) { if (S.snap) d.paintIds(d.inside(p), S.cls); else d.paintShape(p, S.cls); } else for (let i = 1; i < p.length; i++) { if (S.snap) d.paintIds(d.along(...p[i - 1], ...p[i], S.size), S.cls); else d.paintDots(...p[i - 1], ...p[i], S.size, S.cls); } }); hover();
}
view.drawOver = g => {
  $('endLine').hidden = ses.points.length < 2;
  const m = ses.mouse; g.lineWidth = 1.5;
  const two = f => { g.strokeStyle = '#000a'; g.lineWidth = 3.5; f(); g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; f(); g.stroke(); };
  if (ses.points.length) { two(() => { g.beginPath(); ses.points.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...view.toScreen(...p))); if (m) g.lineTo(...(closing() ? view.toScreen(...ses.points[0]) : m)); }); for (const [i, p] of ses.points.entries()) { g.beginPath(); g.arc(...view.toScreen(...p), i ? 3 : closing() ? 9 : 6, 0, 7); g.fillStyle = i ? '#fff' : '#f0b429'; g.fill(); } }
  const b = ses.drag?.box || ses.box; if (b) { const [x, y] = view.toScreen(b[0], b[1]), [X, Y] = view.toScreen(b[2], b[3]); two(() => { g.beginPath(); g.rect(x, y, X - x, Y - y); }); }
  if (m && !ses.space && !ses.pan && ['paint', 'erase', 'line'].includes(S.tool) && S.cur) { const r = Math.max(S.snap && !S.size ? 3 : 2, (S.size || 0.5) * view.scale / view.dpr); two(() => { g.beginPath(); g.arc(...m, r, 0, 7); }); if (brush(ses.drag?.erase) === 0) two(() => { g.beginPath(); g.moveTo(m[0] + r + 4, m[1] - r - 4); g.lineTo(m[0] + r + 11, m[1] - r - 4); }); }
};
const at = ev => { const r = over.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
over.addEventListener('contextmenu', ev => ev.preventDefault());
over.addEventListener('touchstart', ev => ev.preventDefault(), { passive: false }); // else the browser takes a quick stroke for a scroll and swallows the next tap on a button
// Two fingers move and zoom. What the first finger had begun is taken back, so zooming never leaves a label.
const fingers = new Map(); let before = null;
const spread = () => { const [a, b] = [...fingers.values()]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1]))]; };
over.addEventListener('pointerdown', ev => {
  ses.touch = ev.pointerType === 'touch'; if (!ses.touch) return; if (ev.isPrimary) { fingers.clear(); ses.pinch = false; } fingers.set(ev.pointerId, at(ev));
  if (fingers.size === 1) { before = { points: [...ses.points], rev: S.cur?.doc.rev }; return; } ev.stopImmediatePropagation(); over.setPointerCapture(ev.pointerId); if (ses.pinch || !S.cur) return;
  ses.pinch = true; const d = S.cur.doc; ses.pan = ses.drag = ses.mouse = null; d.cancel(); if (d.rev !== before.rev && d.undo()) changed(); ses.points = before.points; hover();
}, true);
over.addEventListener('pointermove', ev => {
  if (!fingers.has(ev.pointerId)) return; if (!ses.pinch) return void fingers.set(ev.pointerId, at(ev)); ev.stopImmediatePropagation(); active(); if (fingers.size !== 2) return void fingers.set(ev.pointerId, at(ev));
  const [x, y, r] = spread(); fingers.set(ev.pointerId, at(ev)); const [X, Y, R] = spread(); view.zoom(R / r, x, y); view.pan(X - x, Y - y);
}, true);
for (const t of ['pointerup', 'pointercancel']) over.addEventListener(t, ev => { if (!fingers.delete(ev.pointerId) || !ses.pinch) return; ev.stopImmediatePropagation(); if (!fingers.size) ses.pinch = false; }, true);
over.addEventListener('pointerdown', ev => {
  const d = S.cur?.doc; if (!d) return; document.activeElement?.blur?.(); active(); over.setPointerCapture(ev.pointerId); ses.mouse = at(ev); const p = view.toImage(...ses.mouse);
  if (ev.button === 1 || ses.space || S.tool === 'hand') { ev.preventDefault(); ses.pan = ses.mouse; over.classList.add('pan'); return; }
  if (S.tool === 'pieces') { if (ev.button === 0) { endBox(); ses.drag = { a: p, box: null }; } return; }
  if (S.tool === 'line' && ev.button === 0) { if (closing()) return endLine(true); ses.points.push(p); return hover(); }
  if (S.tool === 'line' && ses.points.length) { ses.points.pop(); return hover(); } // right click takes the last corner back
  if (ev.button !== 0 && ev.button !== 2) return; ses.drag = { last: p, erase: ev.button === 2 }; d.begin(); stroke(d, p, p, ses.drag.erase); hover();
});
over.addEventListener('pointermove', ev => {
  view.event ||= ev.timeStamp; const m = at(ev); active(); if (ses.pan) { view.pan(m[0] - ses.pan[0], m[1] - ses.pan[1]); ses.pan = ses.mouse = m; return; } ses.mouse = m; const g = ses.drag, d = S.cur?.doc; if (!d) return;
  if (g?.a) { const p = view.toImage(...m), c = (v, hi) => Math.max(0, Math.min(hi, Math.round(v))); g.box = [c(Math.min(p[0], g.a[0]), d.w), c(Math.min(p[1], g.a[1]), d.h), c(Math.max(p[0], g.a[0]), d.w), c(Math.max(p[1], g.a[1]), d.h)]; return view.draw(); }
  if (g) for (const q of ev.getCoalescedEvents?.().length ? ev.getCoalescedEvents() : [ev]) { const p = view.toImage(...at(q)); stroke(d, g.last, p, g.erase); g.last = p; } hover();
});
const up = () => { if (ses.pan) { ses.pan = null; if (S.tool !== 'hand' && !ses.space) over.classList.remove('pan'); return hover(); } const g = ses.drag; ses.drag = null; if (!g) return; if (g.a) { const b = g.box; if (b && b[2] - b[0] > 3 && b[3] - b[1] > 3) startBox(b); return view.draw(); } if (S.cur?.doc.end()) changed(); hover(); slowHint(); };
over.addEventListener('pointerup', up); over.addEventListener('pointercancel', up);
over.addEventListener('pointerleave', () => { if (!ses.drag && !ses.pan) { ses.mouse = null; hover(); } });
over.addEventListener('dblclick', () => { if (S.tool === 'line') endLine(false); });
stage.addEventListener('wheel', ev => { if (!S.cur) return; ev.preventDefault(); active(); const dy = ev.deltaY || ev.deltaX; if (ev.shiftKey) return setSize(S.size + (dy < 0 ? 1 : -1) * Math.max(1, Math.round(S.size / 8))); view.zoom(Math.exp(-dy * (ev.deltaMode ? 0.05 : ev.ctrlKey ? 0.01 : 0.0018)), ...at(ev)); hover(); }, { passive: false });

// --- classes
function drawClasses() {
  $('classes').replaceChildren(...S.meta.classes.map((c, i) => {
    const el = document.createElement('div'); el.className = 'cls'; el.dataset.id = c.id; el.title = i < 9 ? `Key ${i + 1}` : ''; el.innerHTML = '<input type="color" title="Colour"><input type="text" aria-label="Class name" readonly maxlength="40"><span></span><kbd></kbd>'; const [col, name, , key] = el.children; col.value = c.color; name.value = c.name; name.size = Math.max(3, c.name.length); key.textContent = i < 9 ? i + 1 : '';
    col.oninput = () => { c.color = col.value; look(); metaLater(); }; name.ondblclick = () => { name.readOnly = false; name.select(); }; name.title = 'Double click to rename'; name.onblur = () => { name.readOnly = true; c.name = name.value.trim() || c.name; name.value = c.name; metaLater(); }; name.onkeydown = ev => { if (ev.key === 'Enter') name.blur(); else if (name.readOnly && ev.key === 'F2') name.ondblclick(); };
    el.onclick = () => pick(c.id); el.oncontextmenu = ev => { ev.preventDefault(); drop(c); }; return el;
  })); pick(S.cls); look(); refresh();
}
function pick(id) { S.cls = id; for (const el of document.querySelectorAll('.cls')) el.classList.toggle('on', +el.dataset.id === id); if (S.tool === 'erase') setTool('paint'); hover(); }
function look() { press($('photo'), false); view.look.palette = palette(); view.look.labels = pressed($('lLabels')); view.look.edges = pressed($('lEdges')); view.look.open = pressed($('lOpen')); view.look.suggest = view.look.labels; view.look.alpha = $('alpha').value / 100; view.draw(); }
async function drop(c) { // a class that is used anywhere stays
  if (S.meta.classes.length < 2) return; await saveAll(); if (S.cur?.doc.counts[c.id]) return toast(`${c.name} is used in this image. Erase it first.`);
  let off = false; const wk = work('Looking for this class', () => { off = true; }), run = S.run, store = S.store; try {
    for (const [i, im] of S.images.entries()) { wk.step(i / S.images.length); if (off || run !== S.run) return; const own = S.cache.get(im.name)?.entry?.doc; if (own ? own.counts[c.id] : await back('uses', { labels: await store.read(`labels/${maskName(im.name)}`), old: c.id === 1 ? await store.read(`segmentation_masks/${stem(im.name)}_binary.png`) : null, id: c.id }, { first: true })) return toast(`${c.name} is used in ${im.name}, so it stays.`); }
  } catch (e) { return toast(`${c.name} stays: not every image could be checked (${e.message}).`); } finally { wk.done(); } S.meta.classes = S.meta.classes.filter(x => x !== c); if (S.cls === c.id) S.cls = S.meta.classes[0].id; drawClasses(); metaLater(); toast(`${c.name} removed.`);
}
$('addClass').onclick = () => { if (!S.meta) return; const id = Math.max(...S.meta.classes.map(c => c.id)) + 1; if (id > 32) return toast('32 classes are the limit.'); S.meta.classes.push({ id, name: `Class ${id}`, color: COLORS[(id - 1) % COLORS.length] }); S.cls = id; drawClasses(); metaLater(); $('classes').lastChild.children[1].ondblclick(); };

// --- strip
const see = new IntersectionObserver(l => { for (const e of l) if (e.isIntersecting) { see.unobserve(e.target); thumb(e.target); } }, { root: $('strip'), rootMargin: '200px' });
async function thumb(b) { const im = S.images[+b.dataset.i], name = () => { const t = document.createElement('em'); t.textContent = im.name; b.prepend(t); }; if (/\.tiff?$/i.test(im.name)) return name(); await S.first; // the opened photo comes before its small copies
  try { const r = await pen('thumb', { file: await im.file() }); if (!b.isConnected) return; const i = new Image(); i.alt = ''; i.src = URL.createObjectURL(r); i.onload = () => URL.revokeObjectURL(i.src); b.prepend(i); } catch { name(); } }
function drawStrip() { see.disconnect(); $('strip').replaceChildren(...S.images.map((im, i) => { const b = document.createElement('button'); b.dataset.i = i; b.title = im.name; b.append(document.createElement('i')); b.onclick = () => go(i); see.observe(b); return b; })); S.images.forEach((im, i) => stripBar(i, info(im.name).open)); }
function stripBar(i, open) { const b = $('strip').children[i]; if (!b) return; b.lastChild.style.width = `${Math.round((1 - open) * 100)}%`; b.classList.toggle('done', open === 0); }
function markStrip() { [...$('strip').children].forEach((b, k) => b.classList.toggle('on', k === S.i)); $('strip').children[S.i]?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }

// --- time: real working time in ms; pauses, hidden tabs and waiting for superpixels do not count
let lastMove = 0, lastTick = performance.now(); function active() { lastMove = performance.now(); }
setInterval(() => { const now = performance.now(), dt = now - lastTick; lastTick = now; if (S.cur && !S.busy && !document.hidden && now - lastMove < 30000 && dt < 2000) { const m = info(S.cur.key); m.ms += dt; if (m.ms - (m.at || 0) > 5000) { Object.defineProperty(m, 'at', { value: m.ms, configurable: true, enumerable: false }); metaLater(); } } const ms = S.cur ? info(S.cur.key).ms : 0; $('time').textContent = S.cur ? `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}` : ''; }, 200);

// --- export
async function exportAll() {
  if (!S.store || S.exporting) return; S.exporting = true; let off = false, job = null; const store = S.store, images = S.images, wk = work('Exporting', () => { off = true; job?.cancel(); });
  try {
    await saveAll(); const files = [], items = [], enc = new TextEncoder(); let part = 0;
    for (const [i, im] of images.entries()) {
      if (off) throw new Stopped(); wk.say(`Exporting ${i + 1} of ${images.length}:`); wk.step(i / images.length); const d = S.store === store ? S.cache.get(im.name)?.entry?.doc : null, mk = maskName(im.name); let args;
      if (d) { if (d.counts[0] === d.labels.length) continue; args = () => ({ name: im.name, raw: d.labels, w: d.w, h: d.h }); } else { const [labels, old] = await Promise.all([store.read(`labels/${mk}`), store.read(`segmentation_masks/${stem(im.name)}_binary.png`)]); if (!labels && !old) continue; args = { name: im.name, file: await im.file(), labels, old }; }
      const r = await (job = pen('pack', args, { first: true, step: (v, t) => wk.step(v === null ? null : (i + v) / images.length, t) })); if (!r) continue; if (r.open) part++; files.push([`labels/${mk}`, r.png]); items.push({ name: r.name, w: r.w, h: r.h, regions: r.regions });
    }
    if (off) throw new Stopped(); if (!files.length) return toast('Nothing is labelled yet.'); wk.say('Writing the files'); wk.step(1); wk.cancel = null; drawBusy(); const classes = S.meta.classes.map(c => ({ id: c.id, name: c.name }));
    const whole = [...files, ['classes.txt', enc.encode(`0 not labelled\n${classes.map(k => `${k.id} ${k.name}`).join('\n')}\n`)], ['time.csv', enc.encode(times())]], n = `${files.length} image${files.length === 1 ? '' : 's'}`, rest = part ? ` ${part} still ${part === 1 ? 'has' : 'have'} open pixels.` : '', left = images.length - files.length, none = left ? ` ${left} without labels left out.` : '';
    const out = await pen('bundle', { items, classes, files: store.folder ? [] : whole, zipped: !store.folder }, { first: true });
    if (store.folder) { whole.push(['coco.json', out]); for (const [k, [p, b]] of whole.entries()) { wk.step(k / whole.length); await store.write(`export/${p}`, b); } toast(`${n} written to ${store.name}/export: masks and coco.json.${rest}${none}`, 8000); } else { const a = document.createElement('a'); a.href = URL.createObjectURL(out); a.download = `${store.name}-labels.zip`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast(`${n} in the zip: masks and coco.json.${rest}${none}`, 8000); }
  } catch (e) { toast(e instanceof Stopped ? 'Export stopped. Nothing was written.' : `Export failed: ${e.message}`, 8000); } finally { S.exporting = false; wk.done(); }
}

// --- buttons and keys
const flip = b => { press(b, !pressed(b)); look(); };
const act = { undo: () => { ses.points = []; if (S.cur?.doc.undo()) changed(); }, redo: () => { if (S.cur?.doc.redo()) changed(); }, fit: () => view.fit(), rest: () => { if (S.cur?.doc.fillRest(S.cls)) changed(); }, suggest: () => { press($('suggest'), !pressed($('suggest'))); learn(true); }, protect: () => { press($('protect'), !pressed($('protect'))); syncProtect(); }, save: () => saveAll().then(() => saveMeta()).catch(() => {}) };
const syncProtect = () => { if (S.cur) S.cur.doc.protect = pressed($('protect')); };
over.addEventListener('pointerdown', syncProtect, true); over.addEventListener('pointerdown', () => { if (pressed($('photo')) && S.tool !== 'hand') look(); }, true);
for (const b of document.querySelectorAll('[data-tool]')) b.onclick = () => setTool(b.dataset.tool);
for (const b of $('snap').children) b.onclick = () => setSnap(b.dataset.v === '1');
$('endLine').onclick = () => { ses.mouse = null; endLine(false); }; $('more').onclick = () => { const on = document.body.classList.toggle('more'); $('more').setAttribute('aria-expanded', on); };
$('undo').onclick = act.undo; $('redo').onclick = act.redo; $('fit').onclick = act.fit; $('rest').onclick = act.rest; $('suggest').onclick = act.suggest; $('protect').onclick = act.protect; $('save').onclick = act.save; $('accept').onclick = accept; $('small').onclick = nextSmall; 
let photoAt = 0; // a click keeps the photo until the next click or stroke, holding shows it as long as held
$('photo').onpointerdown = ev => { $('photo').setPointerCapture(ev.pointerId); photoAt = pressed($('photo')) ? 0 : ev.timeStamp; bare(); }; $('photo').onpointerup = ev => { if (ev.timeStamp - photoAt < 350) press($('photo'), true); else look(); }; $('photo').onpointercancel = look; $('photo').onclick = ev => { if (!ev.detail) { if (pressed($('photo'))) look(); else { bare(); press($('photo'), true); } } }; $('export').onclick = exportAll;
$('prev').onclick = () => go(S.i - 1); $('next').onclick = () => go(S.i + 1); for (const l of ['lLabels', 'lEdges', 'lOpen']) $(l).onclick = () => flip($(l)); $('alpha').oninput = look; $('size').oninput = () => setSize(+$('size').value);
$('reload').onclick = async () => { if (S.store) { const n = S.images[S.i]?.name; await saveAll(); S.meta.last = n; await saveMeta().catch(() => {}); await openStore(S.store); toast('Read again from the disk.'); } };
$('whole').onclick = () => { if (S.cur) startBox([0, 0, S.cur.doc.w, S.cur.doc.h]); }; $('revert').onclick = revert; $('auto').onclick = () => { press($('auto'), !pressed($('auto'))); compactOut(); regen(); };
const compactOut = () => { $('compactOut').textContent = pressed($('auto')) ? 'auto' : $('compact').value; }; $('compact').oninput = () => { press($('auto'), false); compactOut(); clearTimeout(regenT); regenT = setTimeout(regen, 150); }; $('count').oninput = () => { clearTimeout(regenT); regenT = setTimeout(regen, 300); };
$('open1').onclick = pickFolder; $('demo').onclick = () => openStore(new ExampleStore(i => back('example', { i }, { first: true }))); $('pick').onchange = ev => { const f = [...ev.target.files]; if (f.length) openStore(new BrowserStore((f[0].webkitRelativePath || 'Images').split('/')[0], f)); ev.target.value = ''; };
const facts = () => computer({ version: __VERSION__, view, doc: S.cur?.doc, images: S.images.length, folder: S.store?.folder, restarts: front.restarts + back.restarts + pen.restarts });
/** One quiet line, only when drawing was measured to be slow in the user's own hands. */
function slowHint() { const ms = view.lag(); if (ms === null || ms < 50) return; const none = !view.gl || /swiftshader|llvmpipe|software|basic render/i.test(view.gl && view.pen.name); if (none && !view.wide) hint('slow', 'Drawing is slow: this browser does not use the graphics card.', ['How to turn it on', () => about(facts(), true)]); else hint('slow', 'Drawing is slow on this computer. A smaller window or a smaller picture helps.'); }
async function menu(into, small) { const l = await recent.list(), b = (t, f) => { const e = document.createElement('button'); e.textContent = t; e.onclick = () => { $('folderPop').hidden = true; f(); }; return e; }, out = small ? [] : [b('Open folder', pickFolder), b('Example', $('demo').onclick), b('About this computer', () => about(facts()))]; if (l.length) { const s = document.createElement('small'); s.textContent = 'Last folders'; out.push(s, ...l.map(r => b(r.name, () => openStore(new FolderStore(r.handle))))); } into.replaceChildren(...out); }
$('folder').onclick = async () => { if (!S.store) return pickFolder(); const p = $('folderPop'); if (p.hidden) await menu(p); p.hidden = !p.hidden; }; document.addEventListener('pointerdown', ev => { if (!ev.target.closest('.menu')) $('folderPop').hidden = true; });
function bare() { Object.assign(view.look, { labels: false, suggest: false, edges: false, open: false }); view.mark([]); view.draw(); }
const KEYS = [['1 to 9', 'Class'], ['B  E  L', 'Paint, erase, line'], ['Right mouse', 'Erase'], ['X', 'Superpixels or pixels'], ['[  ]', 'Brush size'], ['Wheel', 'Zoom'], ['Space, H', 'Move the picture'], ['F', 'Whole picture'], ['R', 'New superpixels'], ['V (hold)', 'Only the image'], ['W  O', 'Borders, open pixels'], ['K', 'Keep labels'], ['Enter', 'Accept proposal'], ['S', 'Suggest on or off'], ['G', 'Fill the rest'], ['N', 'Next small piece'], ['←  →', 'Image before, next'], ['Ctrl Z, Y', 'Undo, redo']];
$('keys').querySelector('dl').append(...KEYS.flatMap(([k, t]) => { const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = k; b.textContent = t; return [a, b]; })); $('help').onclick = () => $('keys').showModal();
addEventListener('keydown', ev => {
  const t = ev.target; if (document.querySelector('dialog[open]') || (t.matches?.('input[type=text],input[type=number]') && !t.readOnly)) return; active(); const k = ev.key.toLowerCase();
  if (ev.ctrlKey || ev.metaKey) { const f = { z: ev.shiftKey ? act.redo : act.undo, y: act.redo, s: act.save }[k]; if (f) { ev.preventDefault(); f(); } return; } if (ev.altKey) return;
  const f = { b: () => setTool('paint'), e: () => setTool('erase'), l: () => setTool('line'), r: () => setTool('pieces'), h: () => setTool('hand'), x: () => setSnap(!S.snap), '[': () => setSize(S.size - Math.max(1, Math.round(S.size / 6))), ']': () => setSize(S.size + Math.max(1, Math.round(S.size / 6))), f: act.fit, w: () => flip($('lEdges')), o: () => flip($('lOpen')), k: act.protect, s: act.suggest, g: act.rest, arrowleft: () => go(S.i - 1), arrowright: () => go(S.i + 1), '?': () => $('keys').showModal(), escape: () => { cancelTool(); $('folderPop').hidden = true; hover(); }, enter: () => (ses.points.length ? endLine(false) : accept()), backspace: () => { ses.points.pop(); hover(); }, v: bare, n: nextSmall, ' ': () => { ses.space = true; over.classList.add('pan'); hover(); } }[k];
  if (f) { ev.preventDefault(); if (!ev.repeat || '[]'.includes(k) || k.startsWith('arrow')) f(); } else if (/^[1-9]$/.test(k) && S.meta?.classes[k - 1]) pick(S.meta.classes[k - 1].id);
});
addEventListener('keyup', ev => { if (ev.key === ' ') { ses.space = false; if (S.tool !== 'hand') over.classList.remove('pan'); hover(); } if (ev.key.toLowerCase() === 'v') look(); });
addEventListener('beforeunload', ev => { if (S.cur?.doc.unsaved) { save(); ev.preventDefault(); } }); document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); saveMeta().catch(() => {}); } });
setTimeout(() => view.check(), 200); setTool('paint'); setSnap(true); compactOut(); menu($('recent'), true); window.__sp = { S, view, ses, openStore, FolderStore, front, back, pen };
