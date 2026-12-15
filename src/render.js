// Model -> HTML.  The same markup serves View mode (screen) and Download mode (print); CSS picks.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ext = (href, text) => (href ? `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(text ?? href.replace(/^https?:\/\//, ''))}</a>` : '<span class="missing">not set</span>');
// A link that shows its own address, so it can be typed from paper too.
const url = (href) => (href ? `<a class="url" href="${esc(href)}" target="_blank" rel="noopener">${esc(href.replace(/^https?:\/\//, ''))}</a>` : '');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const list = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);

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
function seriesMark(m, cls) {
  if (!m.seriesName && !m.seriesLogo) return '';                      // no series: nothing
  if (m.seriesLogo && m.seriesMarkOnly) return `<img class="mark" src="${esc(m.seriesLogo)}" alt="" aria-hidden="true"><span class="${cls} named">${esc(m.seriesName)}</span>`;
  if (m.seriesLogo) return `<img src="${esc(m.seriesLogo)}" alt="${esc(m.seriesName)}">`;
  if (m.seriesWords) return `<span class="${cls} words"><span>${esc(m.seriesWords[0])}</span> <span>${esc(m.seriesWords.slice(1).join(' '))}</span></span>`;
  return `<span class="${cls}">${esc(m.seriesName)}</span>`;
}

// Every page but the cover ends with this line (the cover has its own).  On paper the browser prints it
// at the foot of every sheet instead (app.js, @page), so this one is screen-only.
export const footText = (m) => `Instruction Booklet · Version ${m.d.version.n}`;
const pageFoot = (m) => `<footer class="pagefoot"><div><em>Instruction Booklet</em><span>Version ${esc(m.d.version.n)}</span></div></footer>`;

function runningHead(m) {
  const c = m.d.contest;
  return `<header class="runhead">
    <div class="rh-left">${seriesMark(m, 'rh-series')}
      ${c.ep ? `<span class="rh-ep">Episode ${esc(c.ep)}</span>` : ''}</div>
    <span class="rh-title">${esc(c.title)}</span>
  </header>`;
}

function cover(m) {
  const c = m.d.contest, L = m.links, O = m.organizer;
  const links = [['Submission page', L.submission], ['Discussion thread', L.thread], ['FAQ', L.faq], ['Registration', L.register]].filter(([, h]) => h);
  return `<section class="page cover" id="cover">
    ${O ? `<div class="org">${O.logo ? `<img src="${esc(O.logo)}" alt="" aria-hidden="true">` : ''}
      <div><span class="eyebrow">Presented by</span><span class="org-name">${esc(O.name)}</span></div></div>` : ''}
    <div class="cover-mid">
    ${seriesMark(m, 'series-name') ? `<div class="series">${seriesMark(m, 'series-name')}</div>` : ''}
    ${c.ep ? `<div class="ep-rule"><span>Episode ${esc(c.ep)}</span></div>` : ''}
    <h1>${esc(c.title)}</h1>
    ${c.authors.length ? `<p class="by">by ${esc(list(c.authors))}</p>` : ''}
    ${m.dates ? `<p class="dates">${esc(m.dates)}</p>` : ''}
    ${c.description ? `<p class="desc">${esc(c.description)}</p>` : ''}
    ${c.qualifier ? `<p class="qual">${esc(c.qualifier.text || 'Counts as a qualifier.')}${c.qualifier.link ? `<br>${ext(c.qualifier.link)}` : ''}</p>` : ''}
    </div>
    <div class="links">
      ${links.length ? `<div class="label">Important links</div>
      <dl>${links.map(([t, h]) => `<dt>${t}</dt><dd>${ext(h)}</dd>`).join('')}</dl>` : ''}
      <div class="cover-foot"><em>Instruction Booklet</em><span>Version ${esc(m.d.version.n)}</span></div>
    </div>
  </section>`;
}

function keyLines(keys) {
  return Object.keys(keys).sort().map((l) => {
    const k = keys[l];
    return `<dt>${esc(l)}</dt><dd><span class="k">${esc(k.answer || '?')}</span> <span class="muted">${k.line} ${k.index}</span></dd>`;
  }).join('');
}

