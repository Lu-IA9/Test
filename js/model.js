// Modèle de document. Toutes les dimensions internes sont en points PostScript (1 pt = 1/72 in).

export const MM = 72 / 25.4;
export const toMM = (pt) => pt / MM;
export const fromMM = (mm) => mm * MM;

export const PAGE_NUMBER_TOKEN = '<#>';

let counter = 0;
export const uid = (p = 'id') => `${p}_${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const FONTS = [
  { id: 'helvetica', label: 'Helvetica', css: "Helvetica, 'Helvetica Neue', Arial, sans-serif" },
  { id: 'times', label: 'Times', css: "'Times New Roman', Times, serif" },
  { id: 'courier', label: 'Courier', css: "'Courier New', Courier, monospace" },
];
export const fontCss = (id) => (FONTS.find((f) => f.id === id) || FONTS[0]).css;

export const PAGE_PRESETS = [
  { label: 'A4', w: 210, h: 297 },
  { label: 'A5', w: 148, h: 210 },
  { label: 'A3', w: 297, h: 420 },
  { label: 'Lettre US', w: 215.9, h: 279.4 },
  { label: 'Carré 210', w: 210, h: 210 },
  { label: 'Carte de visite', w: 85, h: 55 },
];

// Aperçu écran approximatif : modèle multiplicatif à partir de la teinte sRGB des encres quadri
// (bien plus proche du rendu imprimé que la formule naïve, mais sans profil ICC).
const INKS = { c: [0, 174, 239], m: [236, 0, 140], y: [255, 242, 0], k: [35, 31, 32] };
export function cmykToRgb(sw) {
  const out = [1, 1, 1];
  for (const ink of ['c', 'm', 'y', 'k']) {
    const t = (sw[ink] || 0) / 100;
    for (let i = 0; i < 3; i++) out[i] *= 1 - t * (1 - INKS[ink][i] / 255);
  }
  return out.map((v) => Math.round(v * 255));
}

export function swatchCss(doc, id) {
  if (!id || id === 'none') return 'none';
  const s = doc.swatches.find((x) => x.id === id);
  if (!s) return 'none';
  const [r, g, b] = cmykToRgb(s);
  return `rgb(${r},${g},${b})`;
}

export function getSwatch(doc, id) {
  return doc.swatches.find((x) => x.id === id) || null;
}

export function createDocument(opts = {}) {
  const w = fromMM(opts.widthMM ?? 210);
  const h = fromMM(opts.heightMM ?? 297);
  const m = fromMM(opts.marginMM ?? 15);
  const masterId = uid('master');
  const layerId = uid('layer');
  const doc = {
    format: 'cicero',
    version: 1,
    name: opts.name || 'Sans titre',
    setup: {
      width: w,
      height: h,
      margins: { top: m, bottom: m, left: m, right: m },
      columns: opts.columns ?? 2,
      gutter: fromMM(5),
      bleed: fromMM(3),
      baseline: 12,
    },
    swatches: [
      { id: 'paper', name: 'Papier', c: 0, m: 0, y: 0, k: 0, locked: true },
      { id: 'black', name: 'Noir', c: 0, m: 0, y: 0, k: 100, locked: true },
      { id: 'sw_cyan', name: 'C=100 M=0 J=0 N=0', c: 100, m: 0, y: 0, k: 0 },
      { id: 'sw_magenta', name: 'C=0 M=100 J=0 N=0', c: 0, m: 100, y: 0, k: 0 },
      { id: 'sw_yellow', name: 'C=0 M=0 J=100 N=0', c: 0, m: 0, y: 100, k: 0 },
      { id: 'sw_red', name: 'Rouge', c: 0, m: 95, y: 90, k: 0 },
      { id: 'sw_blue', name: 'Bleu nuit', c: 100, m: 80, y: 20, k: 30 },
      { id: 'sw_grey', name: 'Gris 20 %', c: 0, m: 0, y: 0, k: 20 },
    ],
    paraStyles: [
      { id: 'ps_base', name: '[Paragraphe standard]', font: 'times', bold: false, italic: false, size: 11, leading: 14, tracking: 0, align: 'left', indentLeft: 0, indentRight: 0, indentFirst: 0, spaceBefore: 0, spaceAfter: 0, color: 'black' },
      { id: 'ps_title', name: 'Titre', font: 'helvetica', bold: true, italic: false, size: 32, leading: 36, tracking: -10, align: 'left', indentLeft: 0, indentRight: 0, indentFirst: 0, spaceBefore: 0, spaceAfter: 12, color: 'black' },
      { id: 'ps_sub', name: 'Intertitre', font: 'helvetica', bold: true, italic: false, size: 14, leading: 18, tracking: 0, align: 'left', indentLeft: 0, indentRight: 0, indentFirst: 0, spaceBefore: 10, spaceAfter: 4, color: 'sw_blue' },
      { id: 'ps_body', name: 'Corps de texte', font: 'times', bold: false, italic: false, size: 10.5, leading: 14, tracking: 0, align: 'justify', indentLeft: 0, indentRight: 0, indentFirst: 12, spaceBefore: 0, spaceAfter: 0, color: 'black' },
      { id: 'ps_caption', name: 'Légende', font: 'helvetica', bold: false, italic: true, size: 8, leading: 10, tracking: 10, align: 'left', indentLeft: 0, indentRight: 0, indentFirst: 0, spaceBefore: 2, spaceAfter: 0, color: 'black' },
      { id: 'ps_folio', name: 'Folio', font: 'helvetica', bold: false, italic: false, size: 8, leading: 10, tracking: 20, align: 'center', indentLeft: 0, indentRight: 0, indentFirst: 0, spaceBefore: 0, spaceAfter: 0, color: 'black' },
    ],
    charStyles: [
      { id: 'cs_none', name: '[Sans]', locked: true },
      { id: 'cs_bold', name: 'Gras', bold: true },
      { id: 'cs_italic', name: 'Italique', italic: true },
      { id: 'cs_accent', name: 'Accent couleur', bold: true, color: 'sw_red' },
    ],
    layers: [{ id: layerId, name: 'Calque 1', visible: true, locked: false, color: '#4f8cff' }],
    masters: [{ id: masterId, name: 'A-Gabarit', items: [] }],
    pages: [],
    stories: {},
    assets: {},
  };
  // Folio automatique sur le gabarit
  const s = doc.setup;
  const folio = makeTextFrame(doc, {
    x: s.margins.left, y: s.height - s.margins.bottom + fromMM(4), w: s.width - s.margins.left - s.margins.right, h: fromMM(6),
    layerId, text: PAGE_NUMBER_TOKEN, paraStyle: 'ps_folio',
  });
  doc.masters[0].items.push(folio);
  doc.pages.push({ id: uid('page'), masterId });
  doc.pages[0].items = [];
  return doc;
}

export function makeStory(doc, text = '', paraStyle = 'ps_base') {
  const id = uid('story');
  const paragraphs = text.split('\n').map((t) => ({ style: paraStyle, runs: t ? [{ text: t, cs: null }] : [] }));
  if (!paragraphs.length) paragraphs.push({ style: paraStyle, runs: [] });
  doc.stories[id] = { id, frames: [], paragraphs };
  return id;
}

export function makeTextFrame(doc, { x, y, w, h, layerId, text = '', paraStyle = 'ps_base', storyId = null }) {
  const id = uid('item');
  const sid = storyId || makeStory(doc, text, paraStyle);
  doc.stories[sid].frames.push(id);
  return {
    id, type: 'text', x, y, w, h, layerId,
    fill: 'none', stroke: 'none', strokeWidth: 1, opacity: 100,
    storyId: sid, columns: 1, gutter: fromMM(4), inset: 0, valign: 'top',
  };
}

export function makeShape(type, { x, y, w, h, layerId }) {
  const base = { id: uid('item'), type, x, y, w, h, layerId, opacity: 100 };
  if (type === 'image') return { ...base, fill: 'none', stroke: 'none', strokeWidth: 1, assetId: null, fit: 'fill' };
  if (type === 'line') return { ...base, fill: 'none', stroke: 'black', strokeWidth: 1 };
  return { ...base, fill: 'sw_grey', stroke: 'none', strokeWidth: 1, radius: 0 };
}

// Résolution du style effectif d'un fragment de texte
export function resolveStyle(doc, paraStyleId, charStyleId) {
  const ps = doc.paraStyles.find((p) => p.id === paraStyleId) || doc.paraStyles[0];
  const cs = charStyleId ? doc.charStyles.find((c) => c.id === charStyleId) : null;
  const st = { ...ps };
  if (cs) for (const k of ['font', 'bold', 'italic', 'size', 'color', 'tracking']) if (cs[k] !== undefined && cs[k] !== '' && cs[k] !== null) st[k] = cs[k];
  return st;
}

export function findItem(doc, id) {
  for (const p of doc.pages) { const it = p.items.find((i) => i.id === id); if (it) return { item: it, container: p, isMaster: false }; }
  for (const m of doc.masters) { const it = m.items.find((i) => i.id === id); if (it) return { item: it, container: m, isMaster: true }; }
  return null;
}

export function allItems(doc) {
  const out = [];
  for (const p of doc.pages) out.push(...p.items);
  for (const m of doc.masters) out.push(...m.items);
  return out;
}

// Supprime les histoires orphelines et les références cassées
export function cleanup(doc, { assets = true } = {}) {
  const ids = new Set(allItems(doc).map((i) => i.id));
  for (const [sid, st] of Object.entries(doc.stories)) {
    st.frames = st.frames.filter((f) => ids.has(f));
    if (!st.frames.length) delete doc.stories[sid];
  }
  if (!assets) return;
  const used = new Set(allItems(doc).filter((i) => i.assetId).map((i) => i.assetId));
  for (const a of Object.keys(doc.assets)) if (!used.has(a)) delete doc.assets[a];
}

export function storyPlainText(story) {
  return story.paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join('\n');
}
