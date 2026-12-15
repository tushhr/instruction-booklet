// The open puzzle and sudoku libraries, read at a pinned commit so an old IB never changes.
// A reference looks like "sudoku:no-touch-sudoku-6x6" or "puzzle:akari-6x6".

import { templatize } from './rules.js';

export const REPOS = { puzzle: 'tushhr/puzzle', sudoku: 'tushhr/sudoku' };

const DIGIT_KEY = 'For each marked row or column, enter the digits in the direction of the arrow, given digits included.';

export function baseUrl(lib, ref = 'main') {
  if (!REPOS[lib]) throw new Error(`Unknown library "${lib}" (use puzzle: or sudoku:)`);
  return `https://cdn.jsdelivr.net/gh/${REPOS[lib]}@${ref}/`;
}

const cache = new Map();

export function parseRef(ref) {
  const m = /^(puzzle|sudoku):([a-z0-9][a-z0-9-]*)$/.exec(String(ref || '').trim());
  if (!m) throw new Error(`Bad library reference "${ref}" (expected e.g. sudoku:classic-sudoku-6x6)`);
  return { lib: m[1], slug: m[2] };
}

export async function loadEntry(ref, libRefs = {}) {
  const { lib, slug } = parseRef(ref);
  const base = baseUrl(lib, libRefs[lib] || 'main');
  const key = base + slug;
  if (!cache.has(key)) {
    cache.set(key, fetch(`${base}puzzles/${slug}/meta.json`).then((r) => {
      if (!r.ok) throw new Error(`"${ref}" is not in the ${lib} library (${r.status})`);
      return r.json();
    }).then((meta) => normalize(lib, slug, meta, base)));
  }
  return cache.get(key);
}

// One shape for both libraries' answer keys: { A: { line: 'row'|'column', index, reverse, answer } }
function normalizeKeys(ak = {}) {
  const out = {};
  for (const [label, k] of Object.entries(ak)) {
    const line = k.row != null ? 'row' : 'column';
    const dir = k.direction || '';
    out[label] = {
      line, index: k.row ?? k.column,
      reverse: /right-to-left|bottom-to-top/.test(dir),
      answer: String(k.digits ?? k.answer ?? '')
    };
  }
  return out;
}

function normalize(lib, slug, meta, base) {
  return {
    ref: `${lib}:${slug}`, lib, slug,
    name: meta.variant || meta.name,
    size: meta.size,
    rule: templatize(meta.rules || '', meta.size),
    penpa: meta.penpa_link,
    solverLink: meta.short_link || meta.penpa_link,
    keys: normalizeKeys(meta.answer_key),
    keyFormat: meta.answer_key_format || DIGIT_KEY,
    puzzleSvg: `${base}puzzles/${slug}/puzzle.svg`,
    solutionSvg: `${base}puzzles/${slug}/solution.svg`
  };
}

export async function latestCommit(lib) {
  const r = await fetch(`https://api.github.com/repos/${REPOS[lib]}/commits/main`);
  if (!r.ok) throw new Error(`GitHub said ${r.status}`);
  return (await r.json()).sha.slice(0, 7);
}

export { DIGIT_KEY };