// Up to SHORT_TABLE puzzles the points table is short, so the wrong-submission ladder and ranking sit under
// it and the answer-key example has the right column to itself: both columns end at about the same height.
// Longer tables keep all three on the right.
const SHORT_TABLE = 12;

function glanceCols(m) {
  const d = m.d, demo = m.keyDemo;
  const table = `<div class="ptable">
        <div class="label">Points table</div>
        <table>
          <thead><tr><th scope="col">#</th><th scope="col">Puzzle</th><th scope="col">Size</th><th scope="col" class="num">Pts</th></tr></thead>
          <tbody>${m.rows.map((r) => `<tr><td class="muted">${esc(r.no)}</td><td>${esc(r.name)}</td><td class="muted">${esc(r.size || '')}</td><td class="num">${esc(r.pts)}</td></tr>`).join('')}</tbody>
          <tfoot><tr><td></td><td>Total</td><td></td><td class="num">${m.total}</td></tr></tfoot>
        </table>
        ${m.pointsTBD ? '<p class="muted small">x: points not announced yet.</p>' : ''}
      </div>`;
  const keys = `<div>
          <div class="label">How answer keys work</div>
          ${demo ? `<div class="demo-img">${demo.solution}</div>` : ''}
          <p>Type every digit of each marked row or column, in the arrow's direction, givens included. ${demo && Object.keys(demo.keys).length > 1 ? 'Row first, then column.' : ''}</p>
          ${demo ? `<dl class="keys">${keyLines(demo.keys)}</dl>
          <p class="muted small">Submitted as <strong class="k">${esc(demo.keyText)}</strong></p>` : ''}
        </div>`;
  const wrong = `<div>
          <div class="label">Wrong submissions</div>
          <div class="ladder">${m.penaltyRows.map((r, i) => `${i ? '<span class="sep" aria-hidden="true">›</span>' : ''}<span class="${r.pct === 100 ? 'full' : r.pct === 0 ? 'zero' : ''}">${r.pct}%</span>`).join('')}</div>
          <p>Each wrong attempt lowers what the puzzle can still score.</p>
        </div>`;
  const rank = `<div>
          <div class="label">Ranking</div>
          <p>${d.scoring.ranking.map((x, i) => `${i + 1}. ${esc(x)}`).join(' &nbsp;·&nbsp; ')}</p>
        </div>`;
  if (m.count <= SHORT_TABLE) {
    return `<div class="glance-cols short">
      <div class="glance-side">${table}${wrong}${rank}</div>
      <div class="glance-side">${keys}</div>
    </div>`;
  }
  return `<div class="glance-cols">
      ${table}
      <div class="glance-side">${keys}${wrong}${rank}</div>
    </div>`;
}

function glance(m) {
  const d = m.d, b = d.scoring.bonus;
  const bonus = +b.perMin > 0 ? `+${b.perMin} / min` : 'None';
  return `<section class="page glance" id="glance">
    ${runningHead(m)}
    <h2>At a glance</h2>
    <p class="lead">Everything a regular solver needs. Full details on the next page.</p>
    <div class="facts">
      <div><b>${m.count}</b><span>${m.count === 1 ? 'puzzle' : 'puzzles'}</span></div>
      <div><b>${esc(d.contest.duration)} min</b><span>once you click Start</span></div>
      <div><b>${m.total}</b><span>total points</span></div>
      <div class="accent"><b>${esc(bonus)}</b><span>${+b.perMin > 0 ? 'bonus if all correct' : 'time bonus'}</span></div>
    </div>
    ${glanceCols(m)}
    ${pageFoot(m)}
  </section>`;
}

