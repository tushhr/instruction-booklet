// Editor.  A start screen (continue the last booklet, or pick a series template), then the form in five
// sections you can jump between, with the live booklet beside it (on a phone: behind a Preview button).
// The form edits a full copy of the data (defaults filled in); only what differs from the defaults goes
// into the link.

import { encode, decode, migrate, readHash, hashOf } from './codec.js';
import { DEFAULTS, TEMPLATES, puzzleTemplate, SERIES, ORGANIZER, withDefaults } from './defaults.js';
import { sheetsToPdf } from './sheetpdf.js';
import { paperSize } from './puzzlebook.js';
import { ensureIds, asNewContest, bookFromInstructions, compare } from './sync.js';
import { latestCommit, REPOS, baseUrl } from './library.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
// One draft per kind of booklet, so starting one never overwrites the other.
const KEYS = { instructions: 'instruction-booklet:draft', puzzles: 'instruction-booklet:draft-puzzles' };
const PENPA = 'https://swaroopg92.github.io/penpa-edit/';

let state = withDefaults({});
const isBook = () => state.kind === 'puzzles';   // a puzzle booklet, not an instruction booklet
let timer = null, lastEncoded = '', lastD = '';
let shownD = '';                   // the booklet the preview has finished drawing
let sec = 'contest';
let scrollPreviewTo = 'cover';     // a booklet section to show in the preview on the next update
let warnings = [];
const typeOpen = new Map();        // type id -> open (true) / shut (false), when the user toggled it
const moreOpen = new Set();        // open "More options" folds, by key

// In-page replacement for confirm()/prompt().  Native dialogs block the whole page and some browsers
// (Brave on macOS, notably after a <select> change) grey the page out without ever showing the dialog.
// Resolves true/false, or with input: the text (null if cancelled).
function ask(msg, { ok = 'OK', input = false, placeholder = '' } = {}) {
  const d = $('ask'), field = $('ask-input');
  $('ask-msg').textContent = msg;
  $('ask-ok').textContent = ok;
  field.hidden = !input; field.value = ''; field.placeholder = placeholder;
  d.returnValue = '';
  d.showModal();
  (input ? field : $('ask-ok')).focus();
  return new Promise((res) => d.addEventListener('close', () => {
    const yes = d.returnValue === 'ok';
    res(input ? (yes ? field.value.trim() : null) : yes);
  }, { once: true }));
}

// ---------- data <-> link ----------

const empty = (c) => c === '' || c == null || (Array.isArray(c) && !c.length) || (isObj(c) && !Object.keys(c).length);

function clean(x) {
  if (Array.isArray(x)) return x.map(clean).filter((v) => v !== '' && v != null);
  if (!isObj(x)) return x;
  const o = {};
  for (const [k, v] of Object.entries(x)) { const c = clean(v); if (!empty(c)) o[k] = c; }
  return o;
}

// Keep only what differs from the defaults, so links stay short.
function compact(v, d) {
  if (isObj(v) && isObj(d)) {
    const o = {};
    for (const [k, x] of Object.entries(v)) { const c = compact(x, d[k]); if (c !== undefined) o[k] = c; }
    return Object.keys(o).length ? o : undefined;
  }
  if (JSON.stringify(v) === JSON.stringify(d)) return undefined;
  const c = clean(v);
  return d === undefined && empty(c) ? undefined : c;
}

const toData = () => ({ v: 1, ...compact(state, DEFAULTS) });
const isBlank = (data) => Object.keys(data).filter((k) => k !== 'v').length === 0;

// ---------- paths ----------

const parts = (p) => p.split('.').map((k) => (/^\d+$/.test(k) ? +k : k));
const getPath = (o, p) => parts(p).reduce((x, k) => (x == null ? undefined : x[k]), o);
function setPath(obj, p, val) {
  const ks = parts(p);
  let o = obj;
  for (const k of ks.slice(0, -1)) { if (o[k] == null || typeof o[k] !== 'object') o[k] = {}; o = o[k]; }
  const last = ks[ks.length - 1];
  if (val === undefined) {
    const d = getPath(DEFAULTS, p);
    if (d !== undefined) o[last] = structuredClone(d); else delete o[last];
  } else o[last] = val;
}

function readInput(el) {
  const v = el.value;
  switch (el.dataset.kind) {
    case 'bool': return el.checked;
    case 'num': return v.trim() === '' ? undefined : Number(v);
    case 'list': return v.split(',').map((s) => s.trim()).filter(Boolean);
    case 'lines': return v.split('\n').map((s) => s.trim()).filter(Boolean);
    case 'nums': return v.split(/[,\s]+/).filter(Boolean).map(Number).filter((n) => !Number.isNaN(n));
    case 'idnum': return v === '' ? undefined : (/^\d+$/.test(v) ? +v : v);
    case 'pts': return v.trim() === '' ? undefined : /^\s*x\s*$/i.test(v) ? 'x' : (Number.isNaN(+v) ? v.trim() : +v);
    default: return v.trim() === '' ? undefined : v;
  }
}

function showValue(v, kind) {
  if (v == null) return '';
  if (kind === 'list' || kind === 'nums') return v.join(', ');
  if (kind === 'lines') return v.join('\n');
  return String(v);
}

// ---------- small field builders ----------

const val = (p, kind) => esc(showValue(getPath(state, p), kind));

// ⓘ next to a label: the help shows on hover, keyboard focus or tap.  `html` is our own text (may hold links).
const tip = (html) => html ? `<span class="tip" tabindex="0" role="button" aria-label="Help">i</span><span class="tipbox" role="tooltip">${html}</span>` : '';
const head = (label, { hint = '', opt = false } = {}) => `<span>${label}${opt ? ' <span class="opt">optional</span>' : ''}${tip(hint)}</span>`;

function field(label, p, { kind = 'text', type = 'text', ph = '', hint = '', list = '', wide = false, min = '', opt = false } = {}) {
  return `<label class="f${wide ? ' wide' : ''}">${head(label, { hint, opt })}
    <input type="${type}" data-bind="${p}" data-kind="${kind}" value="${val(p, kind)}" placeholder="${esc(ph)}"${list ? ` list="${list}"` : ''}${min ? ` min="${esc(min)}"` : ''}></label>`;
}

function area(label, p, { kind = 'text', ph = '', hint = '', rows = 3, opt = false, extra = '' } = {}) {
  return `<label class="f wide">${head(label, { hint, opt })}
    <textarea data-bind="${p}" data-kind="${kind}" rows="${rows}" placeholder="${esc(ph)}">${val(p, kind)}</textarea>${extra}</label>`;
}

// A list of short texts: one box each, add as many as needed.
function listField(label, p, { ph = '', add = 'Add', opt = false } = {}) {
  const arr = getPath(state, p) || [];
  return `<div class="f wide">${head(label, { opt })}
    ${arr.map((v, k) => `<div class="li"><input data-list="${p}" data-idx="${k}" value="${esc(v)}" placeholder="${esc(ph)}" aria-label="${esc(label)} ${k + 1}">
      <button type="button" class="x" data-act="li-del" data-list="${p}" data-idx="${k}" aria-label="Remove">×</button></div>`).join('')}
    <div><button type="button" class="add" data-act="li-add" data-list="${p}">+ ${add}</button></div></div>`;
}

// An image: paste a link, or upload a file (shrunk and stored inside the booklet link).
function imageField(label, p, { hint = '', max = 560, opt = true } = {}) {
  const v = getPath(state, p) || '';
  const up = v.startsWith('data:');
  return `<div class="f wide">${head(label, { hint, opt })}
    <div class="imgrow">
      ${up ? `<img class="thumb" src="${esc(v)}" alt=""><span class="muted small">Uploaded · about ${Math.max(1, Math.round(v.length / 1000))} KB in the link</span>`
      : `<input type="url" data-bind="${p}" value="${esc(v)}" placeholder="https://…/image.png" aria-label="${esc(label)} link">`}
      <button type="button" data-act="img-up">Upload…</button><input type="file" accept="image/*" data-upload="${p}" data-max="${max}" hidden>
      ${v ? `<button type="button" class="x" data-act="img-del" data-path="${p}" title="Remove image" aria-label="Remove ${esc(label)}">×</button>` : ''}
    </div></div>`;
}

// Shrink an uploaded picture so the link stays as short as possible.  WebP keeps transparency (logos).
async function shrinkImage(file, max) {
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const k = Math.min(1, max / Math.max(img.naturalWidth || max, img.naturalHeight || max));
    const w = Math.max(1, Math.round((img.naturalWidth || max) * k)), h = Math.max(1, Math.round((img.naturalHeight || max) * k));
    const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    const webp = c.toDataURL('image/webp', 0.85);
    return webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/png');
  } finally { URL.revokeObjectURL(src); }
}

async function onUpload(el) {
  const file = el.files?.[0];
  if (!file) return;
  try {
    setPath(state, el.dataset.upload, await shrinkImage(file, +el.dataset.max || 560));
    renderForm(); changed();
  } catch (e) { messages('Could not read that image: ' + e.message, null); }
}

