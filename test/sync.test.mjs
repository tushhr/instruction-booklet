import assert from 'node:assert/strict';
import { puzzleTemplate } from '../src/defaults.js';
import { ensureIds, asNewContest, bookFromInstructions, compare } from '../src/sync.js';

const clone = structuredClone;
const ib = ensureIds({
  v: 1, contest: { series: 'IPC', title: 'Round 1' }, layout: { cell: 8 },
  types: [{ lib: 'puzzle:akari-6x6', cell: 7 },
    { id: 5, name: 'Mine', rule: { text: 'Do it' }, keyFormat: 'Digits', penpa: 'https://a.b/#p=example', answer: '12' }],
  puzzles: [{ no: 1, type: 1, size: '8x8', pts: 10 }, { no: 2, type: 5, pts: 'x' }, { no: 3, type: 1, size: '6x6', pts: 5 }]
});
assert.ok(ib.key.length === 10 && new Set(ib.puzzles.map((p) => p.uid)).size === 3 && ib.types[0].id === 1);

// Making it: no example links, no example cell size; IPC pages.
const book = bookFromInstructions(ib);
assert.ok(!JSON.stringify(book).includes('example') && !('cell' in book.types[0]) && book.key === ib.key);
assert.deepEqual(book.pb, { cover: true, keyFormat: false });
assert.equal(puzzleTemplate('SM').pb, undefined);
assert.equal(bookFromInstructions(ensureIds({ contest: { series: '' }, types: [], puzzles: [] })).contest.series, '');
book.puzzles.forEach((p, i) => { p.penpa = `link${i + 1}`; });
book.puzzles[0].cell = 7;

const run = (b, i, pickAll) => {
  const r = compare(b, i), c = Object.fromEntries(r.items.filter((x) => x.state === 'conflict').map((x) => [x.id, pickAll]));
  return { r, list: r.items.map((x) => `${x.state}|${x.label}|${x.ib}|${x.pb}`), out: () => r.finish(c) };
};
const find = (d, link) => d.puzzles.find((p) => p.penpa === link);

// Keys
assert.throws(() => compare(book, ensureIds(asNewContest(ib))), /does not match/);
assert.throws(() => compare(book, { ...ib, key: undefined }), /no key/);
assert.throws(() => compare({ ...book, key: '' }, ib), /not made from/);
assert.deepEqual(compare(book, ib).items, []);

// Only the instruction booklet changed: taken, and links follow their puzzle when it moves.
let i2 = clone(ib);
i2.puzzles[0].no = 3; i2.puzzles[2].no = 1; i2.puzzles[1].pts = 40; i2.types[1].rule.text = 'Do it well';
i2.types.push({ id: 6, lib: 'puzzle:tapa-6x6' }); i2.puzzles.push({ uid: 'new1', no: 4, type: 6, size: '9x9', pts: 9 });
let t = run(book, i2);
assert.ok(t.r.items.every((x) => x.state === 'update'));
assert.ok(t.list.includes('update|Puzzle 2 (Mine): points|40|x'), t.list.join('\n'));
let o = t.out();
assert.deepEqual([find(o, 'link1').no, find(o, 'link1').cell, find(o, 'link3').no, find(o, 'link2').pts], [3, 7, 1, 40]);
assert.equal(o.types[1].rule.text, 'Do it well');
assert.equal(o.puzzles.length, 4);
assert.deepEqual(o.pb.cover, true);
assert.deepEqual(compare(o, i2).items, []);

// Only the puzzle booklet changed: stays, and does not come up as a clash.
const mine = clone(book); mine.puzzles[1].pts = 30; mine.contest.title = 'Mine';
t = run(mine, ib);
assert.ok(t.r.items.length === 2 && t.r.items.every((x) => x.state === 'kept'));
assert.equal(find(t.out(), 'link2').pts, 30);

// Both changed: a choice, asked once.
t = run(mine, i2, 'pb');
assert.deepEqual(t.r.items.filter((x) => x.state === 'conflict').map((x) => x.label), ['Puzzle 2 (Mine): points']);
assert.throws(() => t.r.finish({}), /Not decided/);
o = t.out();
assert.equal(find(o, 'link2').pts, 30);
assert.ok(compare(o, i2).items.every((x) => x.state === 'kept'));
assert.equal(find(run(mine, i2, 'ib').out(), 'link2').pts, 40);

// Removed from the instruction booklet: asked; its type goes only when nothing uses it.
const i3 = clone(ib); i3.puzzles.splice(1, 1); i3.types.splice(1, 1);
assert.deepEqual([run(book, i3, 'ib').out()].map((d) => [d.puzzles.length, d.types.length]), [[2, 1]]);
assert.deepEqual([run(book, i3, 'pb').out()].map((d) => [d.puzzles.length, d.types.length]), [[3, 2]]);

// Different puzzle 4 in each: a choice.  Its type number is taken too, so the one made here moves to a free number.
const own = clone(book); own.types.push({ id: 6, name: 'Own', rule: { text: 'z' } }); own.puzzles.push({ no: 4, type: 6, size: '5x5', pts: 1, penpa: 'link4' });
t = run(own, i2, 'pb'); o = t.out();
assert.ok(t.r.items.some((x) => x.state === 'conflict' && x.label === 'Puzzle 4'));
assert.equal(o.types.find((x) => x.id === find(o, 'link4').type).name, 'Own');
assert.equal(o.puzzles.length, 4);
o = run(own, i2, 'ib').out();
assert.ok(!find(o, 'link4') && o.puzzles.some((p) => p.uid === 'new1'));

// The same puzzle added in both places is one puzzle, and keeps its link.
const twin = clone(book); twin.types.push({ id: 6, lib: 'puzzle:tapa-6x6' }); twin.puzzles.push({ no: 4, type: 6, size: '9x9', pts: 9, penpa: 'link4' });
t = run(twin, i2, 'ib'); o = t.out();
assert.ok(!t.r.items.some((x) => x.state === 'conflict'));
assert.deepEqual([find(o, 'link4').uid, o.puzzles.length], ['new1', 4]);

// Another type or size: say that the link may be old.
const i4 = clone(ib); i4.puzzles[0].size = '10x10';
assert.match(compare(book, i4).items[0].note, /Penpa link/);
console.log('booklet sync ok');
