// Rule text without sizes.  A rule is a template with {n} (largest digit), {box} (box shape) and {size}
// (grid size); the IB fills them from the CONTEST puzzles' sizes, never from the example's.

export const BOX = { 4: '2x2', 6: '2x3', 8: '2x4', 9: '3x3', 10: '2x5', 12: '3x4', 15: '3x5', 16: '4x4' };

export function parseSize(s) {
  const m = /^\s*(\d+)\s*[x×]\s*(\d+)\s*$/i.exec(String(s ?? ''));
  if (!m) return null;
  const rows = +m[1], cols = +m[2];
  return { rows, cols, n: Math.max(rows, cols), text: `${rows}x${cols}` };
}

const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Library rules are written for their example ("1 to 6 … 2x3 box").  Turn them back into a template.
export function templatize(text, exampleSize) {
  const s = parseSize(exampleSize);
  if (!s || !text) return text || '';
  let t = text;
  const n = s.n;
  t = t.replace(new RegExp(`\\b1 (to|-|–) ${n}\\b`, 'g'), '1 $1 {n}');
  const box = BOX[n];
  if (box) {
    const [a, b] = box.split('x');
    t = t.replace(new RegExp(`\\b(${a}x${b}|${b}x${a}|${a}×${b}|${b}×${a})\\b`, 'g'), '{box}');
  }
  t = t.replace(new RegExp(`\\b${reEsc(s.text)}\\b`, 'g'), '{size}');
  return t;
}

const list = (xs) => (xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);

// sizes: the contest puzzles' sizes for this type.  Returns { text, note }.
export function fill(template, sizes) {
  const t = template || '';
  const seen = new Map();
  for (const s of sizes.map(parseSize)) if (s) seen.set(s.text, s);
  const ss = [...seen.values()];
  const tidy = (x) => x.replace(/ {2,}/g, ' ').replace(/ ([.,;])/g, '$1').trim();

  if (ss.length === 1) {
    const s = ss[0];
    return { text: tidy(t.replace(/\{n\}/g, s.n).replace(/\{box\}/g, BOX[s.n] || '').replace(/\{size\}/g, s.text)), note: '' };
  }
  const uses = (k) => t.includes(`{${k}}`);
  const text = tidy(t.replace(/\{n\}/g, 'N').replace(/\{box\}/g, '').replace(/\{size\}/g, 'NxN'));
  if (!ss.length) return { text, note: '' };
  const parts = [];
  if (uses('n') || uses('size')) parts.push('N is ' + list(ss.map((s) => `${s.n} in ${s.text}`)));
  if (uses('box')) parts.push('boxes are ' + list(ss.map((s) => `${BOX[s.n] || '–'} in ${s.text}`)));
  const note = parts.length ? parts.join('; ').replace(/^./, (c) => c.toUpperCase()) + '.' : '';
  return { text, note };
}
