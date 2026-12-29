import assert from 'node:assert/strict';
import { bookFromInstructions, puzzleTemplate } from '../src/defaults.js';

const ib = {
  v: 1, contest: { series: 'IPC', title: 'Round 1' }, lib: { puzzle: 'abc' }, layout: { cell: 8 }, scoring: { penalty: [50] },
  types: [{ lib: 'puzzle:akari-6x6', cell: 7 },
    { id: 5, name: 'Mine', rule: { text: 'Do it' }, keyFormat: 'Digits', penpa: 'https://a.b/#p=example', solutionPenpa: 'x', answer: '12' }],
  puzzles: [{ no: 1, type: 1, size: '8x8', pts: 10 }, { no: 2, type: 5, pts: 'x' }]
};
const before = structuredClone(ib);
assert.deepEqual(bookFromInstructions(ib), {
  v: 1, kind: 'puzzles', contest: ib.contest, lib: ib.lib,
  types: [{ id: 1, lib: 'puzzle:akari-6x6' }, { id: 5, name: 'Mine', keyFormat: 'Digits', rule: { text: 'Do it' } }],
  puzzles: ib.puzzles, pb: { cover: true, keyFormat: false }
});
assert.deepEqual(ib, before);
assert.equal(bookFromInstructions({ v: 1 }).kind, 'puzzles');
assert.deepEqual(puzzleTemplate('ISC').pb, { cover: true, keyFormat: false });
assert.equal(puzzleTemplate('SM').pb, undefined);
console.log('puzzle booklet from instructions ok');
