// A small PDF writer for page pictures, with the PDF standard's strongest password protection: AES-256
// (PDF 2.0, security handler revision 6).  All in the browser; the password goes nowhere and is not kept.
// Ciphers and hashes are the browser's own (Web Crypto); only the PDF recipe around them is here.

const subtle = globalThis.crypto.subtle;
const enc = new TextEncoder();
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));

function join(...xs) {
  const out = new Uint8Array(xs.reduce((s, x) => s + x.length, 0));
  let at = 0;
  for (const x of xs) { out.set(x, at); at += x.length; }
  return out;
}

const hash = async (bits, x) => new Uint8Array(await subtle.digest(`SHA-${bits}`, x));

// AES-CBC.  Web Crypto always adds a padding block; `raw` drops it (input is then a multiple of 16 bytes).
async function aes(key, iv, data, raw = false) {
  const k = await subtle.importKey('raw', key, 'AES-CBC', false, ['encrypt']);
  const out = new Uint8Array(await subtle.encrypt({ name: 'AES-CBC', iv }, k, data));
  return raw ? out.subarray(0, data.length) : out;
}

export const passwordBytes = (pw) => enc.encode(String(pw).normalize('NFKC')).subarray(0, 127);

// ISO 32000-2, algorithm 2.B: the slow password hash.
export async function hashR6(pw, salt, udata = new Uint8Array(0)) {
  let K = await hash(256, join(pw, salt, udata));
  for (let i = 0, last = 0; i < 64 || last > i - 32; i++) {
    const one = join(pw, K, udata), K1 = new Uint8Array(one.length * 64);
    for (let j = 0; j < 64; j++) K1.set(one, j * one.length);
    const E = await aes(K.subarray(0, 16), K.subarray(16, 32), K1, true);
    const mod = E.subarray(0, 16).reduce((s, b) => s + b, 0) % 3;
    K = await hash([256, 384, 512][mod], E);
    last = E[E.length - 1];
  }
  return K.slice(0, 32);
}

const hex = (u8) => `<${[...u8].map((b) => b.toString(16).padStart(2, '0')).join('')}>`;
const PERMS = -1340;                 // print allowed (also in high quality), reading aids allowed; no copying or editing

async function encryption(password) {
  const key = rand(32), zero = new Uint8Array(16), pw = passwordBytes(password);
  const [uv, uk, ov, ok] = [rand(8), rand(8), rand(8), rand(8)];
  const U = join(await hashR6(pw, uv), uv, uk);
  const UE = await aes(await hashR6(pw, uk), zero, key, true);
  const owner = rand(32);            // nobody has the owner password: it is made up here and thrown away
  const O = join(await hashR6(owner, ov, U), ov, ok);
  const OE = await aes(await hashR6(owner, ok, U), zero, key, true);
  const p = new Uint8Array(16);
  new DataView(p.buffer).setInt32(0, PERMS, true);
  p.set([255, 255, 255, 255], 4);
  p.set(enc.encode('Tadb'), 8);
  p.set(rand(4), 12);
  const Perms = await aes(key, zero, p, true);
  return {
    seal: async (data) => { const iv = rand(16); return join(iv, await aes(key, iv, data)); },
    dict: `<< /Filter /Standard /V 5 /R 6 /Length 256 /P ${PERMS} /U ${hex(U)} /UE ${hex(UE)} /O ${hex(O)} /OE ${hex(OE)} /Perms ${hex(Perms)} /EncryptMetadata true /CF << /StdCF << /AuthEvent /DocOpen /CFM /AESV3 /Length 32 >> >> /StmF /StdCF /StrF /StdCF >>`
  };
}

const deflate = async (u8) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());

// pages: an array of functions, each giving { w, h (points), px, py (pixels), data (RGBA) }; made one at a time,
// so only one page's pixels are in memory.  Returns the file's bytes.
export async function makePdf(pages, { password = '' } = {}) {
  const lock = password ? await encryption(password) : null;
  const chunks = [], at = [];
  let size = 0;
  const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); size += b.length; };
  const obj = (n, body) => { at[n] = size; put(`${n} 0 obj\n${body}\nendobj\n`); };
  const stream = async (n, dict, data) => {
    const d = lock ? await lock.seal(data) : data;
    at[n] = size;
    put(`${n} 0 obj\n<< ${dict} /Length ${d.length} >>\nstream\n`); put(d); put('\nendstream\nendobj\n');
  };
  put('%PDF-2.0\n'); put(new Uint8Array([37, 226, 227, 207, 211, 10]));
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  const kids = [];
  let n = 3;
  for (const make of pages) {
    const { w, h, px, py, data } = await make();
    let grey = true;
    for (let i = 0; i < data.length && grey; i += 4) grey = data[i] === data[i + 1] && data[i] === data[i + 2];
    const c = grey ? 1 : 3, bytes = new Uint8Array(px * py * c);
    for (let i = 0, j = 0; i < data.length; i += 4) { bytes[j++] = data[i]; if (!grey) { bytes[j++] = data[i + 1]; bytes[j++] = data[i + 2]; } }
    const [pg, ct, im] = [n, n + 1, n + 2];
    n += 3;
    const W = w.toFixed(2), H = h.toFixed(2);
    obj(pg, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents ${ct} 0 R /Resources << /XObject << /I ${im} 0 R >> >> >>`);
    await stream(ct, '', enc.encode(`q ${W} 0 0 ${H} 0 0 cm /I Do Q`));
    await stream(im, `/Type /XObject /Subtype /Image /Width ${px} /Height ${py} /ColorSpace /Device${grey ? 'Gray' : 'RGB'} /BitsPerComponent 8 /Filter /FlateDecode`, await deflate(bytes));
    kids.push(`${pg} 0 R`);
  }
  obj(2, `<< /Type /Pages /Count ${kids.length} /Kids [${kids.join(' ')}] >>`);
  if (lock) obj(n++, lock.dict);
  const xref = size, id = hex(rand(16));
  put(`xref\n0 ${n}\n0000000000 65535 f \n${at.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  put(`trailer\n<< /Size ${n} /Root 1 0 R /ID [${id} ${id}]${lock ? ` /Encrypt ${n - 1} 0 R` : ''} >>\nstartxref\n${xref}\n%%EOF\n`);
  return join(...chunks);
}
