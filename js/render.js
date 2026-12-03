// Rendu SVG des pages (plan de travail et vignettes) + ordre d'empilement partagé avec l'export PDF.
import { swatchCss, fontCss, findItem } from './model.js';
import { layoutStory } from './layout.js';

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function bbox(it) {
  const x = Math.min(it.x, it.x + it.w), y = Math.min(it.y, it.y + it.h);
  return { x, y, w: Math.abs(it.w), h: Math.abs(it.h) };
}

/** Ordre d'empilement arrière -> avant. Le premier calque de la liste est au premier plan. */
export function drawOrder(doc, container, master) {
  const out = [];
  const layers = [...doc.layers].reverse();
  for (const L of layers) {
    if (!L.visible) continue;
    if (master) for (const it of master.items) if (it.layerId === L.id) out.push({ item: it, fromMaster: true });
    for (const it of container.items) if (it.layerId === L.id) out.push({ item: it, fromMaster: false });
  }
  return out;
}

/** Contexte de composition : met en cache la composition des histoires pour une version du document. */
export class LayoutContext {
  constructor(doc) {
    this.doc = doc;
    this.pageOf = new Map();
    doc.pages.forEach((p, i) => p.items.forEach((it) => this.pageOf.set(it.id, i + 1)));
    this.cache = new Map();
  }
  lookup = (id) => { const f = findItem(this.doc, id); return f ? f.item : null; };
  /** Composition d'une histoire ; pageNum force le folio (blocs de gabarit rendus sur une page). */
  story(storyId, pageNum = null) {
    const key = `${storyId}|${pageNum ?? ''}`;
    let r = this.cache.get(key);
    if (!r) {
      const st = this.doc.stories[storyId];
      if (!st) return null;
      r = layoutStory(this.doc, st, this.lookup, (fid) => pageNum ?? this.pageOf.get(fid) ?? '#');
      this.cache.set(key, r);
    }
    return r;
  }
  frame(item, pageNum = null) {
    const r = this.story(item.storyId, pageNum);
    return r ? r.frames[item.id] : null;
  }
}

function paint(doc, it) {
  const fill = swatchCss(doc, it.fill);
  const stroke = swatchCss(doc, it.stroke);
  const sw = stroke === 'none' ? 0 : it.strokeWidth;
  return `fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${it.opacity < 100 ? ` opacity="${it.opacity / 100}"` : ''}`;
}

export function textSvg(doc, fl) {
  if (!fl) return '';
  let s = '';
  for (const ln of fl.lines) {
    for (const sg of ln.segs) {
      const st = sg.st;
      const ls = st.tracking ? ` letter-spacing="${(st.tracking / 1000) * st.size}"` : '';
      s += `<text x="${sg.x.toFixed(2)}" y="${ln.y.toFixed(2)}" font-family="${fontCss(st.font)}" font-size="${st.size}"${st.bold ? ' font-weight="bold"' : ''}${st.italic ? ' font-style="italic"' : ''}${ls} fill="${swatchCss(doc, st.color)}"${sg.w > 0 ? ` textLength="${sg.w.toFixed(2)}" lengthAdjust="spacingAndGlyphs"` : ''} xml:space="preserve">${esc(sg.text)}</text>`;
    }
  }
  return s;
}

/**
 * SVG d'un élément.
 * opts: { ctx, pageNum, edit (affiche contours/indicateurs), fromMaster }
 */
