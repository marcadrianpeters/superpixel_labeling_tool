// What the user's computer does with the tool: shown on request, to copy into a question. Nothing is sent.
const $ = id => document.getElementById(id), closed = new Set();

/** One quiet line at the bottom of the picture. Closed once, it stays away until the page is opened again. */
export function hint(kind, text, action) {
  if (closed.has(kind) || !$('hint').hidden) return; $('hint').hidden = false; $('hint').querySelector('span').textContent = text; $('hintDo').hidden = !action; if (action) { $('hintDo').textContent = action[0]; $('hintDo').onclick = action[1]; }
  $('hintClose').onclick = () => { closed.add(kind); $('hint').hidden = true; };
}
export function computer({ version, view, doc, images, folder, restarts }) {
  const ua = navigator.userAgent, name = [['Edge', /Edg\/([\d]+)/], ['Firefox', /Firefox\/([\d]+)/], ['Chrome', /Chrome\/([\d]+)/], ['Safari', /Version\/([\d]+).*Safari/]].find(([, r]) => r.test(ua)), lag = view.lag(), ms = v => (v < 10 ? v.toFixed(1) : Math.round(v)), chip = view.gl ? view.pen.name : view.slowGl;
  const how = view.gl ? 'with the graphics card' : view.slowGl ? 'by the processor, it was quicker here' : view.wide ? 'by the processor, this picture is too wide for the graphics card' : view.losses ? 'by the processor, the graphics card dropped out' : 'by the processor, no graphics card offered';
  return [['Tool', `version ${version}`], ['Browser', name ? `${name[0]} ${name[1].exec(ua)[1]}, ${navigator.platform}` : ua], ['Drawing', how], ['Graphics', chip || 'none'], ['Brush', lag === null ? 'paint a little to measure it' : `${ms(lag)} ms from the hand to the screen`], ['Picture', doc ? `${doc.w} x ${doc.h}, ${doc.n} superpixels` : 'none open'], ['Folder', images ? `${images} images, ${folder ? 'saved in the folder' : 'kept in the browser'}` : 'none open'], ['Processor', `${navigator.hardwareConcurrency || '?'} threads${navigator.deviceMemory ? `, ${navigator.deviceMemory} GB or more` : ''}`], ...(restarts ? [['Restarts', `${restarts} of a calculation`]] : [])];
}
export function about(facts, steps = false) {
  const slow = /processor/.test(facts.find(f => f[0] === 'Drawing')[1]); $('facts').replaceChildren(...facts.flatMap(([k, v]) => { const a = document.createElement('dt'), b = document.createElement('dd'); a.textContent = k; b.textContent = v; return [a, b]; })); $('steps').hidden = !steps && !slow;
  $('copyFacts').textContent = 'Copy'; $('copyFacts').onclick = async () => { try { await navigator.clipboard.writeText(facts.map(f => f.join(': ')).join('\n')); $('copyFacts').textContent = 'Copied'; } catch { getSelection().selectAllChildren($('facts')); $('copyFacts').textContent = 'Selected, press Ctrl C'; } }; $('about').showModal();
}