function check(label, p) {
  return `<label class="chk"><input type="checkbox" data-bind="${p}" data-kind="bool"${getPath(state, p) ? ' checked' : ''}> ${label}</label>`;
}

function select(label, p, options, { kind = 'text', hint = '' } = {}) {
  const cur = String(getPath(state, p) ?? '');
  return `<label class="f">${head(label, { hint })}<select data-bind="${p}" data-kind="${kind}">
    ${options.map(([v, t]) => `<option value="${esc(v)}"${String(v) === cur ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
}

// Heading colour: a few ready colours (all readable on white) or any colour; "Default" = as before.
const HEAD_COLORS = [['', 'Default'], ['#1E5631', 'Green'], ['#A8521B', 'Saffron'], ['#1F4E99', 'Blue'],
['#8B1E3F', 'Maroon'], ['#5B2A86', 'Purple'], ['#0F6464', 'Teal']];
function colorField(label, p, { hint = '' } = {}) {
  const cur = String(getPath(state, p) || '').toUpperCase();
  return `<div class="f wide">${head(label, { hint })}
    <div class="swatches" role="group" aria-label="${esc(label)}">
      ${HEAD_COLORS.map(([v, t]) => `<button type="button" class="sw" data-act="color" data-path="${p}" data-val="${v}" aria-pressed="${cur === v.toUpperCase()}" title="${t}">
        <i style="background:${v || '#1c1c1c'}"></i>${t}</button>`).join('')}
      <label class="sw custom" title="Any colour"><input type="color" data-bind="${p}" value="${esc(cur || '#1c1c1c')}" aria-label="${esc(label)}: any colour"> Other</label>
    </div></div>`;
}

// A fold whose open/shut state survives redraws.
function more(key, summary, body) {
  return `<details class="more" data-more="${key}"${moreOpen.has(key) ? ' open' : ''}><summary>${summary}</summary><div class="grid">${body}</div></details>`;
}

// ---------- types ----------

const typeId = (t, i) => t.id ?? i + 1;
// The example's grid size: from the library reference ("…-6x6"), or typed for a custom type.
function exampleSize(t) {
  if (!t) return '';
  if (t.lib) return /(\d+x\d+)$/.exec(t.lib)?.[1] || '';
  return t.exampleSize || '';
}
const typeById = (id) => state.types.find((t, i) => String(typeId(t, i)) === String(id));
const humanize = (slug) => slug.replace(/-\d+x\d+$/, '').split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');

function typeName(t, i) {
  if (t.name) return t.name;
  if (t.lib) return LIB.find((x) => x.value === t.lib)?.name || humanize(t.lib.split(':')[1] || t.lib);
  return `Type ${typeId(t, i)}`;
}

const typeWarnings = (id) => warnings.filter((w) => w.startsWith(`Type ${id}:`) || w.startsWith(`Type ${id} (`));

// The distinct puzzle sizes of a type, as they would appear in its title.
function sizesOf(id) {
  return [...new Set(state.puzzles.filter((p) => String(p.type) === String(id)).map((p) => p.size).filter(Boolean))].join(', ');
}

// Puzzle booklet: only the name, rule and key format matter; the grids come from each puzzle's own link.
function bookTypeBody(t, i, isLib, note) {
  return (isLib
    ? `<label class="f wide">${head('Puzzle name', { hint: 'The rule and answer key format come from the library.' })}
        <div class="ac"><input data-ac="${i}" value="${esc(t.lib || '')}" autocomplete="off" spellcheck="false"
          placeholder='Type to search, e.g. "palin" or "akari"' role="combobox" aria-expanded="false" aria-autocomplete="list">
          <ul class="ac-list" role="listbox" hidden></ul></div></label>
       ${area('Rule', `types.${i}.rule.text`, { rows: 3, opt: true, ph: 'Leave empty to use the library rule' })}`
    : `${field('Puzzle name', `types.${i}.name`, { ph: 'Odd Even Sudoku', wide: true })}
       ${area('Rule', `types.${i}.rule.text`, { rows: 4, ph: 'Place a digit from 1 to {n} into each empty cell…', hint: 'Use {n} for the largest digit, {box} for the box shape and {size} for the grid size. They are filled in from the puzzle sizes.' })}`)
    + field('Answer key format', `types.${i}.keyFormat`, { ph: isLib ? 'Leave empty to use the library text' : 'Leave empty for the usual digit key', wide: true, opt: true }) + note;
}

function typeCard(t, i) {
  const isLib = 'lib' in t;
  const id = typeId(t, i);
  const used = state.puzzles.filter((p) => String(p.type) === String(id)).map((p) => '#' + p.no);
  const bad = typeWarnings(id);
  const shut = typeOpen.has(String(id)) ? !typeOpen.get(String(id)) : (isLib && !!t.lib && !bad.length);
  const meta = bad.length ? `⚠ ${bad.length} to check`
    : [isLib ? 'library' : 'custom', exampleSize(t), used.length ? used.join(', ') : 'not used yet'].filter(Boolean).join(' · ');
  const sizeTitle = `<label class="chk f wide"><input type="checkbox" data-bind="types.${i}.sizeInTitle" data-kind="bool"${(t.sizeInTitle ?? state.layout?.sizeInTitle) ? ' checked' : ''}>
        Show the grid size in the title, e.g. (${esc(sizesOf(id) || '9x9')})</label>`;
  // A custom rule is typed by hand, so a note under it is only shown when an older booklet has one.
  const note = isLib || t.note ? field('Extra note under the rule', `types.${i}.note`, { wide: true, opt: true }) : '';
  const cell = field('Cell size (mm)', `types.${i}.cell`, { kind: 'num', type: 'number', opt: true, ph: String(state.layout?.cell || 'Default'), hint: 'The printed size of one cell in the example and solution grids. Empty = the size set for all types under More → Advanced.' });
  const body = isBook() ? bookTypeBody(t, i, isLib, note) : isLib
    ? `<label class="f wide">${head('Library puzzle', { hint: 'Rule, example, solution and answer key all come from the library.' })}
        <div class="ac"><input data-ac="${i}" value="${esc(t.lib || '')}" autocomplete="off" spellcheck="false"
          placeholder='Type to search, e.g. "palin" or "akari"' role="combobox" aria-expanded="false" aria-autocomplete="list">
          <ul class="ac-list" role="listbox" hidden></ul></div></label>
       ${note}${cell}${sizeTitle}`
    : `${field('Name', `types.${i}.name`, { ph: 'Odd Even Sudoku', wide: true })}
       ${area('Rule', `types.${i}.rule.text`, {
      rows: 4, ph: 'Place a digit from 1 to {n} into each empty cell…',
      hint: 'Use {n} for the largest digit, {box} for the box shape and {size} for the grid size. They are filled in from the contest puzzle sizes.',
      extra: `<div class="chips">Insert: <button type="button" class="chip" data-act="ins" data-text="{n}">{n}</button>
           <button type="button" class="chip" data-act="ins" data-text="{box}">{box}</button>
           <button type="button" class="chip" data-act="ins" data-text="{size}">{size}</button></div>` })}
       ${field('Penpa link', `types.${i}.penpa`, {
        type: 'url', ph: 'Paste the full Penpa link', wide: true,
        hint: `Make the example in <a href="${PENPA}" target="_blank" rel="noopener">Penpa</a>, enter the answer in Solution mode, then paste the <b>edit</b> link (Share → Edit URL). A link from any Penpa site works.`
      })}
       ${area('Answer key format', `types.${i}.keyFormat`, { rows: 2, ph: 'Enter all digits of each marked row or column…', hint: 'What solvers must type as their answer. Until you write it, the usual digit text is printed.' })}
       ${field('Answer key for the example', `types.${i}.answer`, { ph: '142365,615432', wide: true, hint: 'The answer of the example, as solvers would enter it. Put a comma between its parts. Printed under the format; the solution picture does not need it.' })}
       ${note}${cell}${sizeTitle}
       ${more(`type-${id}`, 'More options: separate solution, links, images…', `
         ${field('Solution Penpa link', `types.${i}.solutionPenpa`, {
        type: 'url', wide: true, opt: true,
        hint: 'Only if the Penpa link above has no answer in Solution mode: a link of the <b>solved</b> example. The solution picture is made from it.'
      })}
         ${field('Short solve link', `types.${i}.solveLink`, {
        type: 'url', ph: 'https://tinyurl.com/…', wide: true, opt: true,
        hint: 'Printed as “Solve online”. A full Penpa link is too long to print, so without this only the words “Penpa link” show.'
      })}
         ${field('Solution link shown to solvers', `types.${i}.solutionLink`, { type: 'url', wide: true, opt: true, hint: 'Printed with the solution, for example a short link to it. Nothing is drawn from it.' })}
         ${field('Example size', `types.${i}.exampleSize`, { ph: 'From Penpa', opt: true, hint: 'Read from the Penpa link. Type it, e.g. 6x6, only if that is wrong or the example is an uploaded image.' })}
         ${imageField('Example image', `types.${i}.exampleImg`, { hint: 'For a type Penpa cannot draw. Used only when there is no Penpa link.' })}
         ${imageField('Solution image', `types.${i}.solutionImg`, { hint: 'Only if you want your own picture instead of the one drawn from Penpa.' })}`)}`;
  return `<div class="item type${shut ? ' shut' : ''}" data-i="${i}">
    <div class="item-head" data-act="type-toggle" data-id="${esc(id)}">
      <span class="tid">${esc(id)}</span>
      <span class="tname">${esc(typeName(t, i))}</span>
      <span class="meta${bad.length ? ' bad' : ''}">${esc(meta)}</span>
      <button type="button" class="x" data-act="type-del" data-i="${i}" title="Remove this type" aria-label="Remove type ${esc(id)}">×</button>
    </div>
    <div class="item-body">
      <div class="seg" role="group" aria-label="Where the rule comes from">
        <button type="button" data-act="type-src" data-src="lib" data-i="${i}" aria-pressed="${isLib}">From library</button>
        <button type="button" data-act="type-src" data-src="custom" data-i="${i}" aria-pressed="${!isLib}">${isBook() ? 'Custom' : 'Custom (Penpa)'}</button>
      </div>
      ${bad.length ? `<p class="err small" style="margin:0 0 10px">${bad.map((w) => esc(w.replace(/^Type [^:]+:\s*/, ''))).join('<br>')}</p>` : ''}
      <div class="grid">${body}</div>
    </div>
  </div>`;
}

// ---------- puzzles ----------

function typeOptions(cur) {
  const opts = state.types.map((t, i) => [typeId(t, i), `${typeId(t, i)}. ${typeName(t, i)}`]);
  if (!opts.length) return '<option value="">Add a type first</option>';
  // a type that was removed must not look like the first one in the list
  return (!opts.some(([v]) => String(v) === String(cur)) ? '<option value="" selected>Choose…</option>' : '') +
    opts.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(cur) ? ' selected' : ''}>${esc(t)}</option>`).join('');
}

// Puzzle booklet: under each row, the puzzle's own Penpa link and, if wanted, its own cell size.
function bookRow(p, i) {
  return `<div class="pbrow">${puzzleRow(p, i)}<div class="pblink">
    ${field('Penpa link', `puzzles.${i}.penpa`, { type: 'url', ph: 'Paste the full Penpa link' })}
    ${field('Cell (mm)', `puzzles.${i}.cell`, { kind: 'num', type: 'number', ph: String(state.pb.cell ?? 8) })}</div></div>`;
}

function puzzleRow(p, i) {
  return `<div class="prow" data-i="${i}">
    <span class="grip" draggable="true" title="Drag to reorder" aria-hidden="true">⋮⋮</span>
    <input type="number" class="no" data-bind="puzzles.${i}.no" data-kind="num" value="${val(`puzzles.${i}.no`)}" aria-label="Puzzle number">
    <select data-bind="puzzles.${i}.type" data-kind="idnum" class="ptype" aria-label="Puzzle ${esc(p.no)} type">${typeOptions(p.type)}</select>
    <input class="size" data-bind="puzzles.${i}.size" value="${val(`puzzles.${i}.size`)}" placeholder="9x9" aria-label="Puzzle ${esc(p.no)} size">
    <input class="pts" data-bind="puzzles.${i}.pts" data-kind="pts" value="${val(`puzzles.${i}.pts`)}" placeholder="pts" title="A number, or x if not decided yet" aria-label="Puzzle ${esc(p.no)} points (a number, or x)">
    <button type="button" class="x" data-act="puz-del" data-i="${i}" title="Remove puzzle" aria-label="Remove puzzle ${esc(p.no)}">×</button>
  </div>`;
}

// x = points not assigned yet; then the total is x as well.
const total = () => (state.puzzles.some((p) => p.pts === 'x') ? 'x' : state.puzzles.reduce((s, p) => s + (+p.pts || 0), 0));

// ---------- extra pages ----------

function blockCard(b, i) {
  return `<div class="item" data-i="${i}">
    <div class="item-head"><span class="tid">${i + 1}</span><span class="tname">${esc(b.title || 'Untitled page')}</span>
      <button type="button" class="x" data-act="block-del" data-i="${i}" aria-label="Remove page">×</button></div>
    <div class="item-body"><div class="grid">
      ${field('Title', `blocks.${i}.title`, { ph: 'Errata' })}
      ${select('Place it after', `blocks.${i}.after`, [['cover', 'Cover'], ['glance', 'Puzzles and points'], ['rules', 'Rules'], ['puzzles', 'Puzzle types']])}
      ${area('Text', `blocks.${i}.md`, { rows: 4, hint: '**bold**, *italic*, lines starting with “- ” become bullets, [text](https://link)' })}
    </div></div></div>`;
}

// The contest link as typed; an old booklet's "{code}" link shows filled in (empty when there is no code).
function contestLink() {
  const l = state.links.submission || '';
  return l.includes('{code}') ? (state.contest.code ? l.replace('{code}', state.contest.code) : '') : l;
}

const seriesName = (c = state.contest) => c.seriesName || SERIES[c.series]?.name || '';

// ---------- sections ----------

const BOOK_SECS = [['contest', 'Contest'], ['types', 'Puzzle types'], ['puzzles', 'Puzzles'], ['page', 'Page']];
const secs = () => (isBook() ? BOOK_SECS : SECS);
const SECS = [['contest', 'Contest'], ['types', 'Puzzle types'], ['puzzles', 'Puzzles'], ['rules', 'Rules'], ['more', 'More']];
// Where each section shows up in the booklet, for the preview.
const SEC_PAGE = { contest: 'cover', types: 'puzzles', puzzles: 'glance', rules: 'rules', more: null };

function secOf(w) {
  if (/^Page:/.test(w) || (isBook() && /^Library /.test(w))) return 'page';
  if (/^Contest:|^Uploaded images/.test(w)) return 'contest';
  if (/^Puzzle |^A puzzle /.test(w)) return 'puzzles';
  if (/^Library /.test(w)) return 'more';
  return 'types';
}

function renderNav() {
  const count = { types: state.types.length, puzzles: state.puzzles.length };
  const bad = new Set(warnings.map(secOf));
  // On a phone "Puzzle types" shows as "Types", so all five fit.
  const label = (t) => t.startsWith('Puzzle ') ? `<span class="lg">Puzzle t</span><span class="sm">T</span>${t.slice(8)}` : t;
  $('secs').innerHTML = secs().map(([k, t]) => `<button type="button" role="tab" data-sec="${k}" aria-selected="${k === sec}" aria-label="${t}"><span>${label(t)}</span>${count[k] ? ` <em>${count[k]}</em>` : ''}${bad.has(k) ? '<span class="dot" title="Something to check here"></span>' : ''}</button>`).join('');
}

function setSec(k) {
  if (!secs().some(([s]) => s === k)) return;
  sec = k;
  renderForm();
  $('scroll').scrollTop = 0;
  if (SEC_PAGE[k] && !isBook()) { scrollPreviewTo = SEC_PAGE[k]; update(); }
}

function contestPane() {
  const c = state.contest;
  const known = Object.keys(SERIES);
  const seriesVal = c.seriesName ? 'other' : known.includes(c.series) ? c.series : c.series ? 'other' : '';   // '' = no series
  return `<div class="grid">
      ${field('Title', 'contest.title', { ph: 'Spring Sudoku Open', wide: true })}
      ${field('Authors', 'contest.authors', { kind: 'list', ph: 'Jane Doe, Arjun Rao', wide: true, hint: 'Separate names with commas.' })}
      ${field('Starts', 'contest.start', { type: 'date' })}
      ${field('Ends', 'contest.end', { type: 'date', min: c.start, hint: 'Same day or later than the start.' })}
      ${field('Duration (minutes)', 'contest.duration', { kind: 'num', type: 'number', ph: '60' })}
      ${seriesVal ? field('Episode', 'contest.ep', { kind: 'num', type: 'number', opt: true }) : '<span></span>'}
      <label class="f wide">${head('Contest link', { hint: 'Where solvers log in and submit answers. Any site. Shown on the cover and in the rules.' })}
        <input type="url" data-bind="links.submission" value="${esc(contestLink())}" placeholder="https://logicmastersindia.com/…"></label>
      ${field('Discussion thread', 'links.thread', { kind: 'idnum', ph: 'Link, or an LMI topic number', wide: true, opt: true })}
      ${area('Description', 'contest.description', { rows: 2, ph: 'One line about the contest', opt: true })}
    </div>
    <h3>Series and look</h3>
    <div class="grid">
      <label class="f">${head('Series', { hint: 'A series puts its logo or name on the cover and at the top of every page.' })}<select id="series">
        <option value=""${seriesVal === '' ? ' selected' : ''}>None</option>
        ${known.map((k) => `<option value="${k}"${seriesVal === k ? ' selected' : ''}>${esc(SERIES[k].name)}</option>`).join('')}
        <option value="other"${seriesVal === 'other' ? ' selected' : ''}>Other…</option></select></label>
      ${seriesVal === 'other' ? field('Series name', 'contest.seriesName', { ph: 'Name shown on the cover' }) : '<span></span>'}
      ${imageField('Logo', 'contest.logo', { max: 900, hint: 'Shown on the cover and at the top of every page. Paste an image link or upload a file. Empty = the series logo (or its name, for a series without one).' })}
      ${colorField('Heading colour', 'theme.heading', { hint: 'Page titles, section and puzzle headings, and the small labels. Default keeps them near-black.' })}
      <div class="wide">${check('Show “Presented by Logic Masters India” on the cover', 'contest.showOrganizer')}</div>
    </div>`;
}

function typesPane() {
  return `<p class="intro">One rule card per type. Pick one from the library, or make your own in Penpa.</p>
    <div id="types">${state.types.map(typeCard).join('') || '<p class="emptytxt">No puzzle types yet.</p>'}</div>
    <div class="adds"><button type="button" class="add" data-act="type-add" data-src="lib">+ Add from library</button>
      <button type="button" class="add" data-act="type-add" data-src="custom">+ Add custom type</button></div>`;
}

function puzzlesPane() {
  return `${isBook() ? '<p class="intro">Each grid is drawn from its own Penpa link. A link from any Penpa site works, as long as the puzzle after <b>&amp;p=</b> is complete.</p>' : ''}
    <p class="intro">Drag <span aria-hidden="true">⋮⋮</span> to reorder; numbers follow the order. Points not decided yet? Type <b>x</b>.</p>
    ${state.puzzles.length ? `<div class="phead"><span></span><span>#</span><span>Type</span><span>Size</span><span>Points</span><span></span></div>` : ''}
    <div id="puzzles">${state.puzzles.map(isBook() ? bookRow : puzzleRow).join('') || '<p class="emptytxt">No puzzles yet.</p>'}</div>
    <div class="adds"><button type="button" class="add" data-act="puz-add">+ Add puzzle</button>
      <span class="total">Total <b id="total">${total()}</b> points</span></div>
    ${isBook() ? (state.key ? `<div class="tobook"><button type="button" data-act="sync">Update from the instruction booklet…</button>
      <span class="muted small">Paste its Share link. You see every change first, and your Penpa links stay.</span></div>` : '')
      : state.key && readDraft('puzzles')?.key === state.key ? `<div class="tobook"><button type="button" data-act="to-book">Update the puzzle booklet →</button>
      <span class="muted small">Opens it and shows what changed here since the last update.</span></div>`
        : `<div class="tobook"><button type="button" data-act="to-book">Make the puzzle booklet →</button>
      <span class="muted small">Copies the contest, types, sizes and points. You only add each puzzle’s Penpa link.</span></div>`}`;
}

function rulesPane() {
  return `${seriesName() ? `<p class="intro">Filled in for ${esc(seriesName())}. Change these only if this contest is different.</p>` : ''}
    <h3>Scoring</h3>
    <div class="grid">
      ${field('Wrong-attempt ladder (%)', 'scoring.penalty', { kind: 'nums', wide: true, hint: 'What a puzzle can still score after 1, 2, 3… wrong attempts.' })}
      ${field('Bonus per minute saved', 'scoring.bonus.perMin', { kind: 'num', type: 'number', hint: '0 = no bonus.' })}
      ${area('Ranking', 'scoring.ranking', { kind: 'lines', rows: 2, hint: 'One rule per line.' })}
    </div>
    <h3>Solving</h3>
    <div class="grid">
      <div class="wide">${check('Paper solving allowed', 'participation.paper')}</div>
      <div class="wide">${check('Online solving (Penpa) allowed', 'participation.online')}</div>
      ${field('Allowed tools', 'participation.tools', { wide: true })}
      ${field('Puzzle booklet pages', 'contest.bookletPages', { kind: 'num', type: 'number', opt: true })}
      ${field('Qualifier text', 'contest.qualifier.text', { ph: 'What this contest counts for, e.g. team selection', wide: true, opt: true })}
      ${field('Qualifier link', 'contest.qualifier.link', { type: 'url', wide: true, opt: true })}
    </div>`;
}

function morePane() {
  return `<h3>Credits</h3>
    <div class="grid">
      ${listField('Testers', 'credits.testers', { ph: 'Tester name', add: 'Add tester' })}
      ${listField('Thanks', 'credits.thanks', { ph: 'Rohan Rao, for the logo', add: 'Add a thank-you line', opt: true })}
      <div class="wide">${check('Penpa-edit by opt-pan; Penpa+ by Swaroop Guggilam', 'credits.penpa')}</div>
      <div class="f wide">
        <div class="lock"> Booklet tool by Tushar Maheshwari · tushhr.github.io/instruction-booklet</div></div>
    </div>
    <h3>Extra pages</h3>
    <div id="blocks">${state.blocks.map(blockCard).join('')}</div>
    <div class="adds"><button type="button" class="add" data-act="block-add">+ Add a page (errata, welcome note…)</button></div>
    <h3>Version</h3>
    <div class="grid">
      ${field('Version', 'version.n', { kind: 'num', type: 'number' })}
      <span></span>
      ${area('What changed', 'version.changes', { kind: 'lines', rows: 2, hint: 'One change per line.' })}
    </div>
    <h3>Advanced</h3>
    <div class="grid">
    ${more('advanced', 'Paper size, other links, library versions', `
      ${select('Paper size', 'layout.paper', [['letter', 'Letter'], ['a4', 'A4']])}
      ${field('Example grid size (px)', 'layout.fit', { kind: 'num', type: 'number', hint: 'The longer side of every example grid, outside clues included. 96 px = 1 inch. Used only when the example cell size is 0.' })}
      ${field('Example cell size (mm)', 'layout.cell', { kind: 'num', type: 'number', hint: 'The printed size of one cell in every example grid. 0 = all grids are drawn equally big. A type can have its own size in the Puzzle types tab.' })}
      ${field('FAQ link', 'links.faq', { type: 'url', wide: true })}
      ${field('Registration link', 'links.register', { type: 'url', wide: true })}
      ${field('Online solving FAQ', 'links.onlineFaq', { type: 'url', wide: true })}
      ${field('Sudoku library version', 'lib.sudoku')}
      ${field('Puzzle library version', 'lib.puzzle')}
      <div class="f wide"><span>${tip('Do this before publishing, so the booklet never changes when the libraries change.')}</span>
        <button type="button" data-act="pin" style="align-self:flex-start">Pin libraries to their latest version</button></div>`)}
    </div>`;
}

function bookContestPane() {
  const c = state.contest, known = Object.keys(SERIES);
  const cur = c.seriesName ? 'other' : known.includes(c.series) ? c.series : c.series ? 'other' : '';
  return `<div class="grid">
      ${field('Title', 'contest.title', { ph: 'Classics 2027', wide: true })}
      <label class="f">${head('Series', { hint: 'Its logo is printed at the foot of every page.' })}<select id="series">
        <option value=""${cur === '' ? ' selected' : ''}>None</option>
        ${known.map((k) => `<option value="${k}"${cur === k ? ' selected' : ''}>${esc(SERIES[k].name)}</option>`).join('')}
        <option value="other"${cur === 'other' ? ' selected' : ''}>Other…</option></select></label>
      ${cur === 'other' ? field('Series name', 'contest.seriesName') : cur ? field('Episode', 'contest.ep', { kind: 'num', type: 'number', opt: true }) : '<span></span>'}
      ${field('Duration (minutes)', 'contest.duration', { kind: 'num', type: 'number', ph: '60', hint: 'Printed on the cover, if there is one.' })}
      ${imageField('Logo', 'contest.logo', { max: 900, hint: 'Empty = the series logo.' })}
      ${colorField('Heading colour', 'theme.heading')}
    </div>`;
}

function pagePane() {
  return `<h3>Size</h3>
    <div class="grid">
      ${select('Paper', 'pb.paper', [['a4', 'A4 (210 × 297 mm)'], ['letter', 'Letter (216 × 279 mm)'], ['a3', 'A3 (297 × 420 mm)'], ['custom', 'Custom…']])}
      ${field('Cell size (mm)', 'pb.cell', { kind: 'num', type: 'number', hint: 'The printed size of one cell, for every puzzle. A puzzle can have its own size in the Puzzles tab.' })}
      ${state.pb.paper === 'custom' ? field('Paper width (mm)', 'pb.w', { kind: 'num', type: 'number' }) + field('Paper height (mm)', 'pb.h', { kind: 'num', type: 'number' }) : ''}
    </div>
    <h3>What to print</h3>
    <div class="grid">
      <div class="wide">${check('Cover page with a name box and the points table', 'pb.cover')}</div>
      <div class="wide">${check('Rules', 'pb.rules')}</div>
      <div class="wide">${check('Answer key format', 'pb.keyFormat')}</div>
    </div>
    <h3>Library</h3>
    <div class="grid"><div class="f wide"><span>${tip('Do this before the contest, so the rules never change when the libraries change.')}</span>
      <button type="button" data-act="pin" style="align-self:flex-start">Pin libraries to their latest version</button></div></div>`;
}

const PANES = { page: pagePane, contest: contestPane, types: typesPane, puzzles: puzzlesPane, rules: rulesPane, more: morePane };

function renderForm() {
  const scroll = $('scroll').scrollTop;
  $('form').innerHTML = (sec === 'contest' && isBook() ? bookContestPane : PANES[sec])();
  document.body.classList.toggle('kind-puzzles', isBook());
  $('scroll').scrollTop = scroll;
  renderNav();
  renderHeader();
}

function renderHeader() {
  const c = state.contest;
  $('h-title').textContent = c.title || 'Untitled booklet';
  const s = seriesName();
  setMode(mode());
  $('h-series').textContent = (s ? `· ${s}${c.ep ? ' #' + c.ep : ''}` : '') + (isBook() ? ' · Puzzle booklet' : '');
}

// Puzzle type dropdowns and labels follow type names without redrawing the form (keeps focus).
function refreshTypeLabels() {
  document.querySelectorAll('#puzzles .ptype').forEach((s) => {
    const i = +s.closest('.prow').dataset.i;
    s.innerHTML = typeOptions(state.puzzles[i]?.type);
  });
  document.querySelectorAll('#types .item').forEach((el) => {
    const i = +el.dataset.i;
    el.querySelector('.tname').textContent = typeName(state.types[i], i);
  });
}

// ---------- form events ----------

function changed() {
  clearTimeout(timer);
  $('saved').textContent = 'Saving…';
  timer = setTimeout(update, 450);
}

function onInput(e) {
  const el = e.target;
  if (el.dataset.upload) { if (e.type === 'change') onUpload(el); return; }
  if (e.type === 'input' && el.matches('select, input[type=checkbox]')) return; // handled on change
  if (el.id === 'series') {
    if (el.value === 'other') { state.contest.series = 'other'; state.contest.seriesName ||= ''; }
    else { state.contest.series = el.value; state.contest.seriesName = null; }
    if (!el.value) state.contest.ep = null;
    renderForm(); changed(); return;
  }
  if (el.dataset.list) {
    const arr = getPath(state, el.dataset.list);
    arr[+el.dataset.idx] = el.value;
    changed(); return;
  }
  if (el.dataset.ac != null) { acShow(el); return; }
  const p = el.dataset.bind;
  if (!p) return;
  const tm = /^puzzles\.(\d+)\.type$/.exec(p);
  if (tm) {
    // The size follows the type's example size, unless it was changed by hand.
    const pz = state.puzzles[+tm[1]], oldEx = exampleSize(typeById(pz.type)), newEx = exampleSize(typeById(readInput(el)));
    if (newEx && (!pz.size || pz.size === oldEx)) {
      pz.size = newEx;
      el.closest('.prow').querySelector('.size').value = newEx;
    }
  }
  setPath(state, p, readInput(el));
  if (p === 'links.submission') delete state.contest.code;          // the link is typed in full now
  if (p === 'contest.start') { const en = $('form').querySelector('[data-bind="contest.end"]'); if (en) en.min = el.value; }
  if (p.startsWith('contest.qualifier.')) {
    const q = state.contest.qualifier;
    if (q && !q.text && !q.link) state.contest.qualifier = null;
  }
  if (p === 'pb.paper') renderForm();
  if (/^contest\.(title|ep|seriesName)$/.test(p)) renderHeader();
  if (/^types\.\d+\.(name|lib)$/.test(p) || /^puzzles\.\d+\.type$/.test(p)) refreshTypeLabels();
  if (/^puzzles\.\d+\.pts$/.test(p)) $('total').textContent = total();
  changed();
}

function nextTypeId() { return state.types.reduce((m, t, i) => Math.max(m, +typeId(t, i) || 0), 0) + 1; }

// Clicks inside the form that change the booklet.  Returns true when handled.
function formAction(act, b, e) {
  const i = +b.dataset.i;
  if (act === 'ins') {
    const ta = b.closest('label').querySelector('textarea');
    e.preventDefault();
    const s = ta.selectionStart ?? ta.value.length, en = ta.selectionEnd ?? s;
    ta.setRangeText(b.dataset.text, s, en, 'end');
    ta.focus();
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  if (act === 'type-toggle') {
    const card = b.closest('.item');
    const open = card.classList.toggle('shut') === false;
    typeOpen.set(b.dataset.id, open);
    return;
  }
  if (act === 'type-add') {
    const id = nextTypeId();
    state.types.push(b.dataset.src === 'lib' ? { id, lib: '' } : { id, name: '', rule: { text: '' }, penpa: '' });
    typeOpen.set(String(id), true);
    // a new type in a puzzle booklet is there for a puzzle: add that too
    if (isBook()) state.puzzles.push({ no: state.puzzles.reduce((m, p) => Math.max(m, +p.no || 0), 0) + 1, type: id });
    renderForm();
    const cards = document.querySelectorAll('#types .item');
    cards[cards.length - 1]?.querySelector('input')?.focus();
    changed(); return;
  }
  if (act === 'type-del') {
    const t = state.types[i], id = typeId(t, i);
    const used = state.puzzles.filter((p) => String(p.type) === String(id)).length;
    if (used) {
      ask(`Type ${id} is used by ${used} puzzle(s). Remove it anyway?`, { ok: 'Remove' }).then((yes) => {
        if (!yes) return;
        state.types.splice(i, 1); renderForm(); changed();
      });
      return;
    }
    state.types.splice(i, 1);
  }
  if (act === 'type-src') {
    const t = state.types[i];
    if (b.dataset.src === 'lib' && !('lib' in t)) { state.types[i] = { id: typeId(t, i), lib: '', ...(t.note ? { note: t.note } : {}), ...(t.cell ? { cell: t.cell } : {}) }; }
    if (b.dataset.src === 'custom' && 'lib' in t) {
      const { lib, ...rest } = t;
      state.types[i] = { ...rest, name: t.name || '', rule: { text: '' }, penpa: '' };
    }
  }
  if (act === 'puz-add') {
    const last = state.puzzles[state.puzzles.length - 1];
    const no = state.puzzles.reduce((m, p) => Math.max(m, +p.no || 0), 0) + 1;
    const lastType = state.types.length ? typeId(state.types[state.types.length - 1], state.types.length - 1) : undefined;
    const type = last?.type ?? lastType;
    state.puzzles.push({ no, type, size: exampleSize(typeById(type)) || last?.size || '9x9' });
    renderForm();
    const rows = document.querySelectorAll('#puzzles .prow');
    rows[rows.length - 1]?.querySelector('.ptype')?.focus();
    changed(); return;
  }
  if (act === 'puz-del') state.puzzles.splice(i, 1);
  if (act === 'block-add') state.blocks.push({ after: 'rules', title: '', md: '' });
  if (act === 'block-del') state.blocks.splice(i, 1);
  if (act === 'pin') { pin(b); return; }
  if (act === 'img-up') { b.nextElementSibling.click(); return; }
  if (act === 'img-del') setPath(state, b.dataset.path, undefined);
  if (act === 'color') setPath(state, b.dataset.path, b.dataset.val || undefined);
  if (act === 'li-add') {
    const p = b.dataset.list;
    if (!Array.isArray(getPath(state, p))) setPath(state, p, []);
    getPath(state, p).push('');
    renderForm();
    const boxes = document.querySelectorAll(`[data-list="${p}"][data-idx]`);
    boxes[boxes.length - 1]?.focus();
    return;
  }
  if (act === 'li-del') getPath(state, b.dataset.list).splice(+b.dataset.idx, 1);
  renderForm(); changed();
}

async function pin(btn) {
  btn.disabled = true; btn.textContent = 'Pinning…';
  try {
    state.lib = { puzzle: await latestCommit('puzzle'), sudoku: await latestCommit('sudoku') };
    renderForm(); changed();
  } catch (e) { messages('Could not pin: ' + e.message, null); btn.disabled = false; btn.textContent = 'Pin libraries to their latest version'; }
}

// Drag a puzzle row by its grip; numbers follow the new order.
let dragFrom = null;
function setupDrag() {
  const form = $('form');
  form.addEventListener('dragstart', (e) => {
    const grip = e.target.closest?.('.grip');
    if (!grip) return;
    const row = grip.closest('.prow');
    dragFrom = +row.dataset.i;
    row.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(dragFrom));
    e.dataTransfer.setDragImage(row, 20, 20);
  });
  form.addEventListener('dragover', (e) => {
    const row = e.target.closest?.('.prow');
    if (dragFrom == null || !row) return;
    e.preventDefault();
    const r = row.getBoundingClientRect();
    form.querySelectorAll('.prow').forEach((x) => x.classList.remove('drop-before', 'drop-after'));
    row.classList.add(e.clientY < r.top + r.height / 2 ? 'drop-before' : 'drop-after');
  });
  form.addEventListener('drop', (e) => {
    const row = e.target.closest?.('.prow');
    if (dragFrom == null || !row) return;
    e.preventDefault();
    let to = +row.dataset.i + (row.classList.contains('drop-after') ? 1 : 0);
    if (to > dragFrom) to--;
    const start = Math.min(...state.puzzles.map((p) => +p.no || Infinity));
    const [moved] = state.puzzles.splice(dragFrom, 1);
    state.puzzles.splice(to, 0, moved);
    const first = Number.isFinite(start) ? start : 1;
    state.puzzles.forEach((p, k) => (p.no = first + k));
    dragFrom = null;
    renderForm(); changed();
  });
  form.addEventListener('dragend', () => {
    dragFrom = null;
    form.querySelectorAll('.prow').forEach((x) => x.classList.remove('dragging', 'drop-before', 'drop-after'));
  });
}

// ---------- preview, link, checks ----------

function messages(err, warns) {
  const sum = $('msgsum');
  if (warns) {
    warnings = warns;
    renderNav();
    // Type cards show their own problems; redraw them unless the user is typing in one.
    if (sec === 'types' && !$('form').contains(document.activeElement)) renderForm();
  }
  if (err) { sum.textContent = '⚠ ' + err.slice(0, 80); sum.className = 'err'; }
  else if (warns) {
    sum.textContent = warns.length ? `⚠ ${warns.length} thing${warns.length === 1 ? '' : 's'} to check` : '✓ No problems found';
    sum.className = warns.length ? 'err' : 'ok';
  }
  $('checks').classList.toggle('bad', !!(err || warnings.length));
  let html = '';
  if (err) html += `<p class="err">${esc(err)}</p>`;
  if (warns) html += warns.length
    ? `<ul>${warns.map((w) => `<li>${esc(w)}<button type="button" data-act="goto" data-sec="${secOf(w)}">Go to it</button></li>`).join('')}</ul>`
    : '<p class="ok">No problems found.</p>';
  $('msgs').innerHTML = html;
}

const mode = () => $('right').querySelector('[data-mode="print"]').getAttribute('aria-pressed') === 'true' ? 'print' : 'view';
const viewerUrl = (params) => new URL('./' + hashOf(params), location.href).href;

async function update(push = false) {
  if (!isBook()) ensureIds(state);                   // before saving and sharing
  const data = toData();
  if (!isBlank(data)) { const k = KEYS[state.kind]; localStorage.setItem(k, JSON.stringify(data)); localStorage.setItem(k + '-at', String(Date.now())); }
  const d = await encode(isBook() ? { ...data, base: undefined } : data);   // the preview does not need it
  lastD = d;
  $('saved').textContent = '✓ Saved';
  // A puzzle booklet is never put in the address: that would be a link to the contest puzzles.
  history[push ? 'pushState' : 'replaceState'](null, '', isBook() ? location.pathname + location.search : hashOf({ d }));
  const params = { d, mode: mode() === 'print' ? 'print' : null, s: scrollPreviewTo, embed: 1 };
  scrollPreviewTo = null;
  if (d !== lastEncoded || !$('preview').src) { $('msgsum').textContent = 'Updating preview…'; $('msgsum').className = 'muted'; }
  lastEncoded = d;
  // Same frame: change only the hash, so Penpa stays loaded and drawn puzzles are reused.
  const f = $('preview');
  if (f.contentWindow && f.src && f.contentWindow.location.pathname.endsWith('index.html')) f.contentWindow.location.hash = hashOf(params);
  else f.src = 'index.html' + hashOf(params);
}

function setState(raw, push = false) {
  state = withDefaults(structuredClone(raw || {}));
  typeOpen.clear(); moreOpen.clear(); warnings = [];
  sec = 'contest';
  scrollPreviewTo = 'cover';
  showApp();
  renderForm();
  $('scroll').scrollTop = 0;
  update(push);
}

window.addEventListener('message', (e) => {
  if (e.source === $('preview').contentWindow && e.data?.type === 'instruction-booklet:ready') { shownD = e.data.d; messages(null, e.data.warnings); }
});

// ---------- library list (searchable) ----------

// jsDelivr keeps "@main" on an old commit for hours (sometimes days), so an entry just added to a library
// would not show up.  The list is read at the library's newest commit instead (from GitHub), and picking an
// entry moves the booklet's library version to that commit when its own version does not have the entry yet.
const LATEST = {};                                   // lib -> newest commit, once known
const newest = (lib) => (LATEST[lib] ??= latestCommit(lib).catch(() => null));

async function loadLibraryList() {
  const out = [];
  await Promise.all(Object.entries(REPOS).map(async ([lib, repo]) => {
    try {
      const ref = (await newest(lib)) || state.lib?.[lib] || 'main';
      const r = await fetch(`https://data.jsdelivr.com/v1/packages/gh/${repo}@${ref}?structure=flat`);
      const j = await r.json();
      const slugs = new Set(j.files.map((f) => /^\/puzzles\/([^/]+)\/meta\.json$/.exec(f.name)?.[1]).filter(Boolean));
      for (const s of slugs) { const m = /(\d+x\d+)$/.exec(s); out.push([`${lib}:${s}`, `${humanize(s)}${m ? ' · ' + m[1] : ''} · ${lib}`]); }
    } catch { /* the field still accepts a typed reference */ }
  }));
  out.sort((a, b) => a[1].localeCompare(b[1]));
  LIB = out.map(([value, label]) => {
    const slug = value.split(':')[1];
    return { value, label, name: humanize(slug), hay: (slug.replace(/-/g, ' ') + ' ' + label + ' ' + value).toLowerCase() };
  });
  refreshTypeLabels();
}

