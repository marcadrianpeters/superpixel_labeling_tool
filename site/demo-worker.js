// The live picture on the public page: the tool's own code, on a smaller example.
import { superpixels, boxes } from '../src/core/superpixels.js';
import { features, train, suggest, samples, join } from '../src/core/learn.js';
import { example } from '../src/demo.js';
let feat, ids, truth, last; const pool = [];
const jobs = {
  open({ i, w, h }) { const e = example(i, w, h, true), r = superpixels(e.rgba, w, h); feat = features(e.rgba, w, h, r.ids, r.n); ids = r.ids; truth = e.truth; last = null; return { rgba: e.rgba, ids: r.ids, n: r.n, box: boxes(r.ids, w, h, r.n) }; },
  /** The user's own strokes in, a class for every piece out, with the share of pixels that is really right. */
  suggest({ cls }) {
    const own = samples(feat, cls), all = join([own, own, own, ...pool]); if (new Set(all.y).size < 2) return null;
    last = suggest(train(all.X, all.y), feat, cls).cls; let ok = 0; for (let p = 0; p < ids.length; p++) if (last[ids[p]] === truth[p]) ok++;
    return { cls: last, right: ok / ids.length };
  },
  accept() { if (last) pool.push(samples(feat, last)); return true; },
  forget() { pool.length = 0; return true; },
};
self.onmessage = ({ data: { id, op, args } }) => self.postMessage({ id, r: jobs[op](args || {}) });
