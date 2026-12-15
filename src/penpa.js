// Draws Penpa links with public Penpa's own code.  Public penpa's page is loaded into a hidden frame
// that we own (srcdoc + <base>), so its scripts come from swaroopg92.github.io but we can call them.
// One frame is reused for every puzzle; jobs run one at a time.

export const PUBLIC = 'https://swaroopg92.github.io/penpa-edit/';

let framePromise = null;
let queue = Promise.resolve();
const results = new Map();

function waitFor(cond, ms, what) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      let v;
      try { v = cond(); } catch (e) { if (e?.abort) return reject(e); v = null; }
      if (v) return resolve(v);
      if (Date.now() - t0 > ms) return reject(new Error(`Penpa: timed out ${what}`));
      setTimeout(tick, 40);
    };
    tick();
  });
}

function frame() {
  if (!framePromise) {
    framePromise = (async () => {
      const r = await fetch(PUBLIC);
      if (!r.ok) throw new Error(`Could not load Penpa (${r.status})`);
      const html = (await r.text())
        .replace(/<!-- Google Tag Manager -->[\s\S]*?<!-- End Google Tag Manager -->/g, '')
        .replace(/<head>/i, `<head><base href="${PUBLIC}">`);
      const f = document.createElement('iframe');
      f.setAttribute('aria-hidden', 'true');
      f.tabIndex = -1;
      f.title = 'Penpa (hidden)';
      f.style.cssText = 'position:fixed;left:-20000px;top:0;width:1400px;height:1000px;border:0;visibility:hidden';
      f.srcdoc = html;
      document.body.appendChild(f);
      await waitFor(() => f.contentWindow.pu && typeof f.contentWindow.load === 'function', 30000, 'starting');
      return f.contentWindow;
    })();
    framePromise.catch(() => { framePromise = null; });
  }
  return framePromise;
}

