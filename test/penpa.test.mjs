import assert from 'node:assert/strict';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { penpaQuery, checkPenpa, unpadBox } from '../src/penpa.js';

const p = deflateRawSync('square,9,9,38,0,1,1,418,418,85,85\n[0,0,0,0]\n').toString('base64');
const want = `m=edit&p=${p}`;

// The site does not matter, only what is after p=.
for (const l of [`https://swaroopg92.github.io/penpa-edit/#m=edit&p=${p}`, `https://logicmastersindia.com/penpa/?m=edit&p=${p}`,
  `https://example.com/x#p=${p}`, `m=edit&p=${p}`, `https://example.com/#m=edit&p=${encodeURIComponent(p)}`, `  https://example.com/?p=${p}&m=edit `])
  assert.equal(await checkPenpa(l), want, l);
assert.equal(penpaQuery(`https://a.b/?m=solve&p=${p}&a=xyz=`), `m=solve&p=${p}&a=xyz=`);

// Text pasted along with the link is left out, even when it holds the link again.
for (const x of [') - Answer key: A = 12, B = 34', ')%20-%20Answer%20key:%20A%20=%2012%20%60%60%60%20https://a.b/#m=solve&p=zzz&q=1', '" target=x'])
  assert.equal(await checkPenpa(`https://a.b/#m=edit&p=${p}${x}`), want, x);

// "m=" is corrected from the puzzle itself.
const pack = (l3) => deflateRawSync(`square,9,9,38,0,1,1,418\n[0,0,0,0]\n${l3}\n{}\n`).toString('base64');
const sol = pack('["1","2","1"]~"sudoku"~["1",1]'), ed = pack('{zO:"pu_q",zG:["1","2","1"]}');
assert.equal(await checkPenpa(`https://a.b/#m=edit&p=${sol}`), `m=solve&p=${sol}`);
assert.equal(await checkPenpa(`https://a.b/#m=solve&p=${ed}`), `m=edit&p=${ed}`);
assert.equal(await checkPenpa(`https://a.b/#p=${sol}`), `m=solve&p=${sol}`);

for (const l of ['', 'https://logicmastersindia.com/s/abc-def', 'https://a.b/#m=edit&p=', 'https://a.b/#m=edit&p=hello',
  `https://a.b/#m=edit&p=${p.slice(0, 20)}`, `https://a.b/#m=edit&p=${Buffer.from('not a puzzle at all').toString('base64')}`])
  await assert.rejects(checkPenpa(l), l);

// Logic Masters India links: its own settings and the solving time go, the rest stays.
const unpack = (q) => inflateRawSync(Buffer.from(/(?:^|&)p=([^&]*)/.exec(q)[1], 'base64')).toString().split('\n');
const raw = (lines) => deflateRawSync(lines.join('\n')).toString('base64');
const shared = 'sudoku,6,7,38,0,1,1,266,304,384,384,0,0,0,0,Title: Règle,Author: ,,Rule,OFF,false';
const body = ['[1,0,0,0]', '{z9:zA}', '{}', '{}', '[32,1]', '[]'], tail = ['[3,2,4]', '{}'];
const lmi = `${shared},false,,standard,false,true,true,false,false,`;
const edit = [shared, ...body, '{"sol_number":false}', '"x"', '"x"', ...tail];
const contest = [lmi, ...body, '00:09:33:43:7', '{"sol_number":false}', '"comp"', ...tail];
const got = await checkPenpa(`https://logicmastersindia.com/penpa-edit/#m=edit&p=${raw(contest)}&q=abc=`);
assert.deepEqual(unpack(got), edit.with(9, '"comp"'));
assert.ok(got.startsWith('m=edit&p=') && got.endsWith('&q=abc='));
assert.deepEqual(unpack(await checkPenpa(`m=edit&p=${raw([lmi, ...edit.slice(1)])}`)), edit);
// With l=solvedup Penpa expects the time, so it stays.
assert.deepEqual(unpack(await checkPenpa(`m=edit&p=${raw(contest)}&l=solvedup`)), [shared, ...contest.slice(1)]);
// Public Penpa's background image is kept, and the link is not repacked.
const bg = raw([`${shared},${raw(['{"url":""}'])}`, ...edit.slice(1)]);
assert.equal(await checkPenpa(`m=edit&p=${bg}`), `m=edit&p=${bg}`);

// Library SVGs: the pipeline's border goes, an SVG straight from Penpa is left whole.
assert.deepEqual(unpadBox([-19, -19, 383.6, 383.2]).map((n) => +n.toFixed(3)), [0, 0, 345.6, 345.2]);
assert.deepEqual(unpadBox([0, 0, 486.8, 490]), [0, 0, 486.8, 490]);
console.log('penpa links ok');
