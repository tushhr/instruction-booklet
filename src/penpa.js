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

// The part of a Penpa link that matters is the puzzle itself, after "p=".  The site in front does not: a link
// from any Penpa (public, Logic Masters India, …) works.
export function penpaQuery(link) {
  const s = String(link || '').trim();
  if (!/(^|[?#&])p=/.test(s)) throw new Error('This link has no puzzle in it (nothing after “&p=”). Short links cannot be read; paste the full Penpa link.');
  const start = s.search(/[?#]/);
  const kv = s.slice(start + 1).split(/[&?#]/).filter(Boolean).map((x) => { const i = x.indexOf('='); return i < 0 ? [x, ''] : [x.slice(0, i), x.slice(i + 1)]; });
  const get = (k) => kv.find(([n]) => n === k)?.[1];
  let p = get('p');
  // Text pasted along with the link, e.g. ") - Answer key: …": the puzzle ends where it starts, and what follows is not the link's.
  const own = /^(?:[A-Za-z0-9+/\s]|%2[0BF])*(?:=|%3D)*/i.exec(p)[0];
  if (own.length < p.length) { p = own; kv.length = kv.findIndex(([n]) => n === 'p') + 1; }
  if (/%[0-9a-f]{2}/i.test(p)) try { p = decodeURIComponent(p); } catch { /* checked below */ }
  p = p.replace(/\s/g, '+');
  if (!/^[A-Za-z0-9+/]{16,}=*$/.test(p)) throw new Error('The part after “&p=” in this Penpa link is not valid. Is the link complete?');
  return [`m=${get('m') || 'edit'}`, `p=${p}`, ...kv.filter(([k]) => k !== 'm' && k !== 'p').map(([k, v]) => (v ? `${k}=${v}` : k))].join('&');
}

const TIMER = /^(undefined|\d+(:\d+){3,4})$/;

// Logic Masters India's Penpa packs two things that public Penpa stops on.  Returns the text without them.
export function publicText(text, solvedup = false) {
  const lines = text.split('\n');
  // Its own settings follow the 21 shared ones.  Public Penpa expects a packed background image there, never a plain true/false.
  const head = lines[0].split(',');
  if (/^(true|false)$/.test(head[21] || '')) lines[0] = head.slice(0, 21).join(',');
  // A copy saved while solving has the time before the answer-check settings, and a "comp" mark after them.  Penpa
  // reads that only with "l=solvedup"; an edit link has the settings first, then a placeholder.
  if (!solvedup && TIMER.test(lines[7] || '') && (lines[8] || '').startsWith('{')) lines.splice(7, 2, lines[8], '"x"');
  return lines.join('\n');
}

async function pack(text) {
  const bytes = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

// Unpack the puzzle, to be sure it is one: Penpa keeps it as deflated text that starts with the grid type.
export async function checkPenpa(link) {
  let q = penpaQuery(link);
  let text = '';
  try {
    const bytes = Uint8Array.from(atob(/(?:^|&)p=([^&]*)/.exec(q)[1]), (c) => c.charCodeAt(0));
    text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  } catch { /* not a puzzle */ }
  if (!/^\w+,/.test(text)) throw new Error('The part after “&p=” in this Penpa link is not a valid puzzle. Is the link complete?');
  const clean = publicText(text, /(?:^|&)l=solvedup(?:&|$)/.test(q));
  if (clean !== text) { const p = await pack(clean); q = q.replace(/(^|&)p=[^&]*/, (_, sep) => `${sep}p=${p}`); }
  // Edit and solve links pack different things, and Penpa hangs when "m=" says the wrong one: read it from the
  // puzzle.  A solve link's third line is parts joined by "~"; an edit link's is one object.
  const modeLine = text.split('\n')[2] || '';
  const m = /^\[.*?\]~/.test(modeLine) ? 'solve' : modeLine.startsWith('{') ? 'edit' : null;
  return m ? q.replace(/^m=[^&]*/, `m=${m}`) : q;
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
    const q = await checkPenpa(link);
    const w = await frame();
    const prev = w.pu;
    // Penpa reports a broken link as an uncaught error inside its frame: catch it and fail fast.
    let broken = null, failed = null;
    const onErr = (e) => { broken = e.reason || e.error || e.message || 'error'; };
    w.addEventListener('error', onErr);
    w.addEventListener('unhandledrejection', onErr);
    try {
      // load() is async: most failures come back through its promise.
      try { Promise.resolve(w.load(q)).catch((e) => { failed = e || 'error'; }); } catch (e) { broken = e; }
      await waitFor(() => {
        if (broken) throw Object.assign(new Error('Penpa could not read this link (is it complete?)'), { abort: true });
        // load() always makes a new pu; the old one staying means penpa failed on this link
        if (w.pu && w.pu !== prev && w.pu.nx > 0 && w.pu.point && w.pu.point.length) return true;
        if (failed) throw Object.assign(new Error(`Penpa could not read this link: ${failed.message || failed}`), { abort: true });
        return false;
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

// Text colour -> black when it is a real colour (Penpa's blue answers), unless `keep` has it.
function blackText(el, keep) {
  for (const t of el.querySelectorAll('text')) {
    const f = t.getAttribute('fill') || '';
    if (keep.has(f)) continue;
    const hex = /^#([0-9a-f]{6})$/i.exec(f);
    const rgb = hex ? [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)) : (/^rgb\(/.test(f) ? f.match(/\d+/g).slice(0, 3).map(Number) : null);
    if (rgb && Math.max(...rgb) - Math.min(...rgb) > 60) t.setAttribute('fill', '#000000');
  }
}

// The text colours a drawing uses: a clue that is coloured in the puzzle stays so in the solution.
export const textFills = (svgText) => new Set([...String(svgText || '').matchAll(/<text\b[^>]*?\sfill="([^"]+)"/g)].map((m) => m[1]));

// Scale an SVG: with `fit`, so its longer side is `fit` px; otherwise so one cell = `cell` px.
export const scaleFactor = (w, h, cellPx, { fit = 0, cell = 36 }) => (fit ? fit / Math.max(w, h) : cell / cellPx);

// The library pipeline adds a border by growing the viewBox outwards, so it starts below zero by the border's width.
// An SVG exported straight from Penpa starts at 0 and has no border to remove.
export function unpadBox([x, y, w, h]) {
  const px = Math.max(0, -x), py = Math.max(0, -y);
  return [x + px, y + py, w - 2 * px, h - 2 * py];
}

// `unpad` removes the border the library pipeline adds, if there is one.  `black`: a Set of text colours to keep;
// every other coloured text turns black.
export function scaleSvg(svgText, cellPx, size, { unpad = false, label = '', black = null } = {}) {
  const el = new DOMParser().parseFromString(svgText, 'image/svg+xml').documentElement;
  if (el.nodeName !== 'svg') throw new Error('Not an SVG');
  let w = parseFloat(el.getAttribute('width')), h = parseFloat(el.getAttribute('height'));
  let vb = (el.getAttribute('viewBox') || `0 0 ${w} ${h}`).split(/[\s,]+/).map(Number);
  if (unpad) vb = unpadBox(vb);
  el.setAttribute('viewBox', vb.join(' '));
  const k = scaleFactor(vb[2], vb[3], cellPx, size);
  el.setAttribute('width', (vb[2] * k).toFixed(1));
  el.setAttribute('height', (vb[3] * k).toFixed(1));
  el.setAttribute('role', 'img');
  if (label) el.setAttribute('aria-label', label);
  if (black) blackText(el, black);
  return new XMLSerializer().serializeToString(el);
}
