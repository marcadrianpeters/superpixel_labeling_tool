// A worker that cannot hang the tool: one job at a time, a sign of life for every step, a restart when it dies or falls silent.
// The worker keeps no knowledge of its own, so throwing it away never loses anything.
export class Stopped extends Error { constructor() { super('stopped'); this.name = 'Stopped'; } }
const WAYS = 'This address does not allow the tool to work. Download the file and open it.';

export function helper(makers, { limit = 45000, every = 1000 } = {}) {
  let w = null, way = 0, alive = false, now = null, quiet = 0, last = 0, clock = 0, n = 0, queue = [];
  const run = (op, args = {}, { step, part, first } = {}) => {
    let job; const p = new Promise((ok, no) => { job = { id: ++n, op, args, step, part, first, ok, no, tried: 0 }; }); if (first) queue.splice(queue.filter(j => j.first).length, 0, job); else queue.push(job);
    p.cancel = () => { if (job === now) { drop(); now = null; } else if (queue.includes(job)) queue = queue.filter(j => j !== job); else return; job.no(new Stopped()); next(); }; p.running = () => job === now; next(); return p;
  };
  const drop = () => { w?.terminate(); w = null; alive = false; };
  function boot() {
    while (way < makers.length) try { w = makers[way](); break; } catch { way++; }
    if (!w) { const all = [now, ...queue].filter(Boolean); now = null; queue = []; for (const j of all) j.no(new Error(WAYS)); return; }
    const me = w; w.onmessage = ({ data: d }) => {
      if (me !== w) return; alive = true; quiet = 0; if (!now || d.id !== now.id) return; const j = now;
      if (d.step !== undefined) j.step?.(d.step, d.text); else if (d.part) j.part?.(d.part, d.r);
      else { now = null; if (d.error !== undefined) { if (d.memory) drop(); j.no(Object.assign(new Error(d.error), { memory: d.memory })); } else j.ok(d.r); next(); }
    };
    w.onerror = e => { e.preventDefault?.(); if (me !== w) return; if (!alive) { drop(); way++; if (now) { queue.unshift(now); now = null; } next(); } else again('stopped unexpectedly'); };
  }
  function next() {
    if (now || !queue.length) return; now = queue.shift(); quiet = 0; last = performance.now(); if (!w) boot(); if (!now) return;
    if (!clock) clock = setInterval(watch, run.every); const j = now;
    try { w.postMessage({ id: j.id, op: j.op, args: typeof j.args === 'function' ? j.args() : j.args }); } catch (e) { now = null; j.no(Object.assign(new Error(e.message), { memory: true })); next(); }
  }
  function watch() { // a sleeping laptop or a hidden page is not a silent worker: one look counts two seconds at most
    if (!now) { clearInterval(clock); clock = 0; return; } const t = performance.now(); quiet += Math.min(t - last, 2 * run.every); last = t; if (quiet > run.limit) again('gave no answer'); else if (quiet > run.limit / 4) now.step?.(null, 'Taking longer than usual');
  }
  function again(why) { const j = now; drop(); now = null; run.restarts++; if (j) { if (j.tried++) j.no(new Error(`The calculation ${why}, twice. Your labels are safe.`)); else queue.unshift(j); } next(); }
  Object.assign(run, { limit, every, restarts: 0, idle: () => !now && !queue.length, worker: () => w }); return run;
}
