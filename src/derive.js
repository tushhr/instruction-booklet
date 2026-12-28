// Raw IB data -> everything the page shows.  Totals, links, dates, rule text, key text and images are
// computed here, never typed by hand.

import { withDefaults, SERIES, ORGANIZER } from './defaults.js';
import { loadEntry, DIGIT_KEY } from './library.js';
import { fill, parseSize } from './rules.js';
import { render as penpaRender, scaleSvg, textFills } from './penpa.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function parseDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  return m ? { y: +m[1], m: +m[2] - 1, d: +m[3] } : null;
}

export function dateRange(start, end) {
  const a = parseDate(start), b = parseDate(end);
  if (!a && !b) return '';
  if (!b || (a && a.y === b.y && a.m === b.m && a.d === b.d)) { const x = a || b; return `${x.d} ${MONTHS[x.m]} ${x.y}`; }
  if (!a) return `${b.d} ${MONTHS[b.m]} ${b.y}`;
  if (a.y !== b.y) return `${a.d} ${MONTHS[a.m]} ${a.y} – ${b.d} ${MONTHS[b.m]} ${b.y}`;
  if (a.m !== b.m) return `${a.d} ${MONTHS[a.m]} – ${b.d} ${MONTHS[b.m]} ${b.y}`;
  return `${a.d} – ${b.d} ${MONTHS[a.m]} ${b.y}`;
}

const escA = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// An image the setter gave (uploaded into the link, or a link to an image).
const imgTag = (src, label) => `<img class="upimg" src="${escA(src)}" alt="${escA(label)}">`;
const bytesOf = (s) => (String(s || '').startsWith('data:') ? s.length : 0);

export const isX = (v) => /^\s*x\s*$/i.test(String(v ?? ''));
const list = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);

// Only says something when the contest puzzles are another size than the example.
export function exampleCaption(exampleSize, sizes) {
  const ex = parseSize(exampleSize)?.text;
  const uniq = [...new Set(sizes.map((s) => parseSize(s)?.text).filter(Boolean))];
  if (!ex || !uniq.length || (uniq.length === 1 && uniq[0] === ex)) return '';
  return `Example (${ex}). Contest ${sizes.length > 1 ? 'puzzles' : 'puzzle'}: ${uniq.join(', ')}`;
}

function threadLink(t) {
  if (t == null || t === '') return '';
  return /^\d+$/.test(String(t)) ? `https://logicmastersindia.com/t/?tid=${t}` : String(t);
}

// keys from the data: { A: { row: 5 } } -> penpa form; from library: already normalized
function keyInput(keys = {}) {
  const out = {};
  for (const [l, k] of Object.entries(keys)) out[l] = { row: k.row, col: k.col ?? k.column, reverse: !!k.reverse };
  return out;
}

export function keyString(keys, sep) {
  return Object.keys(keys).sort().map((l) => keys[l].answer).filter(Boolean).join(sep);
}

// Where a key is read from: "Row 3, left to right".  Empty when the key is not one line of the grid.
export function keyFrom(k) {
  if (!k?.index) return '';
  return k.line === 'row' ? `Row ${k.index}, ${k.reverse ? 'right to left' : 'left to right'}`
    : `Column ${k.index}, ${k.reverse ? 'bottom to top' : 'top to bottom'}`;
}

// The example's answer, one box per key: [{ label: 'A', answer, from }].  A typed answer is split at the
// separator and lettered A, B, …
export function answerBoxes(keys, keyText, sep) {
  const read = Object.keys(keys).sort().filter((l) => keys[l].answer);
  if (read.length) return read.map((l) => ({ label: l, answer: keys[l].answer, from: keyFrom(keys[l]) }));
  const parts = (sep ? String(keyText || '').split(sep) : [String(keyText || '')]).map((x) => x.trim()).filter(Boolean);
  return parts.map((answer, i) => ({ label: String.fromCharCode(65 + i), answer, from: '' }));
}

// Names and logos of the series and the organiser.
export function brand(d) {
  const c = d.contest, series = SERIES[c.series] || { name: c.series || '', logo: null };
  return {
    sudoku: !c.seriesName && series.library === 'sudoku',
    seriesName: c.seriesName || series.name,
    seriesLogo: c.logo || (c.seriesName ? null : series.logo),
    seriesWords: c.seriesName ? null : series.words || null,
    seriesMarkOnly: !c.logo && !c.seriesName && !!series.mark,   // logo is a symbol: print the name beside it
    organizer: c.showOrganizer === false ? null : ORGANIZER
  };
}

