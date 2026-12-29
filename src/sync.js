// Keeps a puzzle booklet in step with its instructions booklet.  There is no server: the instructions booklet's link
// carries its data and a key, the puzzle booklet remembers the key and what it last got (`base`).  Comparing base,
// the puzzle booklet now and the instructions booklet now tells who changed what, so only real clashes are asked about.
// Things only the puzzle booklet has (Penpa links, cell sizes, paper) are never touched.

import { withDefaults, SERIES, bookPages } from './defaults.js';

const CONTEST = [['title', 'Title'], ['series', 'Series'], ['seriesName', 'Series name'], ['ep', 'Episode'], ['duration', 'Duration'], ['logo', 'Logo']];
const TYPE = [['name', 'name'], ['rule', 'rule'], ['keyFormat', 'answer key format'], ['note', 'note']];
const PUZZLE = [['no', 'number'], ['type', 'type'], ['size', 'size'], ['pts', 'points']];

const norm = (v) => (v == null ? '' : String(v).trim());
const same = (a, b) => norm(a) === norm(b);
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => norm(o[k]) !== '').map((k) => [k, o[k]]));

function randomId(n) {
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';          // 32
  return [...crypto.getRandomValues(new Uint8Array(n))].map((b) => abc[b % 32]).join('');
}

// Every instructions booklet has a key, and each of its puzzles an id that survives renumbering.
export function ensureIds(ib) {
  if (!ib.key) ib.key = randomId(10);
  ib.types.forEach((t, i) => { t.id ??= i + 1; });
  const seen = new Set();
  for (const p of ib.puzzles) {
    while (!p.uid || seen.has(p.uid)) p.uid = randomId(4);
    seen.add(p.uid);
  }
  return ib;
}

// The same booklet as the start of another contest: a new key, so old puzzle booklets do not follow it.
export function asNewContest(ib) {
  const d = structuredClone(ib);
  delete d.key;
  for (const p of d.puzzles || []) delete p.uid;
  return d;
}

// The part of an instructions booklet that its puzzle booklet shares.
export function shared(ib) {
  const d = withDefaults(structuredClone(ib));
  return {
    contest: Object.fromEntries(CONTEST.map(([k]) => [k, d.contest[k] ?? ''])),
    theme: { heading: d.theme.heading || '' }, lib: { ...d.lib },
    types: d.types.map((t, i) => ({ id: t.id ?? i + 1, ...pick(t, ['lib', 'name', 'keyFormat', 'note']), ...(t.rule?.text ? { rule: { text: t.rule.text } } : {}) })),
    puzzles: d.puzzles.map((p) => pick(p, ['uid', 'no', 'type', 'size', 'pts']))
  };
}

// A new puzzle booklet for the contest of an instructions booklet.  Only the contest puzzles' own Penpa links are
// missing: the ones in the instructions booklet are its examples, so they stay behind.
export function bookFromInstructions(ib) {
  const s = shared(ib);
  return { v: 1, kind: 'puzzles', key: ib.key, ...s, base: structuredClone(s), ...(s.contest.seriesName ? {} : bookPages(s.contest.series)) };
}

