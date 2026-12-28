import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { penpaQuery, checkPenpa, unpadBox } from '../src/penpa.js';

const p = deflateRawSync('square,9,9,38,0,1,1,418,418,85,85\n[0,0,0,0]\n').toString('base64');
const want = `m=edit&p=${p}`;

// The site does not matter, only what is after p=.
for (const l of [`https://swaroopg92.github.io/penpa-edit/#m=edit&p=${p}`, `https://logicmastersindia.com/penpa/?m=edit&p=${p}`,
  `https://example.com/x#p=${p}`, `m=edit&p=${p}`, `https://example.com/#m=edit&p=${encodeURIComponent(p)}`, `  https://example.com/?p=${p}&m=edit `])
  assert.equal(await checkPenpa(l), want, l);
assert.equal(penpaQuery(`https://a.b/?m=solve&p=${p}&a=xyz=`), `m=solve&p=${p}&a=xyz=`);

// "m=" is corrected from the puzzle itself.
const pack = (l3) => deflateRawSync(`square,9,9,38,0,1,1,418\n[0,0,0,0]\n${l3}\n{}\n`).toString('base64');
const sol = pack('["1","2","1"]~"sudoku"~["1",1]'), ed = pack('{zO:"pu_q",zG:["1","2","1"]}');
assert.equal(await checkPenpa(`https://a.b/#m=edit&p=${sol}`), `m=solve&p=${sol}`);
assert.equal(await checkPenpa(`https://a.b/#m=solve&p=${ed}`), `m=edit&p=${ed}`);
assert.equal(await checkPenpa(`https://a.b/#p=${sol}`), `m=solve&p=${sol}`);

for (const l of ['', 'https://logicmastersindia.com/s/abc-def', 'https://a.b/#m=edit&p=', 'https://a.b/#m=edit&p=hello',
  `https://a.b/#m=edit&p=${p.slice(0, 20)}`, `https://a.b/#m=edit&p=${Buffer.from('not a puzzle at all').toString('base64')}`])
  await assert.rejects(checkPenpa(l), l);

// Library SVGs: the pipeline's border goes, an SVG straight from Penpa is left whole.
assert.deepEqual(unpadBox([-19, -19, 383.6, 383.2]).map((n) => +n.toFixed(3)), [0, 0, 345.6, 345.2]);
assert.deepEqual(unpadBox([0, 0, 486.8, 490]), [0, 0, 486.8, 490]);
console.log('penpa links ok');