// After a library entry is chosen: make sure the booklet's library version has it.
async function ensureInLibrary(ref) {
  const m = /^(puzzle|sudoku):([a-z0-9-]+)$/.exec(ref || '');
  if (!m) return;
  const [, lib, slug] = m;
  const cur = state.lib?.[lib] || 'main';
  const has = cur !== 'main' && await fetch(`${baseUrl(lib, cur)}puzzles/${slug}/meta.json`, { method: 'HEAD' }).then((r) => r.ok, () => false);
  if (has) return;
  const sha = await newest(lib);
  if (!sha || sha === cur) return;
  state.lib = { ...state.lib, [lib]: sha };
  renderForm(); changed();
}

// ---------- library search: suggestions only while typing ----------

let LIB = [];
function acMatches(q) {
  const words = q.toLowerCase().split(/[\s:-]+/).filter(Boolean);
  if (!words.length) return [];
  const hits = LIB.filter((x) => words.every((w) => x.hay.includes(w)));
  const first = words[0];
  hits.sort((a, b) => (b.name.toLowerCase().startsWith(first) - a.name.toLowerCase().startsWith(first)) || a.label.localeCompare(b.label));
  return hits.slice(0, 12);
}

function acShow(input) {
  const ul = input.parentElement.querySelector('.ac-list');
  const hits = acMatches(input.value);
  const typed = input.value.trim();
  ul.innerHTML = hits.length
    ? hits.map((x, k) => `<li role="option" data-v="${esc(x.value)}"${k === 0 ? ' class="on"' : ''}><b>${esc(x.name)}</b> <span>${esc(x.label.split(' · ').slice(1).join(' · '))}</span></li>`).join('')
    : (typed ? `<li class="none">${LIB.length ? 'Nothing matches' : 'Loading the library list…'}</li>` : '');
  ul.hidden = !ul.innerHTML;
  input.setAttribute('aria-expanded', String(!ul.hidden));
}

