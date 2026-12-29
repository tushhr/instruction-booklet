// Every value has a default; the URL only needs what differs.  Objects merge, arrays replace.

// Logos live in assets/logos/ (paths are relative to index.html / edit.html).
// logo: the series logo.  mark: true when the logo is a symbol only, so the name is printed next to it.
// words: the two-tone wordmark drawn when there is no logo image.
const LOGOS = 'assets/logos/';
export const SERIES = {
  SM: { name: 'Sudoku Mahabharat', words: ['Sudoku', 'Mahabharat'], logo: LOGOS + 'sm.svg', library: 'sudoku' },
  PR: { name: 'Puzzle Ramayan', words: ['Puzzle', 'Ramayan'], logo: LOGOS + 'pr.svg', library: 'puzzle' },
  IPC: { name: 'Indian Puzzle Championship', logo: LOGOS + 'ipc.svg', mark: true, library: 'puzzle' },
  ISC: { name: 'Indian Sudoku Championship', logo: LOGOS + 'isc.svg', mark: true, library: 'sudoku' },
  monthly: { name: 'Monthly contest', logo: null, library: 'puzzle' }
};

export const ORGANIZER = { name: 'Logic Masters India', logo: LOGOS + 'lmi-mark.svg', fullLogo: LOGOS + 'lmi.svg' };

export const DEFAULTS = {
  v: 1,
  kind: 'instructions',                             // or 'puzzles': the puzzle booklet (puzzlebook.js)
  lib: { puzzle: 'main', sudoku: 'main' },          // library commits; pin them before publishing
  contest: {
    series: 'SM', seriesName: null, ep: null, title: '', authors: [],
    start: '', end: '', code: '', duration: 60,
    description: '', qualifier: null, bookletPages: null,
    logo: '',                                         // image link; empty = the series wordmark
    showOrganizer: true                               // "Presented by Logic Masters India" on the cover
  },
  links: {
    submission: 'https://logicmastersindia.com/live?contest={code}',
    thread: '',                                       // a number (LMI topic id) or a full link
    faq: 'https://logicmastersindia.com/t/?tid=2773',
    register: 'https://logicmastersindia.com/register.asp',
    onlineFaq: 'https://logicmastersindia.com/live/faq-online-solving.asp'
  },
  scoring: {
    penalty: [90, 70, 40, 0],                         // % a puzzle can still score after 1, 2, 3 … wrong attempts
    bonus: { perMin: 1, when: 'all-correct' },        // perMin 0 = no bonus
    ranking: ['Most total points', 'Earliest final submission, to the second (wrong submissions ignored)']
  },
  participation: {
    paper: true, online: true,
    tools: 'pens, eraser, blank or graph paper, ruler, scissors, tape'
  },
  keys: { separator: ',' },                           // between the A and B parts of a key
  credits: {
    testers: [], thanks: [],
    penpa: true,                                      // "Penpa-edit by opt-pan, Penpa+ by Swaroop Guggilam"
    automation: true                                  // unused: the booklet-tool line is always shown
  },
  version: { n: 1, changes: [] },
  layout: {
    fit: 204,                                         // px: the longer side of every example grid, outside clues included
    cell: null,                                       // mm: one cell of every example, instead of fit; a type may have its own
    paper: 'letter',
    sizeInTitle: false                                // old global default; each type now has its own sizeInTitle
  },
  // Puzzle booklet only.  paper: a4, letter, a3 or custom (w x h mm).  cell: mm; a puzzle may have its own.
  pb: { paper: 'a4', w: 210, h: 297, cell: 10, cover: false, rules: true, keyFormat: true },
  theme: { heading: '' },                             // heading colour (#rrggbb); empty = the usual near-black
  types: [],
  puzzles: [],
  blocks: []
};

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);

export function merge(base, over) {
  if (!isObj(base) || !isObj(over)) return over === undefined ? base : over;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = isObj(base[k]) && isObj(v) ? merge(base[k], v) : v;
  return out;
}

export const withDefaults = (d) => merge(structuredClone(DEFAULTS), d || {});