const get = (t, f) => (f === 'rule' ? t?.rule?.text : t?.[f]);
function put(o, f, v) {
  if (norm(v) === '') delete o[f];
  else o[f] = f === 'rule' ? { text: v } : v;
}
const sameType = (a, b) => !!a && !!b && ['lib', ...TYPE.map(([f]) => f)].every((f) => same(get(a, f), get(b, f)));
const typeLabel = (t) => t?.name || (t?.lib ? t.lib.split(':')[1].replace(/-\d+x\d+$/, '').split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ') : '') || `Type ${t?.id ?? '?'}`;
const show = (v) => (norm(v) === '' ? '(empty)' : /^data:/.test(v) ? '(uploaded image)' : String(v));
const LINK_NOTE = 'Check its Penpa link: it may still be the old puzzle.';

// -> { items, finish }.  An item is { id, state, label, ib, pb, note }:
//   update    only the instructions booklet changed; taken over
//   conflict  finish() needs choices[id]: 'ib' or 'pb'
//   kept      only the puzzle booklet changed; stays
export function compare(book, ib) {
  if (!book.key) throw new Error('This puzzle booklet was not made from an instructions booklet, so it cannot be updated from one. Open the instructions booklet and use “Make the puzzle booklet”.');
  if (!ib.key) throw new Error('This instructions booklet link has no key: it was made before booklets could be connected. Open the instructions booklet this puzzle booklet was made from, and use its new Share link.');
  if (book.key !== ib.key) throw new Error(`This is the link of another instructions booklet${ib.contest?.title ? ` (“${ib.contest.title}”)` : ''}. Its key does not match this puzzle booklet, so nothing was changed.`);

  const out = withDefaults(structuredClone(book)), now = shared(ib);
  const base = { contest: {}, theme: {}, lib: {}, types: [], puzzles: [], ...structuredClone(book.base || {}) };
  const items = [], take = {}, always = [];
  const add = (state, label, ibText, pbText, set, note = '') => {
    const id = String(items.length);
    items.push({ id, state, label, ib: ibText, pb: pbText, note });
    if (set) take[id] = set;
  };
  const field = (label, b, m, t, set, fmt = show, note = '') => {
    if (same(m, t)) return;
    add(same(t, b) ? 'kept' : same(m, b) ? 'update' : 'conflict', label, fmt(t), fmt(m), set, note);
  };
  const byId = (list, id) => list.find((t) => same(t.id, id));
  const byUid = (list, uid) => (uid ? list.find((p) => p.uid === uid) : undefined);

  // Contest
  const series = (v) => SERIES[v]?.name || show(v);
  for (const [f, label] of CONTEST) field(label, base.contest[f], out.contest[f], now.contest[f], () => { out.contest[f] = now.contest[f]; }, f === 'series' ? series : show);
  field('Heading colour', base.theme.heading, out.theme.heading, now.theme.heading, () => { out.theme.heading = now.theme.heading; });

  // Types made in the puzzle booklet: the same one made in both places is one type; another one under the same
  // number gets a new number.
  out.types.forEach((t, i) => { t.id ??= i + 1; });
  for (const t of [...out.types]) {
    if (byId(base.types, t.id)) continue;
    const twin = now.types.find((x) => sameType(x, t) && (same(x.id, t.id) || !byId(out.types, x.id)));
    if (!twin && !byId(now.types, t.id)) continue;
    const old = t.id;
    t.id = twin ? twin.id : Math.max(0, ...[...out.types, ...now.types, ...base.types].map((x) => +x.id || 0)) + 1;
    for (const p of out.puzzles) if (same(p.type, old)) p.type = t.id;
  }

  // Library versions: a detail nobody should have to decide on.
  for (const l of Object.keys(now.lib)) {
    if (same(now.lib[l], out.lib[l]) || same(now.lib[l], base.lib[l])) continue;
    const own = out.types.some((t) => t.lib?.startsWith(l + ':') && !byId(now.types, t.id));
    if (same(out.lib[l], base.lib[l]) || !own) always.push(() => { out.lib[l] = now.lib[l]; });
  }

  const linked = (id) => out.puzzles.some((p) => same(p.type, id) && p.penpa);
  for (const t of now.types) {
    const m = byId(out.types, t.id), b = byId(base.types, t.id), label = `Type ${t.id} (${typeLabel(b || t)})`;
    if (!m) {
      if (!b) add('update', `Type ${t.id}`, `${typeLabel(t)} (new)`, '', () => out.types.push(structuredClone(t)));
      continue;
    }
    if (b && !same(b.lib, t.lib)) {                        // another puzzle type altogether: all or nothing
      if (sameType(m, t)) continue;
      add(sameType(m, b) ? 'update' : 'conflict', label, typeLabel(t), typeLabel(m), () => { out.types[out.types.indexOf(m)] = structuredClone(t); }, linked(t.id) ? 'Check the Penpa links of its puzzles: they may still be the old type.' : '');
      continue;
    }
    if (!same(m.lib, t.lib)) add('kept', label, typeLabel(t), typeLabel(m));
    for (const [f, name] of TYPE) field(`${label}: ${name}`, get(b, f), get(m, f), get(t, f), () => put(m, f, get(t, f)));
  }
  const gone = base.types.filter((b) => !byId(now.types, b.id) && byId(out.types, b.id));
  for (const b of gone) add('update', `Type ${b.id} (${typeLabel(b)})`, 'Removed, unless a puzzle here still uses it', '');

  const nameOf = (id, list) => typeLabel(byId(list, id) || byId(now.types, id) || { id });
  const line = (p, list) => [nameOf(p.type, list), p.size, norm(p.pts) && `${p.pts} points`].filter(Boolean).join(', ');
  const drop = (p) => { out.puzzles = out.puzzles.filter((x) => x !== p); };
  for (const t of now.puzzles) {
    let m = byUid(out.puzzles, t.uid);
    const b = byUid(base.puzzles, t.uid);
    if (!m && b) { add('kept', `Puzzle ${show(t.no)}`, line(t, now.types), 'Removed'); continue; }
    if (!m) {
      const own = out.puzzles.find((p) => same(p.no, t.no) && !byUid(now.puzzles, p.uid) && !byUid(base.puzzles, p.uid));
      if (own && same(own.type, t.type)) { m = own; always.push(() => { own.uid = t.uid; }); }     // added in both places
      else {
        const put1 = () => { if (own) drop(own); out.puzzles.push(structuredClone(t)); };
        if (own) add('conflict', `Puzzle ${show(t.no)}`, line(t, now.types), line(own, out.types), put1, own.penpa ? 'Taking the instructions booklet’s puzzle removes the one here, with its Penpa link.' : '');
        else add('update', `Puzzle ${show(t.no)}`, `${line(t, now.types)} (new)`, '', put1, 'Needs its Penpa link.');
        continue;
      }
    }
    const label = `Puzzle ${show((b || t).no)} (${nameOf((b || t).type, b ? base.types : now.types)})`;
    for (const [f, name] of PUZZLE) {
      const note = m.penpa && (f === 'type' || f === 'size') ? LINK_NOTE : '';
      const kind = f === 'type' ? (v) => (same(v, t.type) ? nameOf(v, now.types) : nameOf(v, out.types)) : show;
      field(`${label}: ${name}`, b?.[f], m[f], t[f], () => put(m, f, t[f]), kind, note);
    }
  }
  for (const b of base.puzzles) {
    const m = byUid(out.puzzles, b.uid);
    if (m && !byUid(now.puzzles, b.uid)) add('conflict', `Puzzle ${show(m.no)} (${nameOf(m.type, out.types)})`, 'Removed', 'Keep it', () => drop(m), m.penpa ? 'Removing it also removes its Penpa link.' : '');
  }

  function finish(choices = {}) {
    for (const i of items) if (i.state === 'conflict' && !['ib', 'pb'].includes(choices[i.id])) throw new Error(`Not decided: ${i.label}`);
    always.forEach((f) => f());
    for (const i of items) if (i.state === 'update' || (i.state === 'conflict' && choices[i.id] === 'ib')) take[i.id]?.();
    const used = (t) => out.puzzles.some((p) => same(p.type, t.id));
    for (const t of now.types) if (!byId(out.types, t.id) && used(t)) out.types.push(structuredClone(t));
    out.types = out.types.filter((t) => !byId(gone, t.id) || used(t));
    const at = (t) => { const i = now.types.findIndex((x) => same(x.id, t.id)); return i < 0 ? Infinity : i; };
    out.types = out.types.map((t, i) => [t, at(t), i]).sort((a, b) => (a[1] === b[1] ? a[2] - b[2] : a[1] - b[1])).map(([t]) => t);
    out.puzzles.sort((a, b) => (+a.no || 0) - (+b.no || 0));
    out.base = structuredClone(now);
    return out;
  }
  return { items, finish };
}