function acPick(input, value) {
  const i = +input.dataset.ac;
  input.value = value;
  state.types[i].lib = value;
  if (isBook()) for (const p of state.puzzles) if (String(p.type) === String(typeId(state.types[i], i)) && !p.size) p.size = exampleSize(state.types[i]);
  acHide(input);
  renderForm();
  changed();
  ensureInLibrary(value);
}

function acHide(input) {
  const ul = input.parentElement.querySelector('.ac-list');
  ul.hidden = true;
  input.setAttribute('aria-expanded', 'false');
}

// ---------- start screen ----------

const CARD_SUB = { SM: 'Episode', PR: 'Episode', IPC: 'Championship round', ISC: 'Championship round', monthly: 'LMI monthly contest', blank: 'Any contest, no LMI branding' };

function renderCards() {
  $('cards').innerHTML = cardsHtml('');
  $('book-cards').innerHTML = cardsHtml('puzzles');
}

function cardsHtml(kind) {
  return Object.keys(TEMPLATES).filter((k) => k !== 'blank').concat('blank').map((k) => {
    if (k === 'blank') return `<button type="button" class="card blank" data-act="template" data-kind-of="${kind}" data-t="blank"><div class="logo">+</div><b>Blank</b><span>${CARD_SUB.blank}</span></button>`;
    const s = SERIES[k] || {};
    const logo = s.logo || (k === 'monthly' ? ORGANIZER.fullLogo : '');
    return `<button type="button" class="card" data-act="template" data-kind-of="${kind}" data-t="${k}">
      <div class="logo">${logo ? `<img src="${esc(logo)}" alt="">` : esc(s.name || k)}</div>
      <b>${esc(s.name || TEMPLATES[k].label)}</b><span>${esc(CARD_SUB[k] || '')}</span></button>`;
  }).join('');
}

