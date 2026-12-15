// Viewer: index.html#d=<data>&mode=view|print&s=<section>&embed=1&get=pdf|docx

import { decode, readHash, hashOf } from './codec.js';
import { build } from './derive.js';
import { renderBooklet, footText } from './render.js';
import { setupEmbed } from './embed.js';

const $ = (id) => document.getElementById(id);
let lastData = null;
let model = null;

function setStatus(text, err = false) {
  const s = $('status');
  s.hidden = !text;
  s.textContent = text || '';
  s.classList.toggle('err', err);
}

// Download mode shows real pages; on a narrow screen, shrink them to fit instead of scrolling sideways.
function fitPages() {
  const b = $('booklet');
  if (!document.body.classList.contains('mode-print')) { b.style.zoom = ''; return; }
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;width:var(--page-w)';
  document.body.appendChild(probe);
  const pageW = probe.offsetWidth;
  probe.remove();
  const k = Math.min(1, (document.documentElement.clientWidth - 24) / pageW);
  b.style.zoom = k < 1 ? k.toFixed(3) : '';
}
window.addEventListener('resize', fitPages);

function applyMode(h) {
  const mode = h.mode === 'print' ? 'print' : 'view';
  document.body.classList.toggle('mode-print', mode === 'print');
  document.body.classList.toggle('mode-view', mode === 'view');
  $('to-view').setAttribute('aria-current', mode === 'view' ? 'page' : 'false');
  $('to-print').setAttribute('aria-current', mode === 'print' ? 'page' : 'false');
  $('to-view').href = hashOf({ ...h, mode: null, s: null });
  $('to-print').href = hashOf({ ...h, mode: 'print', s: null });
  $('print').hidden = mode !== 'print';
  fitPages();
}

// Paper size, and the foot line printed on every sheet but the first (the cover has its own).
function setPaper(paper, foot = '') {
  let st = $('paper-style');
  if (!st) { st = document.createElement('style'); st.id = 'paper-style'; document.head.appendChild(st); }
  const q = JSON.stringify(foot);   // a CSS string: same quoting rules for " and \
  st.textContent = `@media print { @page { size: ${paper === 'a4' ? 'A4' : 'letter'};
    @bottom-left { content: ${q}; font: italic 9pt 'Source Serif 4', serif; color: #5a5a5a; } }
    @page :first { @bottom-left { content: none; } } }`;
  document.documentElement.style.setProperty('--page-w', paper === 'a4' ? '210mm' : '8.5in');
  document.documentElement.style.setProperty('--page-h', paper === 'a4' ? '297mm' : '11in');
  fitPages();
}

async function show() {
  const h = readHash();
  setupEmbed(h.embed === '1');
  applyMode(h);
  if (!h.d) {
    $('booklet').hidden = true;
    setStatus('No booklet in this link. Make one with the editor (edit.html).');
    return;
  }
  if (h.d !== lastData) {
    lastData = h.d;
    $('print').disabled = true;
    $('docx').disabled = true;
    try {
      setStatus('Reading the booklet…');
      const data = await decode(h.d);
      model = await build(data, { onProgress: (i, n) => setStatus(`Drawing puzzles ${i} / ${n}…`) });
    } catch (e) {
      $('booklet').hidden = true;
      setStatus('This link could not be read: ' + e.message, true);
      return;
    }
    const c = model.d.contest;
    document.title = [model.seriesName, c.ep ? `Ep ${c.ep}` : '', c.title].filter(Boolean).join(' · ') + ' · Instruction Booklet';
    $('bar-title').textContent = [model.seriesName, c.title].filter(Boolean).join(' · ');
    setPaper(model.d.layout.paper, footText(model));
    $('booklet').innerHTML = renderBooklet(model);
    $('booklet').hidden = false;
    setStatus('');
    $('print').disabled = false;
    $('docx').disabled = false;
    // From the editor's Download menu: start the download straight away (once; not again on reload).
    if (h.get) {
      history.replaceState(null, '', hashOf({ ...h, get: null }));
      if (h.get === 'pdf') { await document.fonts?.ready; setTimeout(() => window.print(), 300); }
      if (h.get === 'docx') $('docx').click();
    }
    window.parent !== window && window.parent.postMessage({ type: 'instruction-booklet:ready', warnings: model.warn }, '*');
  }
  if (h.s) document.getElementById(h.s)?.scrollIntoView();
}

$('print').addEventListener('click', () => window.print());

// Word file: drawn from the Download-mode pages (solutions at the end), whatever mode is on screen.
$('docx').addEventListener('click', async () => {
  const btn = $('docx'), b = $('booklet'), body = document.body;
  const wasView = body.classList.contains('mode-view'), zoom = b.style.zoom;
  btn.disabled = true; btn.textContent = 'Making Word file…';
  try {
    const { bookletToDocx } = await import('./docx.js');
    body.classList.replace('mode-view', 'mode-print');
    b.style.zoom = '';
    const blob = await bookletToDocx(b, { paper: model.d.layout.paper, title: document.title });
    const name = (model.d.contest.title || 'instruction-booklet').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'instruction-booklet';
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${name}.docx` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch (e) {
    alert('Could not make the Word file: ' + e.message);
  } finally {
    if (wasView) body.classList.replace('mode-print', 'mode-view');
    b.style.zoom = zoom;
    btn.disabled = false; btn.textContent = 'Download Word';
  }
});
// Mode links change the hash: a history entry, so Back works.
window.addEventListener('hashchange', show);
// Details open in print: show solutions inside cards are hidden anyway; nothing to do.
show();
