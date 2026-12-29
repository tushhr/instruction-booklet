// Booklet -> Word (.docx), so setters can make their own front page, add logos, move things around.
// Reads the booklet as it is drawn in Download mode (same pages) and turns it into
// Word paragraphs, tables and pictures.  Multi-column parts become borderless tables; puzzle drawings become
// PNG pictures.  The docx library loads only when someone asks for the file.

const LIB = 'https://cdn.jsdelivr.net/npm/docx@9.16.2/+esm';
const PX = 15;                       // twips per CSS px (96 dpi)
const INLINE = new Set(['SPAN', 'A', 'B', 'STRONG', 'EM', 'I', 'SMALL', 'BR', 'IMG', 'CODE', 'SUP', 'SUB']);
const BLOCKISH = new Set(['DIV', 'P', 'FIGURE', 'FIGCAPTION', 'TABLE', 'UL', 'OL', 'DL', 'SECTION', 'ARTICLE', 'HEADER', 'H1', 'H2', 'H3', 'H4']);

let D;                               // the docx module
let olCount = 0;

const css = (el) => getComputedStyle(el);
const shown = (el) => css(el).display !== 'none';
const hex = (rgb) => {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(rgb || '');
  if (!m || (m[4] != null && +m[4] === 0)) return null;
  return [m[1], m[2], m[3]].map((x) => (+x).toString(16).padStart(2, '0')).join('').toUpperCase();
};
const isPicture = (el) => (el.tagName === 'IMG' || (el.tagName.toLowerCase() === 'svg' && el.getAttribute('role') === 'img'));

// ---------- pictures ----------

async function pngOf(el, w, h) {
  let src, revoke = false;
  if (el.tagName === 'IMG') src = el.currentSrc || el.src;
  else {
    const xml = new XMLSerializer().serializeToString(el);
    src = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }));
    revoke = true;
  }
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = src;
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(w * 2), height: Math.round(h * 2) });
    const g = c.getContext('2d');
    if (el.tagName !== 'IMG') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    return new Uint8Array(await blob.arrayBuffer());
  } finally { if (revoke) URL.revokeObjectURL(src); }
}

async function picture(el, maxW) {
  let w = parseFloat(el.getAttribute('width')) || el.getBoundingClientRect().width || el.naturalWidth || 200;
  let h = parseFloat(el.getAttribute('height')) || el.getBoundingClientRect().height || el.naturalHeight || 200;
  if (el.tagName === 'IMG' && el.naturalWidth && el.getBoundingClientRect().width) {
    w = el.getBoundingClientRect().width; h = w * el.naturalHeight / el.naturalWidth;
  }
  if (w > maxW) { h *= maxW / w; w = maxW; }
  try {
    return new D.ImageRun({ type: 'png', data: await pngOf(el, w, h), transformation: { width: Math.round(w), height: Math.round(h) } });
  } catch {
    // An image on another site that does not allow copying: leave its address instead.
    return new D.TextRun({ text: `[image: ${el.getAttribute('src') || 'drawing'}]`, italics: true, color: '888888' });
  }
}

// ---------- text ----------

function runStyle(el) {
  const s = css(el);
  return {
    font: 'Calibri',
    size: Math.max(12, Math.round(parseFloat(s.fontSize) * 1.5)),
    bold: +s.fontWeight >= 600,
    italics: s.fontStyle === 'italic',
    color: hex(s.color) || '1C1C1C',
    allCaps: s.textTransform === 'uppercase'
  };
}

// Inline content -> list of pieces { text, style } | { pic } | { link, pieces } | { br }
async function pieces(node, maxW, out = []) {
  for (const n of node.childNodes) {
    if (n.nodeType === 3) {
      const t = n.textContent.replace(/\s+/g, ' ');
      if (t) out.push({ text: t, style: runStyle(n.parentElement) });
    } else if (n.nodeType === 1) {
      if (!shown(n)) continue;
      // stacked items (a flex column, e.g. "Presented by" over the name) go on their own lines
      if (out.length && css(node).flexDirection?.startsWith('column') && css(node).display.includes('flex')) out.push({ br: true });
      if (n.tagName === 'BR') out.push({ br: true });
      else if (isPicture(n) || n.tagName === 'IMG') out.push({ pic: await picture(n, maxW) });
      else if (n.tagName === 'A' && n.href) out.push({ link: n.href, pieces: await pieces(n, maxW) });
      else await pieces(n, maxW, out);
    }
  }
  return out;
}