// Starting points for the editor, one per series ("New from template").  Each is a small booklet with library
// types, so the preview shows real rules, examples and answer keys straight away.  Nothing the setter must
// write (title, authors, dates, link, description) is filled in: the form shows examples as placeholders.
const SM_TEMPLATE = {
  v: 1,
  contest: {
    series: 'SM', ep: 1, duration: 60
  },
  types: [
    { id: 1, lib: 'sudoku:classic-sudoku-6x6' },
    { id: 2, lib: 'sudoku:no-touch-sudoku-6x6' },
    { id: 3, name: '', rule: { text: '' }, penpa: '' }
  ],
  puzzles: [
    { no: 1, type: 1, size: '6x6', pts: 5 },
    { no: 2, type: 1, size: '9x9', pts: 15 },
    { no: 3, type: 2, size: '9x9', pts: 30 },
    { no: 4, type: 3, size: '9x9', pts: 50 }
  ]
};

const PR_TEMPLATE = {
  v: 1,
  contest: {
    series: 'PR', ep: 1, duration: 60
  },
  types: [
    { id: 1, lib: 'puzzle:akari-6x6' },
    { id: 2, lib: 'puzzle:skyscrapers-6x6' },
    { id: 3, lib: 'puzzle:tapa-6x6' },
    { id: 4, lib: 'puzzle:star-battle-6x6' }
  ],
  puzzles: [
    { no: 1, type: 1, size: '8x8', pts: 10 },
    { no: 2, type: 2, size: '6x6', pts: 15 },
    { no: 3, type: 3, size: '10x10', pts: 25 },
    { no: 4, type: 4, size: '10x10', pts: 35 }
  ]
};

const IPC_TEMPLATE = {
  v: 1,
  contest: {
    series: 'IPC', duration: 120
  },
  types: [
    { id: 1, lib: 'puzzle:akari-6x6' },
    { id: 2, lib: 'puzzle:battleships-6x6' },
    { id: 3, lib: 'puzzle:fillomino-6x6' },
    { id: 4, lib: 'puzzle:kakuro-6x6' },
    { id: 5, lib: 'puzzle:nurikabe-6x6' },
    { id: 6, lib: 'puzzle:star-battle-6x6' },
    { id: 7, lib: 'puzzle:slitherlink-6x6' },
    { id: 8, lib: 'puzzle:yajilin-6x6' }
  ],
  puzzles: [
    { no: 1, type: 1, size: '10x10', pts: 10 },
    { no: 2, type: 2, size: '8x8', pts: 15 },
    { no: 3, type: 3, size: '10x10', pts: 20 },
    { no: 4, type: 4, size: '8x8', pts: 25 },
    { no: 5, type: 5, size: '10x10', pts: 25 },
    { no: 6, type: 6, size: '10x10', pts: 35 },
    { no: 7, type: 7, size: '10x10', pts: 40 },
    { no: 8, type: 8, size: '10x10', pts: 50 }
  ]
};

const ISC_TEMPLATE = {
  v: 1,
  contest: {
    series: 'ISC', duration: 120
  },
  types: [
    { id: 1, lib: 'sudoku:classic-sudoku-9x9' },
    { id: 2, lib: 'sudoku:diagonal-sudoku-9x9' },
    { id: 3, lib: 'sudoku:irregular-sudoku-9x9' },
    { id: 4, lib: 'sudoku:killer-sudoku-9x9' },
    { id: 5, lib: 'sudoku:thermo-sudoku-9x9' },
    { id: 6, lib: 'sudoku:arrow-sudoku-9x9' },
    { id: 7, lib: 'sudoku:kropki-sudoku-9x9' },
    { id: 8, lib: 'sudoku:sandwich-sudoku-9x9' }
  ],
  puzzles: [
    { no: 1, type: 1, size: '9x9', pts: 10 },
    { no: 2, type: 2, size: '9x9', pts: 15 },
    { no: 3, type: 3, size: '9x9', pts: 20 },
    { no: 4, type: 4, size: '9x9', pts: 25 },
    { no: 5, type: 5, size: '9x9', pts: 25 },
    { no: 6, type: 6, size: '9x9', pts: 30 },
    { no: 7, type: 7, size: '9x9', pts: 35 },
    { no: 8, type: 8, size: '9x9', pts: 45 }
  ]
};

