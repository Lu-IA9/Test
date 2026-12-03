// Moteur de composition : coupe les paragraphes en lignes et les répartit dans les blocs chaînés.
// Les largeurs viennent des métriques des polices standard PDF (via jsPDF) pour que la composition
// soit identique à l'écran et dans le PDF exporté.
import { resolveStyle, PAGE_NUMBER_TOKEN } from './model.js';

let measurer = null;
const widthCache = new Map();

export function pdfFontStyle(st) {
  if (st.bold && st.italic) return 'bolditalic';
  if (st.bold) return 'bold';
  if (st.italic) return 'italic';
  return 'normal';
}

function unitWidth(text, font, style) {
  const key = `${font}|${style}|${text}`;
  let w = widthCache.get(key);
  if (w === undefined) {
    if (!measurer) measurer = new window.jspdf.jsPDF({ unit: 'pt' });
    measurer.setFont(font, style);
    w = measurer.getStringUnitWidth(text);
    if (widthCache.size > 50000) widthCache.clear();
    widthCache.set(key, w);
  }
  return w;
}

export function textWidth(text, st) {
  return unitWidth(text, st.font, pdfFontStyle(st)) * st.size + (st.tracking / 1000) * st.size * text.length;
}

// Les polices PDF standard sont en WinAnsi : on remplace les caractères hors jeu avant la mesure,
// pour que l'écran et le PDF restent identiques.
const WINANSI_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
const SUBST = { ' ': ' ', ' ': ' ', ' ': ' ', ' ': ' ', '→': '->', '←': '<-', '↔': '<->', '⇒': '=>', '−': '-', '‑': '-', '‐': '-', '­': '', '…': '…', '′': "'", '″': '"', '≈': '~', '≠': '!=', '≤': '<=', '≥': '>=', '✓': 'v', '✕': 'x' };
export function sanitize(text) {
  let out = '';
  for (const ch of text) {
    const c = ch.codePointAt(0);
    if ((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff) || WINANSI_EXTRA.includes(ch)) out += ch;
    else if (SUBST[ch] !== undefined) out += SUBST[ch];
    else out += '?';
  }
  return out;
}

function tokenize(doc, para, pageNum) {
  // Un « mot » peut contenir plusieurs fragments de styles différents (ex. « chaînage » + « . ») :
  // on ne coupe qu'aux espaces.
  const tokens = [];
  let word = null;
  for (const run of para.runs) {
    const st = resolveStyle(doc, para.style, run.cs);
    const text = run.text.split(PAGE_NUMBER_TOKEN).join(String(pageNum ?? '#')).replace(/\t/g, ' ');
    const clean = sanitize(text);
    for (const part of clean.split(/( +)/)) {
      if (!part) continue;
      if (/^ +$/.test(part)) { word = null; tokens.push({ space: true, text: part, st, w: textWidth(part, st) }); continue; }
      const piece = { text: part, st, w: textWidth(part, st) };
      if (word) { word.pieces.push(piece); word.w += piece.w; }
      else { word = { space: false, pieces: [piece], w: piece.w }; tokens.push(word); }
    }
  }
  return tokens;
}

function splitWord(t, room) {
  const head = { space: false, pieces: [], w: 0 };
  const tail = { space: false, pieces: [], w: 0 };
  let acc = 0, done = false;
  for (const pc of t.pieces) {
    if (done) { tail.pieces.push(pc); continue; }
    if (acc + pc.w <= room || (!head.pieces.length && pc.text.length === 1)) { head.pieces.push(pc); acc += pc.w; continue; }
    let k = 0;
    while (k < pc.text.length && acc + textWidth(pc.text.slice(0, k + 1), pc.st) <= room) k++;
    if (k === 0 && !head.pieces.length) k = 1;
    if (k > 0) head.pieces.push({ ...pc, text: pc.text.slice(0, k), w: textWidth(pc.text.slice(0, k), pc.st) });
    if (k < pc.text.length) tail.pieces.push({ ...pc, text: pc.text.slice(k), w: textWidth(pc.text.slice(k), pc.st) });
    done = true;
  }
  head.w = head.pieces.reduce((a, p) => a + p.w, 0);
  tail.w = tail.pieces.reduce((a, p) => a + p.w, 0);
  return [head, tail];
}

function frameColumns(item) {
  const cols = Math.max(1, item.columns || 1);
  const inset = item.inset || 0;
  const gutter = item.gutter || 0;
  const innerW = item.w - 2 * inset;
  const colW = (innerW - (cols - 1) * gutter) / cols;
  const out = [];
  for (let c = 0; c < cols; c++) out.push({ x: inset + c * (colW + gutter), y: inset, w: colW, h: item.h - 2 * inset });
  return out.filter((c) => c.w > 1 && c.h > 1);
}