export function itemSvg(doc, it, opts) {
  const { ctx, pageNum, edit, fromMaster } = opts;
  const b = bbox(it);
  const op = it.opacity < 100 ? ` opacity="${it.opacity / 100}"` : '';
  let s = `<g data-id="${it.id}"${fromMaster ? ' data-master="1"' : ''}>`;
  switch (it.type) {
    case 'rect':
      s += `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${it.radius || 0}" ${paint(doc, it)}/>`;
      break;
    case 'ellipse':
      s += `<ellipse cx="${b.x + b.w / 2}" cy="${b.y + b.h / 2}" rx="${b.w / 2}" ry="${b.h / 2}" ${paint(doc, it)}/>`;
      break;
    case 'line': {
      const stroke = swatchCss(doc, it.stroke);
      s += `<line x1="${it.x}" y1="${it.y}" x2="${it.x + it.w}" y2="${it.y + it.h}" stroke="${stroke === 'none' ? 'transparent' : stroke}" stroke-width="${it.strokeWidth}"${op}/>`;
      break;
    }
    case 'image': {
      const asset = it.assetId ? doc.assets[it.assetId] : null;
      const cid = `clip_${it.id}${fromMaster ? '_m' : ''}_${pageNum ?? ''}`;
      const fill = swatchCss(doc, it.fill);
      if (fill !== 'none') s += `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="${fill}"${op}/>`;
      if (asset) {
        const par = it.fit === 'fit' ? 'xMidYMid meet' : it.fit === 'stretch' ? 'none' : 'xMidYMid slice';
        s += `<clipPath id="${cid}"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}"/></clipPath>`;
        s += `<image href="${asset.data}" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" preserveAspectRatio="${par}" clip-path="url(#${cid})"${op}/>`;
      } else if (edit) {
        s += `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="rgba(120,130,150,.08)"/>`;
        s += `<path d="M${b.x} ${b.y}L${b.x + b.w} ${b.y + b.h}M${b.x + b.w} ${b.y}L${b.x} ${b.y + b.h}" stroke="#8a93a6" stroke-width="0.6" vector-effect="non-scaling-stroke"/>`;
      }
      const stroke = swatchCss(doc, it.stroke);
      if (stroke !== 'none') s += `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="none" stroke="${stroke}" stroke-width="${it.strokeWidth}"${op}/>`;
      break;
    }
    case 'text': {
      if (it.fill !== 'none' || it.stroke !== 'none') s += `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" ${paint(doc, it)}/>`;
      const fl = ctx.frame(it, fromMaster ? pageNum : null);
      s += `<g transform="translate(${b.x} ${b.y})"${op}>${textSvg(doc, fl)}</g>`;
      if (edit && fl && fl.overflow && !fromMaster) {
        const z = 9;
        s += `<g class="overflow"><rect x="${b.x + b.w - z}" y="${b.y + b.h - z}" width="${z}" height="${z}" fill="#fff" stroke="#e5383b" stroke-width="1"/><path d="M${b.x + b.w - z / 2} ${b.y + b.h - z + 2}v${z - 4}M${b.x + b.w - z + 2} ${b.y + b.h - z / 2}h${z - 4}" stroke="#e5383b" stroke-width="1.2"/></g>`;
      }
      break;
    }
  }
  if (edit && it.type !== 'line') {
    const col = (doc.layers.find((l) => l.id === it.layerId) || {}).color || '#4f8cff';
    s += `<rect class="edge" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="none" stroke="${fromMaster ? '#9aa3b5' : col}" stroke-opacity="${fromMaster ? 0.35 : 0.45}" stroke-width="0.5" vector-effect="non-scaling-stroke" stroke-dasharray="${fromMaster ? '3 3' : 'none'}"/>`;
  }
  return s + '</g>';
}

export function guidesSvg(doc) {
  const s = doc.setup;
  const m = s.margins;
  const vb = 'vector-effect="non-scaling-stroke"';
  let g = `<rect x="${-s.bleed}" y="${-s.bleed}" width="${s.width + 2 * s.bleed}" height="${s.height + 2 * s.bleed}" fill="none" stroke="#ff4d4d" stroke-width="0.75" ${vb}/>`;
  g += `<rect x="${m.left}" y="${m.top}" width="${s.width - m.left - m.right}" height="${s.height - m.top - m.bottom}" fill="none" stroke="#d63cf0" stroke-width="0.75" ${vb}/>`;
  const innerW = s.width - m.left - m.right;
  const cols = Math.max(1, s.columns);
  const colW = (innerW - (cols - 1) * s.gutter) / cols;
  for (let c = 1; c < cols; c++) {
    const x1 = m.left + c * colW + (c - 1) * s.gutter;
    const x2 = x1 + s.gutter;
    for (const x of [x1, x2]) g += `<line x1="${x}" y1="${m.top}" x2="${x}" y2="${s.height - m.bottom}" stroke="#8b6cf0" stroke-width="0.75" ${vb}/>`;
  }
  return `<g class="guides" pointer-events="none">${g}</g>`;
}

/** Contenu SVG d'une page (ou d'un gabarit) en coordonnées page. */
export function pageContentSvg(doc, ctx, target, { edit = true, guides = true } = {}) {
  const s = doc.setup;
  const isMaster = target.kind === 'master';
  const container = isMaster ? doc.masters[target.index] : doc.pages[target.index];
  if (!container) return '';
  const master = isMaster ? null : doc.masters.find((mm) => mm.id === container.masterId);
  const pageNum = isMaster ? null : target.index + 1;
  let out = `<rect class="paper" x="0" y="0" width="${s.width}" height="${s.height}" fill="#fff"/>`;
  out += `<clipPath id="pageclip_${target.kind}${target.index}"><rect x="${-s.bleed}" y="${-s.bleed}" width="${s.width + 2 * s.bleed}" height="${s.height + 2 * s.bleed}"/></clipPath>`;
  out += `<g clip-path="${edit ? '' : `url(#pageclip_${target.kind}${target.index})`}">`;
  for (const { item, fromMaster } of drawOrder(doc, container, master)) out += itemSvg(doc, item, { ctx, pageNum: isMaster ? '#' : pageNum, edit, fromMaster });
  out += '</g>';
  if (guides) out += guidesSvg(doc);
  return out;
}

export function thumbnailSvg(doc, ctx, target, maxW = 120) {
  const s = doc.setup;
  const scale = maxW / s.width;
  const w = maxW, h = s.height * scale;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${s.width} ${s.height}" style="pointer-events:none">${pageContentSvg(doc, ctx, target, { edit: false, guides: false })}</svg>`;
}