function trim(ps) {
  const flat = (xs) => xs.flatMap((p) => (p.pieces ? flat(p.pieces) : [p]));
  const all = flat(ps).filter((p) => p.text != null);
  if (all.length) { all[0].text = all[0].text.replace(/^\s+/, ''); all[all.length - 1].text = all[all.length - 1].text.replace(/\s+$/, ''); }
  // no double spaces where two pieces meet
  for (let i = 1; i < all.length; i++) if (all[i - 1].text.endsWith(' ') && all[i].text.startsWith(' ')) all[i].text = all[i].text.slice(1);
  return ps;
}

function runs(ps) {
  return ps.map((p) => {
    if (p.br) return new D.TextRun({ break: 1 });
    if (p.pic) return p.pic;
    if (p.link) return new D.ExternalHyperlink({ link: p.link, children: runs(p.pieces).map((r) => r) });
    if (p.tab) return new D.TextRun({ text: '\t' });
    return p.text ? new D.TextRun({ text: p.text, ...p.style }) : null;
  }).filter(Boolean);
}

function paraProps(el) {
  const s = css(el);
  const align = { center: D.AlignmentType.CENTER, right: D.AlignmentType.RIGHT, end: D.AlignmentType.RIGHT }[s.textAlign]
    || (s.display.includes('flex') && s.justifyContent === 'center' ? D.AlignmentType.CENTER : undefined);
  const border = {};
  for (const side of ['top', 'bottom']) {
    const w = parseFloat(s.getPropertyValue(`border-${side}-width`));
    if (w >= 1 && s.getPropertyValue(`border-${side}-style`) !== 'none')
      border[side] = { style: D.BorderStyle.SINGLE, size: Math.round(w * 6), color: hex(s.getPropertyValue(`border-${side}-color`)) || '1C1C1C', space: 4 };
  }
  const heading = { H1: D.HeadingLevel.TITLE, H2: D.HeadingLevel.HEADING_1, H3: D.HeadingLevel.HEADING_2 }[el.tagName];
  return {
    alignment: align,
    heading,
    border: Object.keys(border).length ? border : undefined,
    spacing: { before: Math.min(600, Math.round(parseFloat(s.marginTop) * PX)) || 0, after: Math.min(400, Math.round(parseFloat(s.marginBottom) * PX)) || 60 }
  };
}

async function para(el, maxW, extra = {}) {
  return new D.Paragraph({ ...paraProps(el), ...extra, children: runs(trim(await pieces(el, maxW))) });
}

// ---------- blocks ----------

// A row of small things side by side (a running head, a card header): one line, last item pushed right.
function leafish(el) {
  if (['FIGURE', 'TABLE', 'UL', 'OL', 'DL', 'SECTION', 'ARTICLE', 'P'].includes(el.tagName) || isPicture(el) && el.tagName !== 'IMG') return false;
  return ![...el.querySelectorAll('*')].some((x) => BLOCKISH.has(x.tagName) || (x.getAttribute?.('role') === 'img' && x.tagName.toLowerCase() === 'svg'));
}

async function flexLine(el, maxW) {
  const s = css(el);
  const kids = [...el.children].filter(shown);
  const pushRight = s.justifyContent === 'space-between' || kids.some((k) => parseFloat(css(k).flexGrow) > 0);
  const out = [];
  for (const [i, k] of kids.entries()) {
    if (i) out.push(pushRight && i === kids.length - 1 ? { tab: true } : { text: '   ', style: runStyle(el) });
    out.push(...trim(await pieces(k, maxW)));
  }
  const tw = Math.round(maxW * PX);
  return new D.Paragraph({ ...paraProps(el), tabStops: pushRight ? [{ type: D.TabStopType.RIGHT, position: tw }] : undefined, children: runs(out) });
}

const NOB = () => ({ style: D.BorderStyle.NONE, size: 0, color: 'FFFFFF' });
const noBorders = () => ({ top: NOB(), bottom: NOB(), left: NOB(), right: NOB(), insideHorizontal: NOB(), insideVertical: NOB() });

