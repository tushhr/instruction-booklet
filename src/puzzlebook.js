// Puzzle booklet: the contest puzzles themselves, for printing.  Data -> model -> sheets.
// Names, rules and answer key formats come from the library (or are typed); every grid is drawn from the
// setter's own Penpa link, never from the library's example.  No solutions are ever drawn.

import { withDefaults } from './defaults.js';
import { loadEntry, DIGIT_KEY } from './library.js';
import { fill, parseSize } from './rules.js';
import { render as penpaRender, scaleSvg } from './penpa.js';
import { brand, isX } from './derive.js';
import { esc, seriesMark, headColor } from './render.js';

const PX = 96 / 25.4;                                  // CSS px per mm
export const PAPERS = { a4: [210, 297], letter: [215.9, 279.4], a3: [297, 420] };
export const MARGIN = 14;                              // mm, left and right
const MARGIN_Y = 8;                                    // mm, above the page number and below the foot

// Paper in mm: a known name, or the setter's own width and height.
export function paperSize(pb) {
  const own = [+pb.w, +pb.h];
  const [w, h] = pb.paper === 'custom' ? (own.every((x) => x >= 80 && x <= 1500) ? own : PAPERS.a4) : PAPERS[pb.paper] || PAPERS.a4;
  return { w, h };
}

// Puzzles in number order; neighbours of the same type share one heading ("1-3. Skyscrapers").
export function groupPuzzles(puzzles) {
  const out = [];
  for (const p of [...puzzles].sort((a, b) => (+a.no || 0) - (+b.no || 0))) {
    const last = out[out.length - 1];
    if (last && String(last.type) === String(p.type)) last.puzzles.push(p);
    else out.push({ type: p.type, puzzles: [p] });
  }
  return out;
}

// [1, 2, 3, 5] -> "1-3, 5"
export function numberRange(nos) {
  const runs = [];
  for (const n of nos) {
    const r = runs[runs.length - 1];
    if (r && +n === +r[1] + 1) r[1] = n; else runs.push([n, n]);
  }
  return runs.map(([a, b]) => (a === b ? `${a ?? '?'}` : `${a}-${b}`)).join(', ');
}

// Many puzzles worth the same: "4 points each" instead of a long sum.
const pointsText = (ps) => ps.length > 3 && ps.every((x) => String(x) === String(ps[0])) ? `${pointsText([ps[0]])} each` : `${ps.join(' + ')} ${ps.length === 1 && ps[0] === 1 ? 'point' : 'points'}`;