/**
 * Compose une histoire.
 * @param frameLookup id -> item
 * @param pageNumOf id -> numéro de page (pour le folio automatique)
 * @returns { frames: { [itemId]: { lines: [...] , overflow } }, overflow }
 */
export function layoutStory(doc, story, frameLookup, pageNumOf) {
  const result = { frames: {}, overflow: false };
  const frames = story.frames.map((id) => frameLookup(id)).filter(Boolean);
  if (!frames.length) return result;

  // Curseur de colonnes à travers les blocs
  const slots = [];
  for (const f of frames) {
    result.frames[f.id] = { lines: [], overflow: false };
    for (const col of frameColumns(f)) slots.push({ frame: f, col, used: 0, lines: [] });
  }
  let si = 0;
  let y = 0;
  const atTop = () => y === 0;

  outer:
  for (const para of story.paragraphs) {
    const ps = resolveStyle(doc, para.style, null);
    const pageNum = slots[si] ? pageNumOf(slots[si].frame.id) : 1;
    const tokens = tokenize(doc, para, pageNum);
    let i = 0;
    let first = true;
    while (first || i < tokens.length) {
      if (si >= slots.length) { result.overflow = true; break outer; }
      const slot = slots[si];
      const col = slot.col;
      const indentL = ps.indentLeft + (first ? ps.indentFirst : 0);
      const avail = Math.max(4, col.w - indentL - ps.indentRight);

      // Construction de la ligne
      const line = [];
      let width = 0;
      let j = i;
      let words = 0;
      if (!first) while (j < tokens.length && tokens[j].space) j++;
      while (j < tokens.length) {
        const t = tokens[j];
        if (t.space) { line.push(t); width += t.w; j++; continue; }
        if (width + t.w <= avail + 0.01) { line.push(t); width += t.w; words++; j++; continue; }
        if (words === 0) {
          // Mot plus long que la ligne : coupe au caractère
          const [head, tail] = splitWord(t, avail - width);
          tokens.splice(j, 1, head, tail);
          line.push(head); width += head.w; words++; j++;
        }
        break;
      }
      while (line.length && line[line.length - 1].space) width -= line.pop().w;

      let maxSize = ps.size;
      for (const t of line) if (!t.space) for (const pc of t.pieces) maxSize = Math.max(maxSize, pc.st.size);
      const lead = maxSize > ps.size ? Math.max(ps.leading, maxSize * 1.2) : ps.leading;
      const before = first && !atTop() ? ps.spaceBefore : 0;

      if (y + before + lead > col.h + 0.01) {
        si++; y = 0;
        continue; // reconstruit la ligne dans la colonne suivante (largeur possiblement différente)
      }
      y += before;
      const baseline = y + (lead - maxSize) / 2 + maxSize * 0.8;
      y += lead;

      const lastOfPara = j >= tokens.length;
      const free = avail - width;
      let x = indentL;
      let extra = 0;
      const align = ps.align;
      const interiorSpaces = line.filter((t) => t.space).length;
      if (align === 'center') x += free / 2;
      else if (align === 'right') x += free;
      else if (align === 'justify' && !lastOfPara && interiorSpaces > 0) extra = free / interiorSpaces;

      // Fragments à dessiner : on fusionne fragments et espaces de même style, sauf espaces étirés en justifié.
      // w = largeur composée, imposée au rendu écran pour coller exactement au PDF.
      const segs = [];
      let cur = null, trail = 0;
      for (const t of line) {
        if (t.space) {
          if (extra === 0 && cur) { cur.text += t.text; cur.w += t.w; trail += t.w; } else cur = null;
          x += t.w + extra;
          continue;
        }
        for (const pc of t.pieces) {
          if (cur && cur.st === pc.st) { cur.text += pc.text; cur.w += pc.w; }
          else { cur = { text: pc.text, x: col.x + x, st: pc.st, w: pc.w }; segs.push(cur); }
          trail = 0;
          x += pc.w;
        }
      }
      if (cur && trail) cur.w -= trail;
      const finalSegs = segs.map((sg) => ({ ...sg, text: sg.text.replace(/ +$/, '') }));
      const ln = { y: col.y + baseline, top: col.y + y - lead, h: lead, segs: finalSegs };
      slot.lines.push(ln);
      slot.used = y;
      i = j;
      first = false;
    }
    y += ps.spaceAfter;
  }

  // Justification verticale et regroupement par bloc
  for (const slot of slots) {
    const f = slot.frame;
    let dy = 0;
    if (f.valign === 'center') dy = Math.max(0, (slot.col.h - slot.used) / 2);
    else if (f.valign === 'bottom') dy = Math.max(0, slot.col.h - slot.used);
    for (const ln of slot.lines) { ln.y += dy; ln.top += dy; result.frames[f.id].lines.push(ln); }
  }
  if (result.overflow) result.frames[frames[frames.length - 1].id].overflow = true;
  return result;
}
