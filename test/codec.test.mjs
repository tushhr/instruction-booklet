import { encode, decode } from '../src/codec.js';
import assert from 'node:assert/strict';
const d = { v: 1, contest: { title: 'Irregular & Converse ✓ अ' }, puzzles: [{ no: 1, pts: 5 }] };
const t = await encode(d);
assert.match(t, /^[A-Za-z0-9_-]+$/);
assert.deepEqual(await decode(t), d);
console.log('codec ok', t.length, 'chars');