// The wrong-attempt ladder is on the At a glance page only: repeating it here pushed Credits onto another page.
function rules(m) {
  const d = m.d, c = d.contest, P = d.participation, b = d.scoring.bonus, sep = d.keys.separator;
  const credits = d.credits;
  return `<section class="page rules" id="rules">
    ${runningHead(m)}
    <h2>Rules &amp; logistics</h2>
    <p class="lead">Solved ${m.organizer ? 'on LMI' : 'here'} before? This page rarely changes. Skip to the puzzles.</p>
    <div class="rgrid">
      <section><h3>About this contest</h3>
        <p>${plural(m.count, 'puzzle', 'puzzles')}${m.pointsTBD ? '' : ` worth ${m.total} points`} in ${esc(c.duration)} minutes${m.dates ? `, open ${esc(m.dates)}` : ''}.${m.pointsTBD ? ' Points will be announced.' : ''}</p>
        <p class="muted">Types: ${esc(list(m.types.map((t) => t.name)))}.</p></section>
      <section><h3>How to participate</h3><ol>
        <li>Read the rules for every type in this booklet.</li>
        <li>${m.dates ? `Between <strong>${esc(m.dates)}</strong>, log` : 'Log'} in at the ${m.links.submission ? ext(m.links.submission, 'submission page') : 'submission page'}${m.organizer ? ' with your LMI id' : ''}.</li>
        <li>Click <strong>Start</strong>. The ${esc(c.duration)}-minute timer begins.</li></ol></section>
      ${P.paper ? `<section><h3>Solving on paper</h3><ul>
        <li>Download the ${m.organizer ? 'password-protected ' : ''}puzzle booklet${c.bookletPages ? ` (${esc(c.bookletPages)} pages)` : ''} before you start.</li>
        ${m.organizer ? '<li>The password appears when you click Start.</li>' : ''}
        <li>Allowed: ${esc(P.tools)}.</li></ul></section>` : ''}
      ${P.online ? `<section><h3>Solving online (Penpa)</h3><ul>
        ${m.links.onlineFaq ? `<li>Read the ${ext(m.links.onlineFaq, 'online solving FAQ')} first.</li>` : ''}
        <li>You must still type the answer key in the box below each puzzle. Only submitted keys score.</li>
        ${P.paper ? '<li>You can mix paper and online freely.</li>' : ''}</ul></section>` : ''}
      <section><h3>Answer keys &amp; submission</h3><ul>
        <li>Each puzzle marks the lines to enter. Enter left to right, or top to bottom, unless an arrow says otherwise.</li>
        <li>One row and one column marked: row first. Several rows: top to bottom. Several columns: left to right.</li>
        <li>${sep ? `Separate the parts with <strong class="k">${esc(sep)}</strong> and no spaces.` : 'No separators or spaces.'}</li>
        <li>Submit any time during the ${esc(c.duration)} minutes.</li></ul></section>
      <section><h3>Bonus &amp; ranking</h3>
        <p>${+b.perMin > 0 ? `All ${m.count} correct? You get <strong>${esc(b.perMin)} bonus ${+b.perMin === 1 ? 'point' : 'points'} per minute saved</strong>, counted to the second.` : 'There is no time bonus.'}</p>
        <ol>${d.scoring.ranking.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></section>
      <section><h3>Fair play</h3>
        <p>No outside help of any kind: no other person, prepared notes, books, calculators, computers or tools beyond those listed above.</p></section>
      <section><h3>Credits</h3><ul>
        ${c.authors.length ? `<li>Puzzles: <strong>${esc(list(c.authors))}</strong></li>` : ''}
        ${credits.testers.length ? `<li>Testing: ${esc(list(credits.testers))}</li>` : ''}
        ${credits.thanks.map((t) => `<li>${esc(t)}</li>`).join('')}
        ${credits.penpa ? '<li>Penpa-edit by opt-pan; Penpa+ by Swaroop Guggilam</li>' : ''}
        <li>Booklet tool and example puzzles: Tushar Maheshwari, ${url('https://tushhr.github.io/instruction-booklet/')}</li></ul></section>
      ${d.version.changes.length ? `<section><h3>Version ${esc(d.version.n)}</h3><ul>${d.version.changes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>` : ''}
    </div>
    ${pageFoot(m)}
  </section>`;
}

function card(m, t) {
  const nums = t.puzzles.map((p) => p.no);
  const pts = t.points.length ? `${t.points.join(' + ')} ${t.points.length === 1 && t.points[0] === 1 ? 'point' : 'points'}` : '';
  const keyBlock = (t.keyText ? `<div class="label">Answer key</div><div class="k big">${esc(t.keyText)}</div>` : '') +
    (t.solutionLink ? `<div class="label">Solution online</div><div>${url(t.solutionLink)}</div>` : '');
  return `<article class="card" id="type-${esc(t.id)}">
    <header><span class="nums">${esc(nums.join(', ') || '–')}</span><h3>${esc(t.title)}</h3><span class="pts">${esc(pts)}</span></header>
    <p class="rule">${esc(t.rule)}${t.ruleNote ? ` <span class="rule-note">${esc(t.ruleNote)}</span>` : ''}</p>
    ${t.note ? `<p class="tnote">${esc(t.note)}</p>` : ''}
    <div class="card-body">
      <figure class="ex">
        <figcaption>${esc(t.caption || 'Example')}</figcaption>
        ${t.example || '<div class="noimg">No example image</div>'}
      </figure>
      <div class="side">
        <div class="label">Key format</div><div class="small">${esc(t.keyFormat)}</div>
        ${t.solverLink ? `<div class="label">Solve the example online</div><div>${url(t.solverLink)}</div>` : ''}
        <div class="label print-only">Solution</div><div class="print-only">On the last pages</div>
      </div>
    </div>
    ${t.solution || keyBlock ? `<details class="view-only reveal"><summary><svg class="chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>Show solution and answer key</summary>
      <div class="reveal-body">${t.solution || ''}<div>${keyBlock}</div></div></details>` : ''}
  </article>`;
}

function puzzlesSection(m) {
  return `<section class="page puzzles" id="puzzles">
    ${runningHead(m)}
    <h2>Puzzle types</h2>
    <p class="lead">Rules, an example and its answer key for every type. Contest puzzle sizes are in the points table.</p>
    ${m.types.map((t) => card(m, t)).join('')}
    ${pageFoot(m)}
  </section>`;
}

function solutions(m) {
  const withSol = m.types.filter((t) => t.solution || t.keyText || t.solutionLink);
  if (!withSol.length) return '';
  return `<section class="page solutions print-only" id="solutions">
    ${runningHead(m)}
    <h2>Example solutions</h2>
    <div class="sgrid">${withSol.map((t) => `<div class="sol">
      <div class="sol-head"><span class="nums">${esc(t.puzzles.map((p) => p.no).join(', '))}</span><span>${esc(t.title)}</span></div>
      ${t.solution || '<div class="noimg">No solution image</div>'}
      ${t.keyText ? `<div class="small muted">Key <strong class="k">${esc(t.keyText)}</strong></div>` : ''}
      ${t.solutionLink ? `<div class="small">${url(t.solutionLink)}</div>` : ''}
    </div>`).join('')}</div>
    ${pageFoot(m)}
  </section>`;
}

function blocks(m, after) {
  return m.d.blocks.filter((b) => (b.after || 'rules') === after)
    .map((b) => `<section class="page block">${runningHead(m)}${b.title ? `<h2>${esc(b.title)}</h2>` : ''}<div class="md">${md(b.md)}</div>${pageFoot(m)}</section>`).join('');
}

// Optional heading colour (theme.heading): page titles, section and card headings, the running-head rule
// and the small labels.  Empty = the usual near-black headings.
export const headColor = (d) => (/^#[0-9a-f]{6}$/i.test(d.theme?.heading || '') ? d.theme.heading : '');

export function renderBooklet(m) {
  const parts = [['cover', cover], ['glance', glance], ['rules', rules], ['puzzles', puzzlesSection]];
  const head = headColor(m.d);
  const theme = head ? `<style>.booklet { --head: ${head}; --label: ${head}; }</style>` : '';
  return theme + parts.map(([id, fn]) => fn(m) + blocks(m, id)).join('') + solutions(m);
}

export { esc };