// A CSS grid or a row of blocks -> a borderless table, so things stay side by side and editable.
async function layoutTable(cells, widths, maxW, cols, middle = false) {
  const total = widths.reduce((a, b) => a + b, 0) || 1;
  const tw = widths.map((w) => Math.round((w / total) * maxW * PX));
  const rows = [];
  for (let r = 0; r < cells.length; r += cols) {
    const row = [];
    for (let c = 0; c < cols; c++) {
      const el = cells[r + c];
      const inner = el ? await blocks(el, tw[c] / PX - 12) : [];
      row.push(new D.TableCell({ width: { size: tw[c], type: D.WidthType.DXA }, margins: { top: 40, bottom: 40, left: 60, right: 60 },
        verticalAlign: middle ? D.VerticalAlign.CENTER : D.VerticalAlign.TOP, children: inner.length ? inner : [new D.Paragraph('')] }));
    }
    rows.push(new D.TableRow({ children: row, cantSplit: true }));
  }
  return [new D.Table({ rows, columnWidths: tw, width: { size: tw.reduce((a, b) => a + b, 0), type: D.WidthType.DXA }, layout: D.TableLayoutType.FIXED, borders: noBorders() }),
    new D.Paragraph({ spacing: { after: 60 }, children: [] })];
}

async function dataTable(el, maxW) {
  const trs = [...el.querySelectorAll('tr')];
  const cols = Math.max(...trs.map((tr) => tr.children.length));
  const firstRow = trs[0] ? [...trs[0].children].map((c) => c.getBoundingClientRect().width || 1) : [];
  const total = firstRow.reduce((a, b) => a + b, 0) || 1;
  const tw = firstRow.map((w) => Math.round((w / total) * maxW * PX));
  const line = (color) => ({ style: D.BorderStyle.SINGLE, size: 4, color });
  const rows = [];
  for (const tr of trs) {
    const cells = [];
    for (const [i, td] of [...tr.children].entries()) {
      const bg = hex(css(td).backgroundColor) || hex(css(tr).backgroundColor);
      cells.push(new D.TableCell({ width: { size: tw[i] || tw[0], type: D.WidthType.DXA }, margins: { top: 30, bottom: 30, left: 80, right: 80 },
        shading: bg && bg !== 'FFFFFF' ? { fill: bg, type: D.ShadingType.CLEAR, color: 'auto' } : undefined,
        children: [await para(td, (tw[i] || tw[0]) / PX, { spacing: { before: 0, after: 0 } })] }));
    }
    rows.push(new D.TableRow({ children: cells, tableHeader: tr.parentElement.tagName === 'THEAD', cantSplit: true }));
  }
  return [new D.Table({ rows, columnWidths: tw, width: { size: tw.reduce((a, b) => a + b, 0), type: D.WidthType.DXA }, layout: D.TableLayoutType.FIXED,
    borders: { top: line('1C1C1C'), bottom: line('1C1C1C'), left: line('1C1C1C'), right: line('1C1C1C'), insideHorizontal: line('D6D6D6'), insideVertical: NOB() } }),
  new D.Paragraph({ spacing: { after: 80 }, children: [] })];
}

async function list(el, maxW) {
  const ordered = el.tagName === 'OL';
  const instance = ++olCount;
  const out = [];
  for (const li of el.children) {
    if (!shown(li)) continue;
    out.push(new D.Paragraph({
      ...(ordered ? { numbering: { reference: 'num', level: 0, instance } } : { bullet: { level: 0 } }),
      spacing: { after: 40 }, children: runs(trim(await pieces(li, maxW - 30)))
    }));
  }
  return out;
}

