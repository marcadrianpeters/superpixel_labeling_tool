// The class map of one image. It is the only truth: one byte per pixel, 0 = not labelled yet.
// Superpixels only choose pixels. Nothing but an edit method below ever changes a label.
import { boxes } from './superpixels.js';

export class Doc {
  constructor(w, h, labels = null, counts = null) {
    this.w = w; this.h = h; this.labels = labels || new Uint8Array(w * h);
    this.counts = counts || new Float64Array(256); if (!counts) for (const v of this.labels) this.counts[v]++;
    this.undoStack = []; this.redoStack = []; this.rev = 0; this.savedRev = 0; this.nextRev = 1; this.open = null; this.dirty = null; this.protect = false;
    this.ids = null; this.n = 0; this.maj = null; this.stale = new Set(); this.at = -1;
  }
  setSuperpixels(ids, n, box = null) { this.ids = ids; this.n = n; this.box = box || boxes(ids, this.w, this.h, n); this.maj = null; this.stale.clear(); this.at = -1; }
  hit(p) { const i = this.ids ? this.ids[p] : -1; if (i !== this.at) { this.at = i; this.stale.add(i); } }
  get unsaved() { return this.rev !== this.savedRev; }

  // --- one stroke = one undo step
  begin() { if (!this.open) this.open = { start: [], len: [], old: [], now: [] }; }
  end() {
    const o = this.open; this.open = null; if (!o || !o.start.length) return false;
    this.undoStack.push({ start: Uint32Array.from(o.start), len: Uint32Array.from(o.len), old: Uint8Array.from(o.old), now: Uint8Array.from(o.now), from: this.rev, to: this.nextRev });
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.rev = this.nextRev++; this.redoStack.length = 0; return true;
  }
  /** Take the running stroke back as if it never began: no undo step, redo stays. */
  cancel() { const o = this.open; this.open = null; if (o?.start.length) this.replay(o, o.old); }
  set(p, cls) {
    const old = this.labels[p]; if (old === cls || (this.protect && old && cls)) return;
    const o = this.open, i = o.start.length - 1;
    if (i >= 0 && o.start[i] + o.len[i] === p && o.old[i] === old && o.now[i] === cls) o.len[i]++;
    else { o.start.push(p); o.len.push(1); o.old.push(old); o.now.push(cls); }
    this.labels[p] = cls; this.counts[old]--; this.counts[cls]++; this.hit(p);
  }
  touch(x0, y0, x1, y1) {
    const d = this.dirty; if (!d) this.dirty = [x0, y0, x1, y1];
    else { d[0] = Math.min(d[0], x0); d[1] = Math.min(d[1], y0); d[2] = Math.max(d[2], x1); d[3] = Math.max(d[3], y1); }
  }
  takeDirty() { const d = this.dirty; this.dirty = null; return d; }
  replay(s, vals) {
    const sign = vals === s.old, w = this.w; let y0 = this.h, y1 = 0;
    for (let k = 0; k < s.start.length; k++) {
      const i = sign ? s.start.length - 1 - k : k, a = s.start[i], b = a + s.len[i], v = vals[i], was = sign ? s.now[i] : s.old[i];
      this.labels.fill(v, a, b); for (let p = a; p < b; p++) this.hit(p); this.counts[was] -= b - a; this.counts[v] += b - a;
      y0 = Math.min(y0, (a / w) | 0); y1 = Math.max(y1, ((b - 1) / w) | 0);
    }
    this.touch(0, y0, w - 1, y1);
  }
  undo() { this.end(); const s = this.undoStack.pop(); if (!s) return false; this.replay(s, s.old); this.rev = s.from; this.redoStack.push(s); return true; }
  redo() { const s = this.redoStack.pop(); if (!s) return false; this.replay(s, s.now); this.rev = s.to; this.undoStack.push(s); return true; }

