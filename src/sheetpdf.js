// Puzzle booklet sheets (as drawn on screen) -> a password-protected PDF.  Each sheet is drawn on a canvas at
// print resolution from the page itself, so every font, language and Penpa symbol comes out as in the preview.

import { makePdf } from './pdf.js';

const MAX_PIXELS = 16e6;             // the biggest canvas every browser accepts (iPhones)
const DPI = 400;

async function pictureOf(el, w, h) {
  const img = new Image();
  let src, revoke = false;
  if (el.tagName === 'IMG') { img.crossOrigin = 'anonymous'; src = el.currentSrc || el.src; }
  else {
    const copy = el.cloneNode(true);
    copy.setAttribute('width', w); copy.setAttribute('height', h);     // drawn sharp at the final size
    src = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' }));
    revoke = true;
  }
  try { img.src = src; await img.decode(); return img; }
  catch { throw new Error(el.tagName === 'IMG' ? 'The logo is on a site that does not allow copying. Upload it instead of linking to it.' : 'A grid could not be drawn.'); }
  finally { if (revoke) setTimeout(() => URL.revokeObjectURL(src), 5000); }
}

function drawText(g, node, box, k) {
  const s = getComputedStyle(node.parentElement);
  // Set the type at its page size and scale the canvas: fonts change shape with size (optical sizes).
  g.save(); g.scale(k, k);
  g.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
  g.fillStyle = s.color;
  g.textBaseline = 'alphabetic';
  const m = g.measureText('x'), range = node.ownerDocument.createRange();
  const put = (from, to) => {
    range.setStart(node, from); range.setEnd(node, to);
    const rs = range.getClientRects();
    if (!rs.length) return;
    // a word broken over two lines: letter by letter
    if (rs.length > 1 && to - from > 1 && rs[rs.length - 1].top > rs[0].top + 1) { for (let i = from; i < to; i++) put(i, i + 1); return; }
    const mid = (rs[0].top + rs[0].bottom) / 2 - box.top;
    g.fillText(node.data.slice(from, to), rs[0].left - box.left, mid + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2);
  };
  for (const w of node.data.matchAll(/\S+/g)) put(w.index, w.index + w[0].length);
  g.restore();
}

async function drawElement(g, el, box, k) {
  const s = getComputedStyle(el);
  if (s.display === 'none' || s.visibility === 'hidden') return;
  const r = el.getBoundingClientRect(), x = (r.left - box.left) * k, y = (r.top - box.top) * k, w = r.width * k, h = r.height * k;
  if (el.tagName === 'IMG' || el.tagName.toLowerCase() === 'svg') {
    if (w && h) g.drawImage(await pictureOf(el, w, h), x, y, w, h);
    return;
  }
  if (!/rgba\(.*, 0\)|transparent/.test(s.backgroundColor)) { g.fillStyle = s.backgroundColor; g.fillRect(x, y, w, h); }
  for (const [side, bx, by, along] of [['Top', x, y, 0], ['Bottom', x, y + h, 0], ['Left', x, y, 1], ['Right', x + w, y, 1]]) {
    const t = parseFloat(s[`border${side}Width`]) * k;
    if (!t || s[`border${side}Style`] === 'none') continue;
    g.fillStyle = s[`border${side}Color`];
    if (along) g.fillRect(side === 'Right' ? bx - t : bx, by, t, h); else g.fillRect(bx, side === 'Bottom' ? by - t : by, w, t);
  }
  for (const n of el.childNodes) {
    if (n.nodeType === 1) await drawElement(g, n, box, k);
    else if (n.nodeType === 3 && n.data.trim()) drawText(g, n, box, k);
  }
}

// root: the booklet element; paper: its size in mm.
export async function sheetsToPdf(root, paper, { password, onProgress } = {}) {
  const doc = root.ownerDocument, sheets = [...root.querySelectorAll('.sheet')];
  const still = doc.createElement('style');
  still.textContent = '.booklet { zoom: 1 !important; }';               // full size, even if the preview is resized meanwhile
  const inch = [paper.w / 25.4, paper.h / 25.4], dpi = Math.min(DPI, Math.sqrt(MAX_PIXELS / (inch[0] * inch[1])));
  const px = Math.floor(inch[0] * dpi), py = Math.floor(inch[1] * dpi);
  doc.head.append(still);
  try {
    await doc.fonts?.ready;
    return await makePdf(sheets.map((sheet, i) => async () => {
      onProgress?.(i + 1, sheets.length);
      await new Promise((r) => setTimeout(r));                          // let the page show the progress
      if (!sheet.isConnected) throw new Error('the booklet changed while the PDF was being made. Try again.');
      const c = Object.assign(doc.createElement('canvas'), { width: px, height: py });
      const g = c.getContext('2d', { willReadFrequently: true });
      g.fillStyle = '#fff'; g.fillRect(0, 0, px, py);
      const box = sheet.getBoundingClientRect();
      for (const el of sheet.children) await drawElement(g, el, box, px / box.width);
      const { data } = g.getImageData(0, 0, px, py);
      c.width = c.height = 0;                                           // give the memory back at once
      return { w: inch[0] * 72, h: inch[1] * 72, px, py, data };
    }), { password });
  } finally { still.remove(); }
}
