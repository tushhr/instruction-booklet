import assert from 'node:assert/strict';
import { createDecipheriv } from 'node:crypto';
import { inflateSync } from 'node:zlib';
import { makePdf, hashR6, passwordBytes } from '../src/pdf.js';

const px = 8, py = 6, data = new Uint8ClampedArray(px * py * 4).fill(200);
const page = async () => ({ w: 80, h: 60, px, py, data });
const text = (u8) => Buffer.from(u8).toString('latin1');

const open = text(await makePdf([page]));
assert.ok(!open.includes('/Encrypt') && open.includes('/I Do'));

// Open the locked file the way a PDF reader does (ISO 32000-2, algorithm 2.A).
const pw = 'सुडोकू-2027 x', buf = Buffer.from(await makePdf([page, page], { password: pw })), s = buf.toString('latin1');
assert.match(s, /\/V 5 \/R 6 .*\/CFM \/AESV3/);
assert.ok(!s.includes('/I Do') && !s.includes(pw));
const val = (k) => Buffer.from(new RegExp(`/${k} <([0-9a-f]+)>`).exec(s)[1], 'hex');
const U = val('U'), UE = val('UE');
const right = async (p) => Buffer.from(await hashR6(passwordBytes(p), U.subarray(32, 40))).equals(U.subarray(0, 32));
assert.ok(await right(pw));
for (const bad of ['', 'x', pw + ' ', pw.toUpperCase()]) assert.ok(!(await right(bad)), bad);
const cbc = (key, iv, d, pad) => { const c = createDecipheriv('aes-256-cbc', key, iv); c.setAutoPadding(pad); return Buffer.concat([c.update(d), c.final()]); };
const key = cbc(await hashR6(passwordBytes(pw), U.subarray(40, 48)), Buffer.alloc(16), UE, false);
const streams = [...s.matchAll(/\/Length (\d+) >>\nstream\n/g)].map((m) => { const at = m.index + m[0].length, d = buf.subarray(at, at + +m[1]); return cbc(key, d.subarray(0, 16), d.subarray(16), true); });
assert.equal(streams.length, 4);
assert.match(streams[0].toString(), /\/I Do/);
assert.deepEqual([...inflateSync(streams[1])], Array(px * py).fill(200));
// every xref offset points at its object
const x = s.slice(+/startxref\n(\d+)/.exec(s)[1]).match(/\d{10} 00000 n/g).map((l) => parseInt(l, 10));
x.forEach((o, i) => assert.ok(s.startsWith(`${i + 1} 0 obj`, o), `object ${i + 1}`));
console.log('pdf ok');