  // --- which superpixels
  under(cx, cy, r, out = new Set()) {
    const { w, h, ids } = this, x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(w - 1, Math.floor(cx + r)), y1 = Math.min(h - 1, Math.floor(cy + r));
    const X = Math.floor(cx), Y = Math.floor(cy);
    if (X >= 0 && Y >= 0 && X < w && Y < h) out.add(ids[Y * w + X]);
    for (let y = Math.max(0, Math.floor(cy - r)); y <= y1; y++) for (let x = x0; x <= x1; x++)
      if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) out.add(ids[y * w + x]);
    return out;
  }
  along(ax, ay, bx, by, r, out = new Set()) {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / Math.max(1, r * 0.7)));
    for (let i = 0; i <= n; i++) this.under(ax + (bx - ax) * i / n, ay + (by - ay) * i / n, r, out);
    return out;
  }
  /** Superpixels that lie at least half inside a closed outline. */
  inside(points) {
    const hit = new Map(); this.scan(points, p => hit.set(this.ids[p], (hit.get(this.ids[p]) || 0) + 1));
    const out = new Set(); for (const [id, n] of hit) if (n * 2 >= this.area(id)) out.add(id);
    return out;
  }
  area(id) { let n = 0; this.each(id, () => n++); return n; }
  each(id, f) {
    const { w, ids, box } = this, o = id * 4;
    for (let y = box[o + 1]; y <= box[o + 3]; y++) for (let p = y * w + box[o], e = y * w + box[o + 2]; p <= e; p++) if (ids[p] === id) f(p);
  }
  scan(pts, f) {
    let lo = Infinity, hi = -Infinity; for (const [, y] of pts) { lo = Math.min(lo, y); hi = Math.max(hi, y); }
    for (let y = Math.max(0, Math.floor(lo)); y <= Math.min(this.h - 1, Math.ceil(hi)); y++) {
      const xs = [], Y = y + 0.5;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [ax, ay] = pts[i], [bx, by] = pts[j]; if ((ay > Y) !== (by > Y)) xs.push(ax + (Y - ay) / (by - ay) * (bx - ax)); }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.max(0, Math.ceil(xs[i] - 0.5)); x < Math.min(this.w, xs[i + 1] - 0.5); x++) f(y * this.w + x);
    }
  }

  // --- edits (call between begin and end)
  paintIds(set, cls) { for (const id of set) { this.each(id, p => this.set(p, cls)); const o = id * 4; this.touch(this.box[o], this.box[o + 1], this.box[o + 2], this.box[o + 3]); } }
  paintDots(ax, ay, bx, by, r, cls) { // pixel-exact brush: a capsule from a to b
    const { w, h } = this, R = Math.max(r, 0.5), x0 = Math.max(0, Math.floor(Math.min(ax, bx) - R)), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + R));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - R)), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by) + R)), dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    if (x1 < x0 || y1 < y0) return;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - ax, py = y + 0.5 - ay, t = L ? Math.max(0, Math.min(1, (px * dx + py * dy) / L)) : 0;
      if ((px - t * dx) ** 2 + (py - t * dy) ** 2 <= R * R) this.set(y * w + x, cls);
    }
    this.touch(x0, y0, x1, y1);
  }
  paintShape(points, cls) { this.scan(points, p => this.set(p, cls)); this.touch(0, 0, this.w - 1, this.h - 1); }
  /** Give every still open pixel this class. */
  fillRest(cls) { this.begin(); const l = this.labels; for (let p = 0; p < l.length; p++) if (!l[p]) this.set(p, cls); this.touch(0, 0, this.w - 1, this.h - 1); return this.end(); }
  /** Accept suggested classes (per superpixel, 0 = none); only open pixels change. */
  accept(perId, only = null) {
    this.begin(); const l = this.labels, ids = this.ids;
    if (only) for (const id of only) { if (perId[id]) this.each(id, p => { if (!l[p]) this.set(p, perId[id]); }); }
    else for (let p = 0; p < l.length; p++) if (!l[p] && perId[ids[p]]) this.set(p, perId[ids[p]]);
    this.touch(0, 0, this.w - 1, this.h - 1); return this.end();
  }
  /** Class per superpixel when at least 90 % of its pixels agree, else 0; open = unlabelled pixels. Counts again only where a label changed. */
  majority() {
    const { ids, labels, n, stale } = this; this.at = -1;
    if (this.maj && stale.size < n / 4) {
      const { cls, open, size } = this.maj; for (const i of stale) { let first = 0, votes = 0, o = 0; this.each(i, p => { const v = labels[p]; if (!v) o++; else if (!votes) { first = v; votes = 1; } else votes += v === first ? 1 : -1; }); open[i] = o; cls[i] = votes >= size[i] * 0.8 ? first : 0; }
      stale.clear(); return this.maj;
    }
    const first = new Uint8Array(n), votes = new Int32Array(n), size = new Int32Array(n), open = new Int32Array(n);
    for (let p = 0; p < ids.length; p++) { const i = ids[p], v = labels[p]; size[i]++; if (!v) { open[i]++; continue; } if (!votes[i]) { first[i] = v; votes[i] = 1; } else votes[i] += v === first[i] ? 1 : -1; }
    const cls = new Uint8Array(n); for (let i = 0; i < n; i++) if (votes[i] >= size[i] * 0.8) cls[i] = first[i];
    stale.clear(); return (this.maj = { cls, open, size });
  }
}