export function penpaQuery(link) {
  const m = String(link || '').trim().match(/[?#](m=[\s\S]*)$/);
  if (!m) throw new Error('Not a full Penpa link. Short links (tinyurl, LMI /s/) cannot be read; paste the full penpa-edit link.');
  return m[1].replace(/&+$/, '');
}

function geometry(pu) {
  const rs = pu.centerlist.map((k) => Math.floor(k / pu.nx0) - 2);
  const cs = pu.centerlist.map((k) => (k % pu.nx0) - 2);
  const top = Math.min(...rs), left = Math.min(...cs);
  return {
    rows: Math.max(...rs) - top + 1, cols: Math.max(...cs) - left + 1,
    K: (r, c) => (left + c + 2) + (top + r + 2) * pu.nx0
  };
}

function exportLayer(w, layer) {
  const pu = w.pu, d = w.document;
  pu.mode.qa = layer === 'puzzle' ? 'pu_q' : 'pu_a';
  w.eval('UserSettings').show_solution = layer !== 'puzzle';   // top-level const in penpa, not on window
  pu.redraw();
  d.getElementById('nb_type3').checked = true;    // svg
  d.getElementById('nb_margin2').checked = true;  // no white border
  return pu.resizecanvas();
}

const count = (o) => (o ? Object.keys(o).length : 0);

const LAYERS = ['number', 'numberS', 'surface', 'line', 'lineE', 'wall', 'symbol', 'frame', 'cage', 'killercages', 'arrows', 'thermo', 'squareframe', 'polygon'];
const signature = (pu) => ['pu_q', 'pu_a'].map((qa) => LAYERS.map((l) => count(pu[qa]?.[l])).join(',')).join('|');

async function settle(pu, { step = 60, still = 3, max = 2500 } = {}) {
  let last = signature(pu), same = 0;
  for (const t0 = Date.now(); same < still && Date.now() - t0 < max;) {
    await new Promise((r) => setTimeout(r, step));
    const s = signature(pu);
    same = s === last && /[1-9]/.test(s.split('|')[0]) ? same + 1 : 0;   // an empty puzzle layer is not loaded yet
    last = s;
  }
}

// keys: { A: { row: 5 } | { col: 1 }, … } (1-based).  Returns images, size, keys read from the answer layer.
// solved: the link is a finished solution (answer drawn as givens is fine), so keys are read even with no answer layer.
export function render(link, keys = {}, { solved = false } = {}) {
  const id = link + '|' + JSON.stringify(keys) + (solved ? '|solved' : '');
  if (results.has(id)) return results.get(id);
  const job = queue.then(async () => {
    const q = penpaQuery(link);
    const w = await frame();
    const prev = w.pu;
    // Penpa reports a broken link as an uncaught error inside its frame: catch it and fail fast.
    let broken = null;
    const onErr = (e) => { broken = e.reason || e.error || e.message || 'error'; };
    w.addEventListener('error', onErr);
    w.addEventListener('unhandledrejection', onErr);
    try {
      try { w.load(q); } catch (e) { broken = e; }
      await waitFor(() => {
        if (broken) throw Object.assign(new Error('Penpa could not read this link (is it complete?)'), { abort: true });
        // load() always makes a new pu; the old one staying means penpa failed on this link
        return w.pu && w.pu !== prev && w.pu.nx > 0 && w.pu.point && w.pu.point.length;
      }, 8000, 'loading the puzzle').catch((e) => {
        if (e.abort) throw e;
        throw new Error('Penpa could not read this link. Is it the complete penpa-edit link?');
      });
    } finally {
      w.removeEventListener('error', onErr);
      w.removeEventListener('unhandledrejection', onErr);
    }
    // Penpa fills some layers (e.g. grid lines drawn as edges) a moment after load(): wait until they stop changing.
    await settle(w.pu);
    const pu = w.pu, g = geometry(pu);
    const answers = count(pu.pu_a.number) + count(pu.pu_a.surface) + count(pu.pu_a.line) + count(pu.pu_a.symbol) + count(pu.pu_a.lineE);
    const out = { cellPx: pu.size, rows: g.rows, cols: g.cols, size: `${g.rows}x${g.cols}`, answers };
    out.puzzleSvg = exportLayer(w, 'puzzle');
    out.solutionSvg = answers ? exportLayer(w, 'solution') : null;

    const at = (r, c) => {
      const k = g.K(r, c), a = pu.pu_a.number[k], qn = pu.pu_q.number[k];
      if (a && a[0] !== '') return String(a[0]);
      if (qn && qn[0] !== '') return String(qn[0]);
      return pu.pu_a.surface[k] || pu.pu_q.surface[k] ? 'X' : '?';
    };
    out.keys = {};
    for (const [label, k] of Object.entries(keys)) {
      const isRow = k.row != null, i = (k.row ?? k.col) - 1;
      if (!(i >= 0 && i < (isRow ? g.rows : g.cols))) continue;
      let cells = Array.from({ length: isRow ? g.cols : g.rows }, (_, j) => (isRow ? at(i, j) : at(j, i)));
      if (k.reverse) cells = cells.reverse();
      out.keys[label] = { line: isRow ? 'row' : 'column', index: i + 1, reverse: !!k.reverse, answer: answers || solved ? cells.join('') : '' };
    }
    const solve = pu.maketext_compsolve();
    out.solverLink = PUBLIC + '#' + penpaQuery(solve);
    return out;
  });
  queue = job.catch(() => {});
  results.set(id, job);
  job.catch(() => results.delete(id));
  return job;
}

// Scale an SVG so one cell = `cell` px.  `unpad` removes the half-cell border the library pipeline adds.
export function scaleSvg(svgText, cellPx, cell, { unpad = false, label = '' } = {}) {
  const el = new DOMParser().parseFromString(svgText, 'image/svg+xml').documentElement;
  if (el.nodeName !== 'svg') throw new Error('Not an SVG');
  let w = parseFloat(el.getAttribute('width')), h = parseFloat(el.getAttribute('height'));
  let vb = (el.getAttribute('viewBox') || `0 0 ${w} ${h}`).split(/[\s,]+/).map(Number);
  if (unpad) {
    const p = cellPx / 2;
    vb = [vb[0] + p, vb[1] + p, vb[2] - 2 * p, vb[3] - 2 * p];
  }
  el.setAttribute('viewBox', vb.join(' '));
  const k = cell / cellPx;
  el.setAttribute('width', (vb[2] * k).toFixed(1));
  el.setAttribute('height', (vb[3] * k).toFixed(1));
  el.setAttribute('role', 'img');
  if (label) el.setAttribute('aria-label', label);
  return new XMLSerializer().serializeToString(el);
}