async function blocks(el, maxW) {
  if (!shown(el) || el.classList.contains('runhead')) return [];
  const s = css(el);
  if (isPicture(el)) return [new D.Paragraph({ children: [await picture(el, maxW)], alignment: paraProps(el.parentElement).alignment, spacing: { after: 80 } })];
  if (el.tagName === 'TABLE') return dataTable(el, maxW);
  if (el.tagName === 'UL' || el.tagName === 'OL') return list(el, maxW);
  const kids = [...el.children].filter(shown);

  if (s.display === 'grid') {
    const widths = s.gridTemplateColumns.split(' ').map(parseFloat).filter((x) => x > 0);
    if (widths.length > 1) return layoutTable(kids, widths, maxW, widths.length);
  }
  if (s.display.includes('flex') && !s.flexDirection.startsWith('column')) {
    if (kids.every(leafish)) return [await flexLine(el, maxW)];
    const widths = kids.map((k) => k.getBoundingClientRect().width || 1);
    // side by side on screen -> side by side in Word; wrapped onto separate lines -> one under the other
    const r = kids.map((k) => k.getBoundingClientRect());
    const oneRow = kids.length > 1 && r.every((x, i) => !i || x.left >= r[i - 1].right - 1);
    if (oneRow) return layoutTable(kids, widths, maxW, kids.length, s.alignItems === 'center');
  }

  // Block children: walk them; loose text and inline bits between them become their own paragraphs.
  const blockKids = [...el.childNodes].some((n) => n.nodeType === 1 && shown(n) &&
    (isPicture(n) || !INLINE.has(n.tagName) || !css(n).display.startsWith('inline')));
  if (!blockKids) return [await para(el, maxW)];
  const out = [];
  let loose = [];
  const flush = async () => {
    if (!loose.some((n) => n.textContent.trim())) { loose = []; return; }
    const holder = document.createElement('span');
    el.insertBefore(holder, loose[0]);
    loose.forEach((n) => holder.appendChild(n.cloneNode(true)));
    out.push(new D.Paragraph({ ...paraProps(el), children: runs(trim(await pieces(holder, maxW))) }));
    holder.remove();
    loose = [];
  };
  for (const n of [...el.childNodes]) {
    const isBlock = n.nodeType === 1 && shown(n) && (isPicture(n) || !INLINE.has(n.tagName) || !css(n).display.startsWith('inline'));
    if (isBlock) { await flush(); out.push(...await blocks(n, maxW)); }
    else if (n.nodeType === 3 || (n.nodeType === 1 && shown(n))) loose.push(n);
  }
  await flush();
  return out;
}

// ---------- document ----------

export async function bookletToDocx(root, { paper = 'letter', title = 'Instructions Booklet' } = {}) {
  D = await import(LIB);
  olCount = 0;
  const a4 = paper === 'a4';
  const page = { width: a4 ? 11906 : 12240, height: a4 ? 16838 : 15840 };
  // 432 = 0.3in on every side.  Word moves the text below the running head; the foot sits in the bottom 0.6in, 0.3in from the edge.
  const margin = { top: 432, bottom: 864, left: 432, right: 432, header: 432, footer: 432 };
  const maxW = (page.width - margin.left - margin.right) / PX;

  const pages = [...root.querySelectorAll(':scope > .page')].filter(shown);
  const sections = [];
  for (const pg of pages) {
    const rh = pg.querySelector(':scope > .runhead');
    const header = rh ? new D.Header({ children: [await flexLine(rh, maxW)] }) : new D.Header({ children: [new D.Paragraph('')] });
    // Foot: "Instructions Booklet, Version N" on the left (not on the cover, which has its own), page number right.
    const foot = pg.querySelector(':scope > .pagefoot');
    const small = { size: 18, color: '5A5A5A', font: 'Calibri' };
    const footer = new D.Footer({ children: [new D.Paragraph({ tabStops: [{ type: D.TabStopType.RIGHT, position: Math.round(maxW * PX) }],
      children: [...(foot ? [new D.TextRun({ text: [...foot.querySelectorAll('div > *')].map((x) => x.textContent).join(', '), italics: true, ...small })] : []),
        new D.TextRun({ children: ['\t', D.PageNumber.CURRENT], ...small })] })] });
    const children = [];
    for (const k of pg.children) if (k !== foot) children.push(...await blocks(k, maxW));
    sections.push({
      properties: { page: { size: page, margin }, titlePage: false },
      headers: { default: header }, footers: { default: footer },
      children: children.length ? children : [new D.Paragraph('')]
    });
  }

  const doc = new D.Document({
    title, creator: 'Instructions Booklet',
    styles: { default: { document: { run: { font: 'Calibri', size: 22, color: '1C1C1C' } } } },
    numbering: { config: [{ reference: 'num', levels: [{ level: 0, format: D.LevelFormat.DECIMAL, text: '%1.', alignment: D.AlignmentType.START,
      style: { paragraph: { indent: { left: 360, hanging: 260 } } } }] }] },
    sections
  });
  return D.Packer.toBlob(doc);
}