export async function build(raw, { onProgress } = {}) {
  const d = withDefaults(raw);
  const warn = [];
  const c = d.contest;
  const size = { fit: +d.layout.fit || 204 };          // every example drawing has the same size

  // --- puzzles and their numbers
  const puzzles = [...d.puzzles].sort((a, b) => (+a.no || 0) - (+b.no || 0));
  const seen = new Set();
  for (const p of puzzles) {
    if (p.no == null) warn.push('A puzzle has no number.');
    else if (seen.has(String(p.no))) warn.push(`Puzzle number ${p.no} is used twice.`);
    seen.add(String(p.no));
    if (isX(p.pts)) warn.push(`Puzzle ${p.no}: points are still x (not assigned yet).`);
    else if (!(+p.pts > 0)) warn.push(`Puzzle ${p.no}: no points.`);
    if (!parseSize(p.size)) warn.push(`Puzzle ${p.no}: no size (e.g. "9x9").`);
    if (!d.types.some((t, i) => String(t.id ?? i + 1) === String(p.type))) warn.push(`Puzzle ${p.no}: type ${p.type} does not exist.`);
  }
  // "x" = points not assigned yet: shown as x, and then the total is x too.
  const pointsTBD = puzzles.some((p) => isX(p.pts));
  const total = pointsTBD ? 'x' : puzzles.reduce((s, p) => s + (+p.pts || 0), 0);

  // --- types: rule, example, solution, keys
  // library entries and solution SVGs load in parallel; only Penpa drawing is one at a time
  const get = (ref) => (ref ? loadEntry(ref, d.lib).then((v) => ({ v }), (e) => ({ e })) : Promise.resolve({}));
  const pre = d.types.map((t) => {
    const lib = get(t.lib || t.rule?.lib);
    const text = (key) => (t.penpa ? Promise.resolve(null)
      : lib.then(({ v }) => (v ? fetch(v[key]).then((x) => (x.ok ? x.text() : null)).catch(() => null) : null)));
    // library images: drawn by the library's own pipeline (Penpa's export misses some line kinds, e.g. free lines)
    return { lib, base: get(t.rule?.base), svg: text('solutionSvg'), puzzleSvg: text('puzzleSvg') };
  });

  let done = 0;
  const types = [];
  for (const [i, t] of d.types.entries()) {
    const id = String(t.id ?? i + 1);
    const tp = { id, puzzles: puzzles.filter((p) => String(p.type) === id), warn: [] };
    const label = () => `Type ${id}${tp.name && tp.name !== `Type ${id}` ? ` (${tp.name})` : ''}`;
    const L = await pre[i].lib, B = await pre[i].base;
    if (L.e) warn.push(`Type ${id}: ${L.e.message}`);
    if (B.e) warn.push(`Type ${id}: ${B.e.message}`);
    const lib = L.v || null, base = B.v || null;
    tp.name = t.name || lib?.name || `Type ${id}`;
    tp.title = tp.name;
    tp.note = t.note || '';
    tp.keyFormat = t.keyFormat || lib?.keyFormat || DIGIT_KEY;
    const ruleTpl = t.rule?.text ?? (base ? `Apply ${base.name} rules. ${t.rule.add || ''}` : lib?.rule || '');
    if (!ruleTpl) warn.push(`${label()}: no rule text.`);
    if (!tp.puzzles.length) warn.push(`${label()}: no contest puzzle uses it.`);
    tp.sizes = tp.puzzles.map((p) => p.size).filter(Boolean);
    tp.points = tp.puzzles.map((p) => (isX(p.pts) ? 'x' : +p.pts || 0));

    // images
    const link = t.penpa || (t.lib ? lib?.penpa : '');
    tp.keys = {};
    if (link) {
      try {
        const r = await penpaRender(link, t.penpa ? keyInput(t.keys) : {});
        // penpa's drawing area can include clue rows (Sudokurve, Overlapping); the library knows the real size
        tp.exampleSize = t.exampleSize || (t.penpa ? r.size : lib?.size) || r.size;
        tp.example = scaleSvg(r.puzzleSvg, r.cellPx, size, { label: `${tp.name} example` });
        tp.solverLink = t.solveLink || (t.penpa ? r.solverLink : (lib.solverLink || r.solverLink));
        if (tp.solverLink.length > 120) warn.push(`${label()}: the online solve link is too long to print, so only the words “Penpa link” are shown. Paste a short link (tinyurl or LMI) in "Short solve link".`);
        if (t.penpa) {
          if (r.solutionSvg) tp.solution = scaleSvg(r.solutionSvg, r.cellPx, size, { black: textFills(r.puzzleSvg), label: `${tp.name} example solution` });
          else if (!t.solutionImg && !t.solutionPenpa) warn.push(`${label()}: the Penpa link has no answer layer, so there is no solution image or key. Use the edit link with the answer entered in Solution mode.`);
          tp.keys = r.keys;
          if (t.keys && Object.keys(t.keys).length && !Object.keys(r.keys).length) warn.push(`${label()}: the A/B key lines are outside the grid.`);
          for (const [l, k] of Object.entries(t.keys || {})) if (k.answer && r.keys[l]?.answer && k.answer !== r.keys[l].answer)
            warn.push(`${label()}: key ${l} is typed as ${k.answer} but the solution says ${r.keys[l].answer}.`);
        } else {
          tp.keys = lib.keys;
          const psvg = await pre[i].puzzleSvg;
          if (psvg) tp.example = scaleSvg(psvg, r.cellPx, size, { unpad: true, label: `${tp.name} example` });
          const svg = await pre[i].svg;
          if (svg) tp.solution = scaleSvg(svg, r.cellPx, size, { black: textFills(psvg || r.puzzleSvg), unpad: true, label: `${tp.name} example solution` });
        }
      } catch (e) {
        warn.push(`${label()}: ${e.message}`);
      }
    } else if (!t.exampleImg && !t.solutionPenpa) {
      warn.push(`${label()}: no example. Give a library puzzle, a Penpa edit link, or an example image.`);
    }
    // Custom types: a separate Penpa link of the solved example draws the solution and gives the key.
    if (!t.lib && t.solutionPenpa) {
      try {
        const r = await penpaRender(t.solutionPenpa, keyInput(t.keys), { solved: true });
        tp.solution = scaleSvg(r.solutionSvg || r.puzzleSvg, r.cellPx, size, { black: textFills(r.solutionSvg ? r.puzzleSvg : ''), label: `${tp.name} example solution` });
        if (!Object.values(tp.keys).some((k) => k.answer)) tp.keys = r.keys;
        if (!tp.exampleSize) tp.exampleSize = r.size;
        if (Object.values(r.keys).some((k) => /[?X]/.test(k.answer))) warn.push(`${label()}: some key cells in the solution Penpa link are empty or shaded; check the answer key.`);
      } catch (e) {
        warn.push(`${label()}: solution Penpa link: ${e.message}`);
      }
    }
    // Custom types may bring their own pictures, solution link and typed answer key.
    if (!t.lib) {
      if (t.exampleImg && !t.penpa) tp.example = imgTag(t.exampleImg, `${tp.name} example`);
      if (t.solutionImg) tp.solution = imgTag(t.solutionImg, `${tp.name} example solution`);
      if (t.solutionLink) tp.solutionLink = t.solutionLink;
      if (!tp.exampleSize && t.exampleSize) tp.exampleSize = t.exampleSize;
    }
    if (!tp.exampleSize && lib) tp.exampleSize = lib.size;
    const filled = fill(ruleTpl, tp.sizes.length ? tp.sizes : [tp.exampleSize].filter(Boolean));
    tp.rule = filled.text;
    tp.ruleNote = filled.note;
    tp.caption = exampleCaption(tp.exampleSize, tp.sizes);
    tp.keyText = keyString(tp.keys, d.keys.separator) || (t.lib ? '' : String(t.answer || '').trim());
    tp.answers = answerBoxes(tp.keys, tp.keyText, d.keys.separator);
    if (!t.lib && t.answer && Object.keys(tp.keys).some((l) => tp.keys[l].answer) && String(t.answer).trim() !== tp.keyText)
      warn.push(`${label()}: the typed answer key is ${t.answer} but the Penpa solution gives ${tp.keyText}. The Penpa one is used.`);
    const uniqSizes = [...new Set(tp.sizes.map((x) => parseSize(x)?.text).filter(Boolean))];
    if ((t.sizeInTitle ?? d.layout.sizeInTitle) && uniqSizes.length) tp.title = `${tp.name} (${uniqSizes.join(', ')})`;
    types.push(tp);
    onProgress?.(++done, d.types.length);
  }
  types.sort((a, b) => (Math.min(...a.puzzles.map((p) => +p.no), 1e9)) - (Math.min(...b.puzzles.map((p) => +p.no), 1e9)));

  const upBytes = bytesOf(c.logo) + d.types.reduce((s, t) => s + bytesOf(t.exampleImg) + bytesOf(t.solutionImg), 0);
  if (upBytes > 40000) warn.push(`Uploaded images add about ${Math.round(upBytes / 1000)} KB to the booklet link. It still works, but some chat apps cut long links; an image link (https://…) keeps it short.`);
  if (!c.title) warn.push('Contest: no title.');
  const subTpl = d.links.submission || '';                     // old booklets: a link with {code} + contest.code
  if (!subTpl || (subTpl.includes('{code}') && !c.code)) warn.push('Contest: no contest link (where solvers submit).');
  if (!c.start || !c.end) warn.push('Contest: start or end date missing (use YYYY-MM-DD).');
  else if (c.end < c.start) warn.push('Contest: the end date is before the start date.');
  for (const [lib, ref] of Object.entries(d.lib)) if (ref === 'main') warn.push(`Library "${lib}" is not pinned to a commit; this IB may change when the library changes.`);

  const typeById = Object.fromEntries(types.map((t) => [t.id, t]));
  const rows = puzzles.map((p) => ({ ...p, name: typeById[String(p.type)]?.name || '?' }));

  const penalty = d.scoring.penalty.map(Number);
  return {
    d, warn, fit: size.fit,
    ...brand(d),
    dates: dateRange(c.start, c.end),
    links: {
      submission: subTpl.includes('{code}') ? (c.code ? subTpl.replace('{code}', c.code) : '') : subTpl,
      thread: threadLink(d.links.thread),
      faq: d.links.faq, register: d.links.register, onlineFaq: d.links.onlineFaq
    },
    total, pointsTBD, count: puzzles.length, rows: rows.map((r) => (isX(r.pts) ? { ...r, pts: 'x' } : r)), types,
    penaltyRows: [{ after: 0, pct: 100 }, ...penalty.map((p, i) => ({ after: i + 1, pct: p }))]
  };
}