const MONTHLY_TEMPLATE = {
  v: 1,
  contest: {
    series: 'monthly', duration: 90
  },
  types: [
    { id: 1, lib: 'puzzle:easy-as-abc-5x5' },
    { id: 2, lib: 'puzzle:statue-park-6x6' },
    { id: 3, lib: 'sudoku:classic-sudoku-6x6' }
  ],
  puzzles: [
    { no: 1, type: 1, size: '6x6', pts: 15 },
    { no: 2, type: 2, size: '8x8', pts: 25 },
    { no: 3, type: 3, size: '6x6', pts: 10 }
  ]
};

// A neutral starting point for any contest, anywhere: no series logo, no Logic Masters India branding and
// no LMI links.  Fill in your own name, links and puzzles.
const BLANK_TEMPLATE = {
  v: 1,
  contest: { series: '', duration: 60, showOrganizer: false },
  links: { submission: '', thread: '', faq: '', register: '', onlineFaq: '' },
  types: [
    { id: 1, lib: 'sudoku:classic-sudoku-6x6' },
    { id: 2, name: '', rule: { text: '' }, penpa: '' }
  ],
  puzzles: [
    { no: 1, type: 1, size: '6x6', pts: 10 },
    { no: 2, type: 2, size: '8x8', pts: 20 }
  ]
};

// key -> { label, data }; the editor lists them in this order.
export const TEMPLATES = {
  blank: { label: 'Blank (any contest, no LMI branding)', data: BLANK_TEMPLATE },
  SM: { label: 'Sudoku Mahabharat episode', data: SM_TEMPLATE },
  PR: { label: 'Puzzle Ramayan episode', data: PR_TEMPLATE },
  IPC: { label: 'Indian Puzzle Championship', data: IPC_TEMPLATE },
  ISC: { label: 'Indian Sudoku Championship', data: ISC_TEMPLATE },
  monthly: { label: 'Monthly contest', data: MONTHLY_TEMPLATE }
};

// IPC and ISC are solved on paper in a hall: a cover with a name box, no answer keys.
const bookPages = (series) => (series === 'IPC' || series === 'ISC' ? { pb: { cover: true, keyFormat: false } } : {});

// The same start for a puzzle booklet: the series, and its library types; the setter adds the Penpa links.
export function puzzleTemplate(key) {
  const { contest, links, types, puzzles } = structuredClone(TEMPLATES[key].data);
  const keep = types.filter((t) => t.lib), ids = new Set(keep.map((t) => t.id));
  return {
    v: 1, kind: 'puzzles', contest, ...(links ? { links } : {}), types: keep,
    puzzles: puzzles.filter((p) => ids.has(p.type)),
    ...bookPages(key)
  };
}

// A puzzle booklet for the same contest as an instruction booklet: its details, types (names, rules, answer key
// formats) and puzzles (numbers, sizes, points).  Only the contest puzzles' own Penpa links are missing: the ones
// in the instruction booklet are its examples, so they stay behind.
export function bookFromInstructions(ib) {
  const { contest = {}, links, theme, lib, types = [], puzzles = [] } = structuredClone(ib);
  const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
  return {
    v: 1, kind: 'puzzles', contest, ...pick({ links, theme, lib }, ['links', 'theme', 'lib']),
    types: types.map((t, i) => ({ id: t.id ?? i + 1, ...pick(t, ['lib', 'name', 'keyFormat', 'note']), ...(t.rule?.text ? { rule: { text: t.rule.text } } : {}) })),
    puzzles: puzzles.map((p) => pick(p, ['no', 'type', 'size', 'pts'])),
    ...(contest.seriesName ? {} : bookPages(contest.series))
  };
}

export const TEMPLATE = SM_TEMPLATE;