export async function buildPuzzleBook(raw, { onProgress } = {}) {
  const d = withDefaults(raw), c = d.contest, pb = d.pb, warn = [];
  if (!c.title) warn.push('Contest: no title.');
  for (const [lib, ref] of Object.entries(d.lib)) if (ref === 'main' && d.types.some((t) => t.lib?.startsWith(lib + ':'))) warn.push(`Library "${lib}" is not pinned to a commit; this booklet may change when the library changes.`);
  if (pb.paper === 'custom' && ![+pb.w, +pb.h].every((x) => x >= 80 && x <= 1500)) warn.push('Page: the custom paper size needs a width and height between 80 and 1500 mm. A4 is used until then.');
  const goodCell = (x) => +x >= 2 && +x <= 60;
  if (!goodCell(pb.cell)) warn.push('Page: the cell size must be between 2 and 60 mm. 8 mm is used until then.');
  const cellMm = goodCell(pb.cell) ? +pb.cell : 8;

  const types = {};
  await Promise.all(d.types.map(async (t, i) => {
    const id = String(t.id ?? i + 1);
    let lib = null;
    if (t.lib) try { lib = await loadEntry(t.lib, d.lib); } catch (e) { warn.push(`Type ${id}: ${e.message}`); }
    const T = types[id] = { name: t.name || lib?.name || `Type ${id}`, note: t.note || '', tpl: t.rule?.text ?? lib?.rule ?? '', keyFormat: t.keyFormat || (lib ? lib.keyFormat : DIGIT_KEY) };
    if (!T.tpl && !('lib' in t && !t.lib)) warn.push(`Type ${id}: no rule text.`);
    if ('lib' in t && !t.lib) warn.push(`Type ${id}: no library puzzle chosen.`);
  }));

  const seen = new Set();
  let done = 0;
  const puzzles = [];
  for (const p of d.puzzles) {                          // Penpa draws one at a time
    const label = `Puzzle ${p.no ?? '?'}`;
    if (seen.has(String(p.no))) warn.push(`Puzzle number ${p.no} is used twice.`);
    seen.add(String(p.no));
    if (!types[String(p.type)]) warn.push(`${label}: type ${p.type ?? '?'} does not exist.`);
    if (isX(p.pts)) warn.push(`${label}: points are still x (not assigned yet).`);
    else if (!(+p.pts > 0)) warn.push(`${label}: no points.`);
    if (p.cell && !goodCell(p.cell)) warn.push(`${label}: its cell size must be between 2 and 60 mm.`);
    const cell = (goodCell(p.cell) ? +p.cell : cellMm) * PX;
    const q = { ...p, pts: isX(p.pts) ? 'x' : +p.pts || 0, cell };
    if (!p.penpa) { q.error = 'Penpa link missing'; warn.push(`${label}: no Penpa link.`); }
    else {
      try {
        const r = await penpaRender(p.penpa);
        q.svg = scaleSvg(r.puzzleSvg, r.cellPx, { cell }, { label: `Puzzle ${p.no}` });
        const typed = parseSize(p.size);
        if (!typed) q.size = r.size;
        else if (typed.text !== r.size) warn.push(`${label}: its size is ${typed.text}, but the Penpa grid looks like ${r.size}. The rule uses the size you typed.`);
        if (r.answers) warn.push(`${label}: its Penpa link also holds a solution. It is not printed, but anyone with this booklet's link can find it. Share the PDF, not the link.`);
      } catch (e) { q.error = 'Penpa link does not work'; warn.push(`${label}: ${e.message}`); }
    }
    puzzles.push(q);
    onProgress?.(++done, d.puzzles.length);
  }

  const groups = groupPuzzles(puzzles).map((g) => {
    const T = types[String(g.type)] || { name: '?', tpl: '', note: '', keyFormat: '' };
    const f = fill(T.tpl, g.puzzles.map((p) => p.size).filter(Boolean));
    return { ...g, name: T.name, note: T.note, keyFormat: T.keyFormat, rule: f.text, ruleNote: f.note };
  });
  const tbd = puzzles.some((p) => p.pts === 'x');
  return {
    d, warn, groups, ...brand(d), paper: paperSize(pb), count: puzzles.length,
    total: tbd ? 'x' : puzzles.reduce((s, p) => s + p.pts, 0)
  };
}

// ---------- sheets ----------

const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

function heading(m, g, ps) {
  const pb = m.d.pb;
  return el(`<header class="pb-head">
    <div class="pb-title"><h2>${esc(numberRange(ps.map((p) => p.no)))}. ${esc(g.name)}</h2><span>${esc(pointsText(ps.map((p) => p.pts)))}</span></div>
    ${pb.rules && g.rule ? `<p>${esc(g.rule).replace(/\n/g, '<br>')}${g.ruleNote ? ` ${esc(g.ruleNote)}` : ''}</p>` : ''}
    ${pb.rules && g.note ? `<p>${esc(g.note)}</p>` : ''}
    ${pb.keyFormat && g.keyFormat ? `<p><b>Answer key:</b> ${esc(g.keyFormat)}</p>` : ''}
  </header>`);
}

function figure(g, p) {
  const s = parseSize(p.size) || { rows: 9, cols: 9 };
  const cap = g.puzzles.length > 1 ? `<figcaption>${esc(p.no)} (${esc(pointsText([p.pts]))})</figcaption>` : '';
  return el(`<figure class="pb-puz">${cap}${p.svg || `<div class="pb-missing" style="width:${s.cols * p.cell}px;height:${s.rows * p.cell}px">${esc(p.error)}</div>`}</figure>`);
}

function coverBody(m) {
  const c = m.d.contest, rows = m.groups.flatMap((g) => g.puzzles.map((p) => ({ ...p, name: g.name })));
  const per = rows.length > 24 ? Math.ceil(rows.length / 2) : rows.length || 1;
  const noun = m.sudoku ? ['sudoku', 'sudokus'] : ['puzzle', 'puzzles'];
  const table = (rs, last) => `<table class="pb-table"><thead><tr><th>No.</th><th>${m.sudoku ? 'Sudoku' : 'Puzzle'}</th><th class="num">Points</th></tr></thead>
    <tbody>${rs.map((p) => `<tr><td>${esc(p.no)}</td><td>${esc(p.name)}</td><td class="num">${esc(p.pts)}</td></tr>`).join('')}</tbody>
    ${last ? `<tfoot><tr><td></td><td>Total</td><td class="num">/${esc(m.total)}</td></tr></tfoot>` : ''}</table>`;
  const tables = [];
  for (let i = 0; i < rows.length; i += per) tables.push(table(rows.slice(i, i + per), i + per >= rows.length));
  return `<div class="pb-cover">
    ${m.seriesName ? `<p class="pb-series">${esc(m.seriesName)}${c.ep ? ` · Episode ${esc(c.ep)}` : ''}</p>` : ''}
    <h1>${esc(c.title || 'Untitled booklet')}</h1>
    <p class="pb-facts">${m.count} ${noun[m.count === 1 ? 0 : 1]}. ${esc(c.duration)} minutes. ${esc(m.total)} points.</p>
    <div class="pb-name"><span>Name</span><span></span></div>
    ${m.seriesLogo ? `<img class="pb-logo" src="${esc(m.seriesLogo)}" alt="">` : ''}
    <div class="pb-tables">${tables.join('')}</div>
  </div>`;
}

