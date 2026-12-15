// IB data <-> URL text.  JSON -> deflate-raw -> base64url, kept after `#d=` so it never reaches a server.
// Old links must keep working forever: bump SCHEMA only with a migration in migrate().

export const SCHEMA = 1;

const enc = new TextEncoder();
const dec = new TextDecoder();

async function pipe(bytes, stream) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

function toB64url(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(t) {
  t = t.replace(/-/g, '+').replace(/_/g, '/');
  while (t.length % 4) t += '=';
  const s = atob(t);
  const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}

export async function encode(data) {
  return toB64url(await pipe(enc.encode(JSON.stringify(data)), new CompressionStream('deflate-raw')));
}

export async function decode(text) {
  const json = dec.decode(await pipe(fromB64url(text), new DecompressionStream('deflate-raw')));
  return migrate(JSON.parse(json));
}

export function migrate(d) {
  if (!d || typeof d !== 'object') throw new Error('IB data is not an object');
  if (d.v == null) d.v = 1;
  if (d.v > SCHEMA) throw new Error(`This IB was made with a newer version (schema ${d.v}). Reload the page.`);
  // future: if (d.v === 1) { ...; d.v = 2; }
  return d;
}

// `#d=...&mode=print&s=puzzles&embed=1`
export function readHash(hash = location.hash) {
  return Object.fromEntries(new URLSearchParams(hash.replace(/^#/, '')));
}

export function hashOf(params) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '' && v !== false) p.set(k, v === true ? '1' : v);
  return '#' + p.toString();
}
