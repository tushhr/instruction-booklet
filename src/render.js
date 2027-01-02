// Model -> HTML.  The same markup serves View mode (screen) and Download mode (print); CSS picks.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ext = (href, text) => (href ? `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(text ?? href.replace(/^https?:\/\//, ''))}</a>` : '<span class="missing">not set</span>');
// A link that shows its own address, so it can be typed from paper too.
const url = (href) => (href ? `<a class="url" href="${esc(href)}" target="_blank" rel="noopener">${esc(href.replace(/^https?:\/\//, ''))}</a>` : '');
const list = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);

// [1, 2, 3, 5] -> "1-3, 5"
export function numberRange(nos) {
  const runs = [];
  for (const n of nos) {
    const r = runs[runs.length - 1];
    if (r && +n === +r[1] + 1) r[1] = n; else runs.push([n, n]);
  }
  return runs.map(([a, b]) => (a === b ? `${a ?? '?'}` : `${a}-${b}`)).join(', ');
}

// Tiny markdown for free blocks: ## heading, - bullets, **bold**, *italic*, [text](url), blank line = paragraph.
function md(text) {
  const inline = (s) => esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/\[(.+?)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  return String(text || '').split(/\n{2,}/).map((para) => {
    const lines = para.split('\n');
    if (/^#{1,3} /.test(lines[0])) return `<h3>${inline(lines[0].replace(/^#+ /, ''))}</h3>` + (lines.length > 1 ? md(lines.slice(1).join('\n')) : '');
    if (lines.every((l) => /^- /.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`;
    return `<p>${inline(lines.join(' '))}</p>`;
  }).join('');
}

// Series mark: a logo image if there is one (with the name beside a symbol-only logo), else the two-tone
// wordmark, else the name.
export function seriesMark(m, cls) {
  if (!m.seriesName && !m.seriesLogo) return '';                      // no series: nothing
  if (m.seriesLogo && m.seriesMarkOnly) return `<img class="mark" src="${esc(m.seriesLogo)}" alt="" aria-hidden="true"><span class="${cls} named">${esc(m.seriesName)}</span>`;
  if (m.seriesLogo) return `<img src="${esc(m.seriesLogo)}" alt="${esc(m.seriesName)}">`;
  if (m.seriesWords) return `<span class="${cls} words"><span>${esc(m.seriesWords[0])}</span> <span>${esc(m.seriesWords.slice(1).join(' '))}</span></span>`;
  return `<span class="${cls}">${esc(m.seriesName)}</span>`;
}

// The round's own name: "Puzzle Ramayan 2027 - Classics" -> "Classics".  The logo, year and round number already
// stand beside it in the running head, so they are dropped from the front of the title.
export function roundName(title, { seriesName, year, ep }) {
  const known = [seriesName, year, ep && `Round ${ep}`].filter(Boolean).map((x) => String(x).toLowerCase());
  let rest = String(title || '').trim();
  for (let hit = true; hit;) {
    hit = false;
    for (const k of known) {
      if (!rest.toLowerCase().startsWith(k) || /^[\p{L}\p{N}]/u.test(rest.slice(k.length))) continue;
      rest = rest.slice(k.length).replace(/^[\s,:–—-]+/, '');
      hit = true;
    }
  }
  return rest;
}

// "2027 Round 1" and "Classics".  The year is the contest's; any part that is not filled in is left out.
function roundParts(m) {
  const c = m.d.contest, year = /^\d{4}/.exec(c.start || c.end || '')?.[0];
  return { round: [year, c.ep && `Round ${c.ep}`].filter(Boolean).join(' '), name: roundName(c.title, { seriesName: m.seriesName, year, ep: c.ep }) };
}

// On every page but the cover: the series logo, then "2027 Round 1 - Classics".
function runningHead(m) {
  const { round, name } = roundParts(m);
  return `<header class="runhead">
    <div class="rh-left">${seriesMark(m, 'rh-series')}</div>
    <span class="rh-title">${esc([round, name].filter(Boolean).join(' - '))}</span>
  </header>`;
}

function cover(m) {
  const c = m.d.contest, L = m.links, O = m.organizer;
  const links = [['Submission page', L.submission], ['Discussion thread', L.thread], ['FAQ', L.faq], ['Registration', L.register]].filter(([, h]) => h);
  // Sudoku Mahabharat and Puzzle Ramayan: the year joins the round on the line, and the title is the round's own name
  // (the logo already says the series).  A title with nothing else in it stays whole.
  const own = ['SM', 'PR'].includes(c.series) && !c.seriesName, parts = roundParts(m);
  const line = own ? parts.round : c.ep && `Round ${c.ep}`, title = (own && parts.name) || c.title;
  // Hidden for now, may come back: the words beside the organiser's logo.  To restore, put this after the <img> in
  // .org below (and make the image decorative again: alt="" aria-hidden="true").
  // <div><span class="eyebrow">Presented by</span><span class="org-name">${esc(O.name)}</span></div>
  return `<section class="page cover" id="cover">
    <div class="org"><span>${O?.logo ? `<img src="${esc(O.logo)}" alt="${esc(O.name)}">` : ''}</span><span class="doc-kind">Instructions Booklet</span></div>
    <div class="cover-mid">
    ${seriesMark(m, 'series-name') ? `<div class="series">${seriesMark(m, 'series-name')}</div>` : ''}
    ${line ? `<div class="ep-rule"><span>${esc(line)}</span></div>` : ''}
    <h1>${esc(title)}</h1>
    ${c.authors.length ? `<p class="by">by ${esc(list(c.authors))}</p>` : ''}
    ${m.dates ? `<p class="dates">${esc(m.dates)}</p>` : ''}
    ${c.description ? `<p class="desc">${esc(c.description)}</p>` : ''}
    ${c.qualifier ? `<p class="qual">${esc(c.qualifier.text || 'Counts as a qualifier.')}${c.qualifier.link ? `<br>${ext(c.qualifier.link)}` : ''}</p>` : ''}
    </div>
    <div class="links">
      ${links.length ? `<div class="label">Important links</div>
      <dl>${links.map(([t, h]) => `<dt>${t}</dt><dd>${ext(h)}</dd>`).join('')}</dl>` : ''}
    </div>
  </section>`;
}

// Page 2, as in the WSC booklets: the round's facts in boxes, every puzzle with its points, then how wrong
// submissions lower them.
// The list always takes the same space (.plist in ib.css), in the same letter size, so the page looks alike for any
// number of puzzles.  A line closes each run of one type; rows and the space around the lines share the room.
const LIST_H = 540, TBD_H = 28, ROW = 30, MIN_ROW = 21;       // px
const LONG_TABLE = 22;          // more puzzles than this: two tables side by side

// Rows next to each other with the same type.
function runsOf(rows) {
  const out = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && String(last[0].type) === String(r.type)) last.push(r); else out.push([r]);
  }
  return out;
}

// Two columns: break between two types, as near the middle as possible; in the middle of a type if that is too uneven.
function splitRows(rows) {
  const half = Math.ceil(rows.length / 2);
  let n = 0, at = half, best = 3;
  for (const g of runsOf(rows)) { n += g.length; if (Math.abs(n - half) < best && n < rows.length) { best = Math.abs(n - half); at = n; } }
  return Math.max(at, rows.length - at) > LONG_TABLE ? [rows.slice(0, half), rows.slice(half)] : [rows.slice(0, at), rows.slice(at)];
}

// The most room around the lines that still leaves good rows.
function rowSpace(columns, height) {
  const fit = (pad) => Math.min(ROW, ...columns.map((rows) => Math.floor((height - runsOf(rows).length * (2 * pad + 1)) / (rows.length || 1))));
  for (const [min, least] of [[24, 4], [22, 3], [MIN_ROW, 3], [MIN_ROW, 0]]) {
    for (let pad = 8; pad >= least; pad--) if (fit(pad) >= min) return { pad, row: fit(pad) };
  }
  return { pad: 0, row: MIN_ROW };
}

function glance(m) {
  const b = +m.d.scoring.bonus.perMin || 0, noun = m.sudoku ? 'Sudoku' : 'Puzzle';
  const columns = m.count > LONG_TABLE ? splitRows(m.rows) : [m.rows];
  const height = LIST_H - (m.pointsTBD ? TBD_H : 0), { pad, row } = rowSpace(columns, height);
  const table = (rows) => `<table class="points">${runsOf(rows).map((g) => `<tbody>${g.map((r) => `<tr><td>${esc(r.no)}. ${esc(r.name)}</td><td>${esc(r.size || '')}</td><td class="num">${esc(r.pts)}</td></tr>`).join('')}</tbody>`).join('')}</table>`;
  const nth = (n) => n + ((n % 100 > 10 && n % 100 < 14) ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  // The attempt that scores this much: one more than the wrong ones before it.  A closing 0% holds from there on.
  const step = (r, i, all) => `${nth(r.after + 1)} attempt${i === all.length - 1 && r.pct === 0 ? ' onwards' : ''}`;
  const facts = [`${m.count} ${noun}${m.count === 1 ? '' : 's'}`, `${m.d.contest.duration} Minutes`, `${m.total} Points`];
  return `<section class="page glance${columns.length > 1 ? ' wide' : ''}" id="glance">
    ${runningHead(m)}
    <h2>Puzzles and points</h2>
    <table class="facts"><tbody><tr>${facts.map((f) => `<td>${esc(f)}</td>`).join('')}</tr></tbody></table>
    <div class="plist${columns.length > 1 ? ' ptables' : ''}" style="--list: ${height}px; --row: ${row}px; --pad: ${pad}px">${columns.map(table).join('')}</div>
    ${m.pointsTBD ? '<p class="tbd muted small">x: points not announced yet.</p>' : ''}
    ${b > 0 ? `<p class="bonus">${esc(b)}x Bonus: ${esc(b)} ${b === 1 ? 'point' : 'points'} for every minute saved, counted to the second, if everything is correct.</p>` : ''}
    <div class="reduce">
      <h3>Instant Grading</h3>
      <p>Upon submitting any puzzle, you will get a confirmation if the submission is correct or not. You can keep submitting after a mistake, but the maximum points you can get for that puzzle reduce as shown below.</p>
      <table class="ladder"><tbody><tr>${m.penaltyRows.map((r, i, all) => `<td><b>${r.pct}%</b> <small>${step(r, i, all)}</small></td>`).join('')}</tr></tbody></table>
    </div>
  </section>`;
}

// One column, top to bottom: a heading, its lines, the next heading.  Points, penalties and bonus are on the
// points page, and each puzzle carries its own answer key format, so none of that is repeated here.
function rules(m) {
  const d = m.d, c = d.contest, P = d.participation, credits = d.credits;
  const part = (title, lines, tag = 'ul') => `<section><h3>${title}</h3><${tag}>${lines.filter(Boolean).map((l) => `<li>${l}</li>`).join('')}</${tag}></section>`;
  return `<section class="page rules" id="rules">
    ${runningHead(m)}
    <h2>General Information</h2>
    <div class="rlist">
      ${part('How to participate', [
    'Read the rules for every type in this booklet.',
    `${m.dates ? `Between <strong>${esc(m.dates)}</strong>, log` : 'Log'} in at the ${m.links.submission ? ext(m.links.submission, 'submission page') : 'submission page'}${m.organizer ? ' with your LMI id' : ''}.`,
    `Click <strong>Start</strong>. The ${esc(c.duration)}-minute timer begins.`
  ], 'ol')}
      ${P.paper ? part('Solving on paper', [
    `Download the ${m.organizer ? 'password-protected ' : ''}puzzle booklet${c.bookletPages ? ` (${esc(c.bookletPages)} pages)` : ''} before you start.`,
    m.organizer && 'The password appears when you click Start.'
  ]) : ''}
      ${P.online ? part('Solving online (Penpa)', [
    m.links.onlineFaq && `Read the ${ext(m.links.onlineFaq, 'online solving FAQ')} first.`,
    'You must still type the answer key in the box below each puzzle. Only submitted keys score.',
    P.paper && 'You can mix paper and online freely.'
  ]) : ''}
      ${d.scoring.ranking.length ? part('Ranking', d.scoring.ranking.map(esc), 'ol') : ''}
      ${part('Fair play', [`No outside help of any kind: no other person, prepared notes, books, calculators, computers or tools${P.paper && P.tools ? ` other than ${esc(P.tools)}` : ''}.`])}
      ${part('Credits', [
    c.authors.length && `Puzzles: <strong>${esc(list(c.authors))}</strong>`,
    credits.testers.length && `Testing: ${esc(list(credits.testers))}`,
    ...credits.thanks.map(esc),
    credits.penpa && 'Penpa-edit by opt-pan; Penpa+ by Swaroop Guggilam',
    `Booklet tool by Tushar Maheshwari, ${url('https://tushhr.github.io/instruction-booklet/')}`
  ])}
      ${d.version.changes.length ? part(`Version ${esc(d.version.n)}`, d.version.changes.map(esc)) : ''}
    </div>
  </section>`;
}

// A link too long to print (a full Penpa link) shows as words.
const LONG_LINK = 120;
const solveLink = (href) => (href.length > LONG_LINK ? ext(href, 'Penpa link') : url(href));

// Rule, answer key format, the example's answer key and solve link on top; example left, solution right.
function card(m, t) {
  const nums = t.puzzles.map((p) => p.no);
  const pts = t.points.length ? `${t.points.join(' + ')} ${t.points.length === 1 && t.points[0] === 1 ? 'point' : 'points'}` : '';
  const style = [t.fit && `--fit: ${t.fit.toFixed(1)}px`, t.gridW && `--grid-w: ${Math.ceil(t.gridW)}px`].filter(Boolean).join('; ');
  return `<article class="card" id="type-${esc(t.id)}"${style ? ` style="${style}"` : ''}>
    <header><span class="nums">${esc(numberRange(nums) || '–')}</span><h3>${esc(t.title)}</h3><span class="pts">${esc(pts)}</span></header>
    <p class="rule">${esc(t.rule)}${t.ruleNote ? ` <span class="rule-note">${esc(t.ruleNote)}</span>` : ''}</p>
    ${t.note ? `<p class="tnote">${esc(t.note)}</p>` : ''}
    <p class="fmt"><strong>Answer key format:</strong> ${esc(t.keyFormat)}</p>
    ${t.exampleKey ? `<p class="fmt"><strong>Answer key for the example:</strong> ${esc(t.exampleKey)}</p>` : ''}
    ${t.solverLink ? `<p class="fmt"><strong>Solve online:</strong> ${solveLink(t.solverLink)}</p>` : ''}
    <div class="pair">
      <figure>${t.caption ? `<figcaption>${esc(t.caption)}</figcaption>` : ''}${t.example || '<div class="noimg">No example image</div>'}</figure>
      <figure>${t.solution || '<div class="noimg">No solution image</div>'}</figure>
    </div>
    ${t.solutionLink ? `<p class="fmt">Solution online: ${solveLink(t.solutionLink)}</p>` : ''}
  </article>`;
}

function puzzlesSection(m) {
  return `<section class="page puzzles" id="puzzles">
    ${runningHead(m)}
    ${m.types.map((t) => card(m, t)).join('')}
  </section>`;
}

// The cards start as one long page.  On a screen wide enough for real sheets, move them onto as many pages
// as they need, each with its own running head, so nothing is cut and paper matches the screen.
export function paginate(root) {
  const first = root.querySelector('#puzzles');
  if (!first) return;
  const cards = [...first.querySelectorAll(':scope > .card')];
  const px = (v) => parseFloat(v) || 0;
  const s = getComputedStyle(first), SLACK = 8;         // px, so a full sheet on screen never spills over on paper
  const top = first.querySelector(':scope > .runhead').getBoundingClientRect();
  const k = first.offsetWidth ? first.getBoundingClientRect().width / first.offsetWidth : 1;   // zoomed to fit?
  const room = px(s.minHeight) - px(s.paddingTop) - px(s.paddingBottom) - top.height / k - SLACK;
  if (room < 200) return;                              // phone: no sheets, one long page
  const need = cards.map((c) => c.getBoundingClientRect().height / k + px(getComputedStyle(c).marginTop));
  let page = first, used = 0;
  cards.forEach((c, i) => {
    if (used && used + need[i] > room) {
      const next = first.cloneNode(false);
      next.removeAttribute('id');
      next.append(first.querySelector(':scope > .runhead').cloneNode(true));
      page.after(next);
      page = next; used = 0;
    }
    if (page !== first) page.append(c);
    used += need[i];
  });
}

function blocks(m, after) {
  return m.d.blocks.filter((b) => (b.after || 'rules') === after)
    .map((b) => `<section class="page block">${runningHead(m)}${b.title ? `<h2>${esc(b.title)}</h2>` : ''}<div class="md">${md(b.md)}</div></section>`).join('');
}

// Optional heading colour (theme.heading): page titles, section and card headings, the line under a card heading
// and the small labels.  Empty = the usual near-black headings.
export const headColor = (d) => (/^#[0-9a-f]{6}$/i.test(d.theme?.heading || '') ? d.theme.heading : '');

export function renderBooklet(m) {
  const parts = [['cover', cover], ['glance', glance], ['rules', rules], ['puzzles', puzzlesSection]];
  const head = headColor(m.d);
  const vars = (head ? `--head: ${head}; --label: ${head}; ` : '') + `--fit: ${m.fit}px; `;
  const theme = `<style>.booklet { ${vars}}</style>`;
  return theme + parts.map(([id, fn]) => fn(m) + blocks(m, id)).join('');
}

export { esc };