// Fill sheets with as many puzzles as fit.  Grids keep their size; one that is bigger than a whole page is
// the only thing ever shrunk, and that is reported.  Returns the warnings found on the way.
export function layoutSheets(root, m) {
  const warn = [], W = m.paper.w, H = m.paper.h;
  const head = headColor(m.d);
  root.innerHTML = `<style>.booklet { --sheet-w: ${W}mm; --sheet-h: ${H}mm; --sheet-m: ${MARGIN_Y}mm ${MARGIN}mm; ${head ? `--head: ${head};` : ''} }</style>`;
  const mark = seriesMark(m, 'rh-series');
  let sheet, body, n = 0;
  const newSheet = (cls = '') => {
    n++;
    sheet = el(`<section class="sheet ${cls}"><div class="pb-no">Page ${n}</div><div class="pb-body"></div>
      <footer class="pb-foot"><span class="pb-mark">${mark}</span><span>${esc(m.d.contest.title)}</span></footer></section>`);
    root.append(sheet);
    body = sheet.querySelector('.pb-body');
  };
  const over = () => body.scrollHeight > body.clientHeight + 1;

  if (m.d.pb.cover) { newSheet('cover-sheet'); body.innerHTML = coverBody(m); body = null; }

  const wide = (W - 2 * MARGIN) * PX;
  for (const g of m.groups) {
    let left = [...g.puzzles];
    while (left.length) {
      if (!body) newSheet();
      const fresh = !body.children.length;
      const sec = el('<div class="pb-group"></div>'), placed = [];
      let hd = heading(m, g, left);
      sec.append(hd);
      body.append(sec);
      while (left.length) {
        // one row: as many as fit side by side
        const row = el('<div class="pb-row"></div>'), inRow = [];
        sec.append(row);
        for (const p of left) {
          const f = figure(g, p);
          row.append(f);
          const pic = f.lastElementChild, used = [...row.children].reduce((s, x) => s + x.lastElementChild.getBoundingClientRect().width, 0) + (row.children.length - 1) * 8 * PX;
          if (used > wide + 1 && inRow.length) { f.remove(); break; }
          if (used > wide + 1) shrink(pic, wide / used, p);
          inRow.push(p);
          if (used > wide + 1) break;
        }
        // nearly fits: closer rows are better than a half-empty page
        const eased = over() && !body.classList.contains('tight');
        if (eased) body.classList.add('tight');
        if (over()) {
          if (eased) body.classList.remove('tight');
          if (placed.length || !fresh) { row.remove(); break; }          // goes on the next sheet
          // alone on an empty sheet and still too tall
          if (inRow.length > 1) { while (row.children.length > 1) { row.lastElementChild.remove(); inRow.pop(); } }
          if (over()) {
            const pic = row.firstElementChild.lastElementChild, h = pic.getBoundingClientRect().height;
            shrink(pic, Math.max(0.1, (h - (body.scrollHeight - body.clientHeight) - 2) / h), inRow[0]);
          }
        }
        placed.push(...inRow);
        left = left.slice(inRow.length);
      }
      if (placed.length) { const h2 = heading(m, g, placed); hd.replaceWith(h2); hd = h2; }
      else sec.remove();
      if (left.length) body = null;
    }
  }
  if (!m.groups.length && !m.d.pb.cover) newSheet();
  return warn;

  function shrink(pic, k, p) {
    const r = pic.getBoundingClientRect();
    if (pic.tagName.toLowerCase() === 'svg') { pic.setAttribute('width', r.width * k); pic.setAttribute('height', r.height * k); }
    else { pic.style.width = `${r.width * k}px`; pic.style.height = `${r.height * k}px`; }
    warn.push(`Puzzle ${p.no}: too big for one page, so it was made ${Math.round((1 - k) * 100)}% smaller. Use bigger paper or a smaller cell size.`);
  }
}