function ago(t) {
  if (!t) return '';                 // drafts saved before the time was kept
  const m = Math.round((Date.now() - t) / 60000);
  if (!(m >= 0)) return '';
  if (m < 2) return 'just now';
  if (m < 60) return `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}

function readDraft(kind) {
  try { const d = JSON.parse(localStorage.getItem(KEYS[kind]) || 'null'); return d && !isBlank(d) ? d : null; } catch { return null; }
}

function showStart() {
  $('resumes').innerHTML = Object.keys(KEYS).map((kind) => {
    const draft = readDraft(kind);
    if (!draft) return '';
    const s = draft.contest?.seriesName || SERIES[draft.contest?.series ?? DEFAULTS.contest.series]?.name;
    const meta = [kind === 'puzzles' ? 'Puzzle booklet' : 'Instruction booklet', s, ago(+localStorage.getItem(KEYS[kind] + '-at'))].filter(Boolean).join(' · ');
    return `<div class="resume"><div>Continue <b>${esc(draft.contest?.title ? `“${draft.contest.title}”` : 'your last booklet')}</b> <span class="muted">· ${esc(meta)}</span></div>
      <button type="button" class="primary" data-act="resume" data-kind-of="${kind}">Continue</button></div>`;
  }).join('');
  $('app').hidden = true;
  $('start').hidden = false;
  document.title = 'Instruction Booklet · Editor';
  window.scrollTo(0, 0);
}

function showApp() {
  $('start').hidden = true;
  $('app').hidden = false;
}

// Starting over replaces the booklet in this browser: say so when there is one.
async function okToReplace(what, kind = '') {
  if (kind === 'puzzles') {
    // no link to come back with, so ask from the start screen too
    const old = readDraft('puzzles');
    if (!old) return true;
    return ask(`${what}?\n\nYour last puzzle booklet${old.contest?.title ? ` (“${old.contest.title}”)` : ''}, with its puzzle links, will be replaced in this browser and cannot be brought back. To keep it, open it and use File → Save file first.`, { ok: 'Start new' });
  }
  if (isBook()) return true;                        // the puzzle booklet keeps its own place
  const cur = toData();
  if ($('app').hidden || isBlank(cur)) return true;
  const name = cur.contest?.title ? `“${cur.contest.title}”` : 'the current booklet';
  return ask(`${what}?\n\n${name} will be replaced in this browser. Copy its link first if you want to come back to it.`, { ok: 'Start new' });
}

async function pickTemplate(k, kind = '') {
  const t = TEMPLATES[k];
  if (!t) return;
  if (!(await okToReplace(`Start a new ${k === 'blank' ? 'blank' : t.label} ${kind ? 'puzzle booklet' : 'instruction booklet'}`, kind))) return;
  setState(kind ? puzzleTemplate(k) : structuredClone(t.data), true);
}

// The puzzle booklet of this contest.  The instruction booklet stays as it is, in its own place.  When this browser
// already has the puzzle booklet with the same key, that one is updated instead.
async function makeBook() {
  if (isBook()) return;
  clearTimeout(timer);
  await update();                                    // the latest typing too, before leaving it
  const ib = toData(), old = readDraft('puzzles');
  if (old?.key === ib.key) { setState(old, true); setSec('puzzles'); await syncWith(ib); return; }
  if (!(await okToReplace('Make the puzzle booklet from this instruction booklet', 'puzzles'))) return;
  setState(bookFromInstructions(ib), true);
  setSec('puzzles');
}

// Asks for an instruction booklet link and reads it.  Null when cancelled or unreadable (already said).
async function readLink(msg, ok) {
  const link = await ask(msg, { ok, input: true, placeholder: 'https://…/instruction-booklet/#d=…' });
  if (!link) return null;
  try {
    const h = readHash(link.slice(link.indexOf('#')));
    if (!h.d) throw new Error('there is no #d= part in it');
    const data = await decode(h.d);
    if (data.kind === 'puzzles') throw new Error('puzzle booklets are not opened from links');
    return data;
  } catch (e) {
    await ask('Could not read that link: ' + e.message, { ok: 'OK' });
    return null;
  }
}

async function openLink() {
  const data = await readLink('Paste a booklet link (…#d=…)', 'Open');
  if (data && await okToReplace('Open this booklet')) setState(data, true);
}

async function newContest() {
  if (isBook()) return;
  const ok = await ask('Start a new contest from this booklet?\n\nEverything is copied, but it is no longer connected to the old puzzle booklet. This replaces the current booklet in this browser: copy its Share link first if you want to come back to it.', { ok: 'Start new' });
  if (ok) setState(asNewContest(toData()), true);
}

// ---------- puzzle booklet: update from the instruction booklet ----------

async function syncFromLink() {
  if (!isBook()) return;
  const ib = await readLink('Paste the Share link of the instruction booklet', 'Compare');
  if (ib) await syncWith(ib);
}

async function syncWith(ib) {
  let r;
  try { r = compare(toData(), ib); } catch (e) { await ask(e.message, { ok: 'OK' }); return; }
  const some = r.items.some((i) => i.state !== 'kept');
  const choices = some ? await askChanges(r.items) : {};
  if (!choices) return;
  state = withDefaults(r.finish(choices));
  renderForm();
  await update();
  if (!some) await ask('This puzzle booklet is up to date with the instruction booklet.', { ok: 'OK' });
}

// Shows every change; resolves to { id: 'ib' | 'pb' } for the conflicts, or null when cancelled.
function askChanges(items) {
  const d = $('sync'), of = (s) => items.filter((i) => i.state === s);
  const note = (i) => (i.note ? `<p class="note">⚠ ${esc(i.note)}</p>` : '');
  const list = (title, sub, xs, row) => (xs.length ? `<section><h3>${title} (${xs.length})</h3><p class="muted small">${sub}</p>${xs.map(row).join('')}</section>` : '');
  $('sync-list').innerHTML =
    list('Conflicts: choose one for each', 'These are different in the two booklets.', of('conflict'), (i) => `<fieldset><legend>${esc(i.label)}</legend>
      <label><input type="radio" name="c${i.id}" value="ib" required><span><b>Instruction booklet</b> ${esc(i.ib)}</span></label>
      <label><input type="radio" name="c${i.id}" value="pb"><span><b>Puzzle booklet</b> ${esc(i.pb)}</span></label>${note(i)}</fieldset>`)
    + list('Will be updated', 'Changed only in the instruction booklet.', of('update'), (i) => `<div class="chg"><b>${esc(i.label)}</b><div>${i.pb ? `<del>${esc(i.pb)}</del> → ` : ''}<ins>${esc(i.ib)}</ins></div>${note(i)}</div>`)
    + list('Stays as it is here', 'Changed only in this puzzle booklet.', of('kept'), (i) => `<div class="chg"><b>${esc(i.label)}</b><div>${esc(i.pb)} <span class="muted">(instruction booklet: ${esc(i.ib)})</span></div></div>`);
  d.returnValue = '';
  d.showModal();
  $('sync-list').scrollTop = 0;
  return new Promise((res) => d.addEventListener('close', () => {
    if (d.returnValue !== 'ok') { res(null); return; }
    res(Object.fromEntries(of('conflict').map((i) => [i.id, d.querySelector(`[name="c${i.id}"]:checked`)?.value])));
  }, { once: true }));
}

// ---------- puzzle booklet: file ----------

const fileName = () => (state.contest.title || 'puzzle-booklet').replace(/[^\p{L}\p{N}\- ]+/gu, '').trim().replace(/\s+/g, '-') || 'puzzle-booklet';

function download(blob, name) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

function saveFile() {
  if (isBook()) download(new Blob([JSON.stringify(toData(), null, 1)], { type: 'application/json' }), `${fileName()}.puzzles.json`);
}

async function openFile(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
    if (data?.kind !== 'puzzles' || ![data.types ?? [], data.puzzles ?? []].every((x) => Array.isArray(x) && x.every(isObj))) throw new Error('it is not a saved puzzle booklet');
    migrate(data);
  } catch (e) { await ask('Could not open that file: ' + (e instanceof SyntaxError ? 'it is not a saved puzzle booklet' : e.message), { ok: 'OK' }); return; }
  if (!(await okToReplace('Open this puzzle booklet', 'puzzles'))) return;
  setState(data, true);
  setSec('puzzles');
}
$('book-file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) openFile(f); });

// ---------- header, menus, footer, credits ----------

function closeMenus() {
  document.querySelectorAll('.menu ul').forEach((u) => (u.hidden = true));
  document.querySelectorAll('[data-menu]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
}

function setMode(m) {
  $('right').querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
  $('pexp').textContent = m === 'print' || isBook() ? 'The PDF as it prints: real pages' : 'What people see when they open the link';
}

// ---------- puzzle booklet PDF ----------

// A password nobody can guess and everybody can type: 4 groups of 4, without look-alike letters (79 bits).
function strongPassword() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789', out = [];
  while (out.length < 16) { const b = crypto.getRandomValues(new Uint8Array(1))[0]; if (b < 248) out.push(abc[b % 31]); }
  return out.join('').replace(/(.{4})(?=.)/g, '$1-');
}

function askPassword() {
  const d = $('pdfask'), f = $('pdf-pw');
  f.value = ''; $('pdf-err').textContent = '';
  $('pdf-warn').textContent = warnings.some((w) => /^Puzzle .*(link|Penpa)/.test(w) && !/also holds a solution|looks like/.test(w)) ? 'Some puzzles have no grid yet. See “things to check”.' : '';
  d.returnValue = '';
  d.showModal(); f.focus();
  return new Promise((res) => d.addEventListener('close', () => {
    res(d.returnValue === 'lock' ? { password: f.value } : d.returnValue === 'open' ? { password: '' } : null);
    f.value = '';                                    // not kept anywhere
  }, { once: true }));
}
$('pdf-make').addEventListener('click', () => { $('pdf-pw').value = strongPassword(); $('pdf-err').textContent = 'Copy it now. It is not saved anywhere.'; });
$('pdf-form').addEventListener('submit', (e) => {
  if (e.submitter?.value !== 'lock') return;
  if ($('pdf-pw').value.length >= 8) return;
  e.preventDefault();
  $('pdf-err').textContent = 'Use at least 8 characters. A short password can be guessed.';
});

let making = false;
async function bookPdf() {
  if (making) return;
  const got = await askPassword();
  if (!got) return;
  making = true;
  const btns = [...document.querySelectorAll('[data-act="pb-pdf"]')];
  const say = (t) => btns.forEach((b) => { b.textContent = t; b.disabled = t !== 'Download PDF'; });
  try {
    say('Preparing…');
    clearTimeout(timer);
    await update();                                  // the latest typing too
    for (let t = 0; shownD !== lastD; t++) { if (t > 900) throw new Error('the preview is still drawing. Try again when it is done.'); await new Promise((r) => setTimeout(r, 100)); }
    const win = $('preview').contentWindow, root = win.document.getElementById('booklet');
    if (!got.password) { win.focus(); win.print(); return; }
    const bytes = await sheetsToPdf(root, paperSize(state.pb), { password: got.password, onProgress: (i, n) => say(`Page ${i} / ${n}…`) });
    download(new Blob([bytes], { type: 'application/pdf' }), `${fileName()}.pdf`);
  } catch (e) { await ask('Could not make the PDF: ' + e.message, { ok: 'OK' }); }
  finally { got.password = ''; making = false; say('Download PDF'); }
}

async function copyLink() {
  if (isBook()) return;
  const link = viewerUrl({ d: lastD });
  try { await navigator.clipboard.writeText(link); }
  catch { await ask('Copy this link:\n\n' + link, { ok: 'Done' }); return; }
  document.querySelectorAll('[data-act="copy"]').forEach((b) => {
    b.textContent = 'Link copied ✓';
    setTimeout(() => (b.textContent = 'Share link'), 1500);
  });
}

const FOOTER = `<footer class="site">
  <span>Made by Tushar Maheshwari. Free to use with credit. Code under the MIT License.</span>
  <nav aria-label="Project">
    <a href="#" data-act="about">Credits and license</a>
    <a href="https://tushhr.github.io/sudoku" target="_blank" rel="noopener">Sudoku variants</a>
    <a href="https://tushhr.github.io/puzzle" target="_blank" rel="noopener">Puzzle variants</a>
    <a href="https://github.com/tushhr/instruction-booklet" target="_blank" rel="noopener">GitHub</a>
  </nav>
</footer>`;

function about(open) {
  $('about').classList.toggle('open', open);
  $('scrim').classList.toggle('open', open);
  if (open) { $('about').scrollTop = 0; $('about').querySelector('button').focus(); }
}

// One click handler for the whole page.
document.addEventListener('click', (e) => {
  // ⓘ inside a <label>: show the help, don't jump into the field.
  const t = e.target.closest('.tip');
  if (t) { e.preventDefault(); t.focus(); return; }

  const m = e.target.closest('[data-menu]');
  if (m) {
    const ul = $('menu-' + m.dataset.menu), was = ul.hidden;
    closeMenus();
    ul.hidden = !was;
    m.setAttribute('aria-expanded', String(was));
    return;
  }
  if (!e.target.closest('.menu ul')) closeMenus();

  const s = e.target.closest('[data-sec]');
  if (s && s.closest('#secs')) { setSec(s.dataset.sec); return; }
  const md = e.target.closest('[data-mode]');
  if (md) { setMode(md.dataset.mode); update(); return; }

  const b = e.target.closest('[data-act]');
  if (!b) return;                   // (the × on a type card is closer than its clickable head, so it wins)
  const act = b.dataset.act;
  closeMenus();
  switch (act) {
    case 'template': pickTemplate(b.dataset.t, b.dataset.kindOf); return;
    case 'resume': { const d = readDraft(b.dataset.kindOf); if (d) setState(d, true); return; }
    case 'pb-pdf': bookPdf(); return;
    case 'open-link': openLink(); return;
    case 'to-start': showStart(); return;
    case 'new-blank': pickTemplate('blank', isBook() ? 'puzzles' : ''); return;
    case 'to-book': makeBook(); return;
    case 'new-contest': newContest(); return;
    case 'sync': syncFromLink(); return;
    case 'book-save': saveFile(); return;
    case 'book-open': $('book-file').click(); return;
    case 'copy': copyLink(); return;
    case 'dl-pdf': window.open(viewerUrl({ d: lastD, mode: 'print', get: 'pdf' }), '_blank', 'noopener'); return;
    case 'dl-docx': window.open(viewerUrl({ d: lastD, mode: 'print', get: 'docx' }), '_blank', 'noopener'); return;
    case 'pv-open': document.body.classList.add('pv-open'); return;
    case 'pv-close': document.body.classList.remove('pv-open'); return;
    case 'about': e.preventDefault(); about(true); return;
    case 'about-close': about(false); return;
    case 'goto':
      document.body.classList.remove('pv-open');
      $('checks').classList.remove('open');
      setSec(b.dataset.sec); return;
  }
  if ($('form').contains(b)) formAction(act, b, e);
});

$('scrim').addEventListener('click', () => about(false));
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if ($('about').classList.contains('open')) about(false);
  else if (document.body.classList.contains('pv-open')) document.body.classList.remove('pv-open');
  else closeMenus();
});

$('form').addEventListener('input', onInput);
$('form').addEventListener('change', (e) => {
  if (e.target.matches('select, input[type=checkbox], input[type=date], input[type=file]')) onInput(e);
  if (e.target.matches('input[type=color]')) renderForm();   // mark the matching ready colour, if any
});
$('form').addEventListener('toggle', (e) => {
  const k = e.target.dataset?.more;
  if (k) e.target.open ? moreOpen.add(k) : moreOpen.delete(k);
}, true);
setupDrag();

$('form').addEventListener('keydown', (e) => {
  const input = e.target;
  if (input.dataset?.ac == null) return;
  const ul = input.parentElement.querySelector('.ac-list');
  const items = [...ul.querySelectorAll('li[data-v]')];
  const at = items.findIndex((x) => x.classList.contains('on'));
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (ul.hidden) { acShow(input); return; }
    e.preventDefault();
    const n = items.length ? (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length : -1;
    items.forEach((x, k) => x.classList.toggle('on', k === n));
    items[n]?.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (!ul.hidden && items[at]) acPick(input, items[at].dataset.v);
  } else if (e.key === 'Escape') acHide(input);
});
$('form').addEventListener('mousedown', (e) => {
  const li = e.target.closest('.ac-list li[data-v]');
  if (!li) return;
  e.preventDefault();
  acPick(li.closest('.ac').querySelector('input'), li.dataset.v);
});
$('form').addEventListener('focusout', (e) => {
  const input = e.target;
  if (input.dataset?.ac == null) return;
  acHide(input);
  // A full reference typed by hand ("sudoku:classic-sudoku-6x6") is accepted too.
  const v = input.value.trim(), t = state.types[+input.dataset.ac];
  if (t && v !== (t.lib || '') && /^(puzzle|sudoku):[a-z0-9-]+$/.test(v)) { t.lib = v; refreshTypeLabels(); changed(); ensureInLibrary(v); }
});
$('checkbar').addEventListener('click', () => {
  const open = $('checks').classList.toggle('open');
  $('checkbar').setAttribute('aria-expanded', String(open));
});

// ---------- start ----------
// A link with data opens that booklet.  Plain /edit shows the start screen: continue, or a template.

(async () => {
  document.querySelectorAll('[data-footer]').forEach((el) => (el.outerHTML = FOOTER));
  renderCards();
  setMode('view');
  const h = readHash();
  if (h.d) {
    try {
      const data = await decode(h.d);
      if (data.kind === 'puzzles') throw new Error('puzzle booklets are not opened from links');
      setState(data);
    }
    catch (e) { showStart(); await ask('This link could not be read: ' + e.message, { ok: 'OK' }); }
  } else showStart();
  loadLibraryList();
})();
