// Barre d'outils, panneau Contrôle (contextuel) et panneaux latéraux.
import { S, ctx, commit, emit, container, selected, toast } from './state.js';
import { FONTS, MM, uid, cmykToRgb, swatchCss, makeStory, findItem } from './model.js';
import { esc, thumbnailSvg } from './render.js';

const $ = (s) => document.querySelector(s);
const hooks = {};
export const setPanelHooks = (h) => Object.assign(hooks, h);

const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : null; };
const fmt = (v, d = 2) => String(+(+v).toFixed(d));
const toUnit = (pt, u) => (u === 'mm' ? pt / MM : pt);
const fromUnit = (v, u) => (u === 'mm' ? v * MM : v);

// ======================= Outils =======================
const ICONS = {
  select: '<path d="M6 3l12 9-5.5 1.2L15 20l-2.4 1-2.6-6.8L6 18z"/>',
  text: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
  frame: '<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M4 4l16 16M20 4L4 20"/>',
  rect: '<rect x="4" y="6" width="16" height="12" rx="1"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="8" ry="7"/>',
  line: '<path d="M5 19L19 5"/>',
  hand: '<path d="M8 12V6a1.5 1.5 0 013 0v5M11 11V4.5a1.5 1.5 0 013 0V11M14 11V6a1.5 1.5 0 013 0v8c0 4-2.8 7-6.5 7-2.6 0-4.3-1.5-5.5-3.5L3.3 13.6a1.5 1.5 0 012.5-1.6L8 14.5"/>',
  place: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M21 16l-5-5-8 8"/>',
};
const TOOLS = [
  ['select', 'Sélection (V)'], ['text', 'Texte (T)'], ['frame', 'Bloc image (F)'], ['rect', 'Rectangle (M)'], ['ellipse', 'Ellipse (L)'], ['line', 'Trait (\\)'], ['hand', 'Main (H)'],
];

export function renderTools() {
  const el = $('#tools');
  el.innerHTML = TOOLS.map(([id, t]) => `<button data-tool="${id}" title="${t}" class="${S.tool === id ? 'on' : ''}"><svg viewBox="0 0 24 24">${ICONS[id]}</svg></button>`).join('')
    + `<div class="sep"></div><button data-act="place" title="Placer une image"><svg viewBox="0 0 24 24">${ICONS.place}</svg></button>`;
}

export function initTools() {
  $('#tools').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tool) { S.tool = b.dataset.tool; S.linking = false; renderTools(); renderControl(); }
    if (b.dataset.act === 'place') hooks.placeImage(null);
  });
}

// ======================= Panneau Contrôle =======================
function field(label, key, value, unit = 'mm', w = 64) {
  return `<label>${label}<input data-k="${key}" data-u="${unit}" inputmode="decimal" value="${fmt(toUnit(value, unit))}" style="width:${w}px"></label>`;
}
function swatchOptions(value, allowNone = true) {
  return (allowNone ? `<option value="none"${value === 'none' ? ' selected' : ''}>[Aucune]</option>` : '')
    + S.doc.swatches.map((s) => `<option value="${s.id}"${s.id === value ? ' selected' : ''}>${esc(s.name)}</option>`).join('');
}
function chip(id) {
  const c = swatchCss(S.doc, id);
  return c === 'none' ? '<span class="chip none"></span>' : `<span class="chip" style="background:${c}"></span>`;
}
function swatchSel(label, key, value) {
  return `<label>${label} ${chip(value)}<select data-k="${key}" data-u="str">${swatchOptions(value)}</select></label>`;
}
const opts = (list, v) => list.map(([val, lbl]) => `<option value="${val}"${String(val) === String(v) ? ' selected' : ''}>${esc(lbl)}</option>`).join('');

const HINTS = {
  select: 'Touchez un bloc pour le sélectionner · double-touchez un bloc de texte pour l\'éditer · glissez dans le vide pour déplacer la vue · pincez pour zoomer',
  text: 'Tracez un bloc de texte, ou touchez un bloc existant pour éditer son texte',
  frame: 'Tracez un bloc image (ou touchez pour une taille par défaut)',
  rect: 'Tracez un rectangle · Maj pour un carré',
  ellipse: 'Tracez une ellipse · Maj pour un cercle',
  line: 'Tracez un trait · Maj pour contraindre',
  hand: 'Glissez pour déplacer la vue',
};

export function renderControl() {
  const el = $('#control');
  const it = selected();
  if (!it) {
    const t = S.target;
    const pageInfo = t.kind === 'master'
      ? `<span class="hint">Édition du gabarit <b>${esc(S.doc.masters[t.index].name)}</b> — les éléments apparaîtront sur toutes les pages qui l'utilisent.</span>`
      : '';
    el.innerHTML = `<div class="grp"><span class="hint">${HINTS[S.tool] || ''}</span></div>${pageInfo ? `<div class="grp">${pageInfo}</div>` : ''}`;
    return;
  }
  let h = '';
  h += `<div class="grp">${field('X', 'x', it.x)}${field('Y', 'y', it.y)}${field('L', 'w', it.w)}${field('H', 'h', it.h)}</div>`;
  if (it.type !== 'line') h += `<div class="grp">${swatchSel('Fond', 'fill', it.fill)}</div>`;
  h += `<div class="grp">${swatchSel('Contour', 'stroke', it.stroke)}${field('', 'strokeWidth', it.strokeWidth, 'pt', 48)}<span class="hint">pt</span></div>`;
  if (it.type === 'rect') h += `<div class="grp">${field('Arrondi', 'radius', it.radius || 0, 'mm', 52)}</div>`;
  if (it.type === 'text') {
    const st = S.doc.stories[it.storyId];
    const lay = ctx().story(it.storyId);
    const pos = st.frames.indexOf(it.id) + 1;
    h += `<div class="grp"><button data-act="edit-text" class="accent">Éditer le texte</button>
      <label>Style ¶ <select data-act-sel="story-style"><option value="">Tout le texte…</option>${opts(S.doc.paraStyles.map((p) => [p.id, p.name]), '')}</select></label></div>`;
    h += `<div class="grp"><label>Colonnes<input data-k="columns" data-u="int" inputmode="numeric" value="${it.columns}" style="width:44px"></label>${field('Gouttière', 'gutter', it.gutter, 'mm', 52)}${field('Marge int.', 'inset', it.inset, 'mm', 52)}
      <label>Alignement vert.<select data-k="valign" data-u="str">${opts([['top', 'Haut'], ['center', 'Centre'], ['bottom', 'Bas']], it.valign)}</select></label></div>`;
    h += `<div class="grp"><span class="hint">Bloc ${pos}/${st.frames.length}${lay && lay.overflow ? ' · <b style="color:#ff8a8c">texte en excès</b>' : ''}</span>
      <button data-act="link">Chaîner →</button>${st.frames.length > 1 ? '<button data-act="unlink">Déchaîner</button>' : ''}</div>`;
  }
  if (it.type === 'image') {
    h += `<div class="grp"><button data-act="place-into" class="accent">${it.assetId ? 'Remplacer l\'image' : 'Placer une image'}</button>
      <label>Ajustement<select data-k="fit" data-u="str">${opts([['fill', 'Remplir proportionnellement'], ['fit', 'Ajuster proportionnellement'], ['stretch', 'Étirer']], it.fit)}</select></label>
      ${it.assetId ? '<button data-act="fit-frame">Bloc ← image</button>' : ''}</div>`;
  }
  h += `<div class="grp"><label>Opacité<input data-k="opacity" data-u="int" inputmode="numeric" value="${it.opacity}" style="width:48px">%</label>
    <label>Calque<select data-k="layerId" data-u="str">${opts(S.doc.layers.map((l) => [l.id, l.name]), it.layerId)}</select></label></div>`;
  h += `<div class="grp"><button data-act="front" title="Premier plan">⤒</button><button data-act="back" title="Arrière-plan">⤓</button>
    <button data-act="dup" title="Dupliquer (⌘D)">Dupliquer</button><button data-act="del" class="danger" title="Supprimer">Supprimer</button></div>`;
  el.innerHTML = h;
}

export function initControl() {
  const el = $('#control');
  el.addEventListener('change', (e) => {
    const t = e.target;
    const it = selected();
    if (t.dataset.actSel === 'story-style' && it) {
      if (!t.value) return;
      for (const p of S.doc.stories[it.storyId].paragraphs) p.style = t.value;
      commit();
      return;
    }
    if (!t.dataset.k || !it) return;
    const k = t.dataset.k, u = t.dataset.u;
    let v;
    if (u === 'str') v = t.value;
    else {
      v = num(t.value);
      if (v === null) { renderControl(); return; }
      if (u === 'int') v = Math.round(v);
      else v = fromUnit(v, u);
    }
    if (k === 'columns') v = Math.max(1, Math.min(12, v));
    if (k === 'opacity') v = Math.max(0, Math.min(100, v));
    if ((k === 'w' || k === 'h') && it.type !== 'line') v = Math.max(1, v);
    it[k] = v;
    commit();
  });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur(); });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    hooks.action(b.dataset.act);
  });
}

// ======================= Dock =======================
const TABS = [['pages', 'Pages'], ['layers', 'Calques'], ['para', 'Styles ¶'], ['char', 'Styles A'], ['swatches', 'Nuancier']];

export function renderDock() {
  $('#dockTabs').innerHTML = TABS.map(([id, l]) => `<button data-tab="${id}" class="${S.dockTab === id ? 'on' : ''}">${l}</button>`).join('');
  const p = $('#dockPanel');
  const keepScroll = p.scrollTop;
  p.innerHTML = ({ pages: pagesPanel, layers: layersPanel, para: paraPanel, char: charPanel, swatches: swatchPanel })[S.dockTab]();
  p.scrollTop = keepScroll;
}

export function initDock() {
  $('#dockTabs').addEventListener('click', (e) => { const b = e.target.closest('[data-tab]'); if (b) { S.dockTab = b.dataset.tab; renderDock(); } });
  const p = $('#dockPanel');
  p.addEventListener('click', onDockClick);
  p.addEventListener('change', onDockChange);
  p.addEventListener('input', (e) => { if (e.target.type === 'range') onDockChange(e, true); });
  p.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur(); });
}

// ---------- Pages ----------
function pagesPanel() {
  const d = S.doc;
  const t = S.target;
  const c = ctx();
  let h = `<h3>Gabarits <button data-d="master-add">+ Gabarit</button></h3><div class="list masters">`;
  d.masters.forEach((m, i) => {
    const used = d.pages.filter((p) => p.masterId === m.id).length;
    h += `<div class="li ${t.kind === 'master' && t.index === i ? 'on' : ''}" data-d="master-go" data-i="${i}">
      <span class="badge">${esc(m.name.slice(0, 1))}</span><span class="name">${esc(m.name)}</span><span class="tag">${used} p.</span>
      <button data-d="master-rename" data-i="${i}" title="Renommer">✎</button>${d.masters.length > 1 ? `<button data-d="master-del" data-i="${i}" title="Supprimer">🗑</button>` : ''}</div>`;
  });
  h += '</div>';
  h += `<h3>Pages <span><button data-d="page-add">+ Page</button></span></h3>`;
  if (t.kind === 'page') {
    const pg = d.pages[t.index];
    h += `<div class="row"><label>Gabarit de la page ${t.index + 1}<select data-d="page-master">${opts([['', '[Sans]'], ...d.masters.map((m) => [m.id, m.name])], pg.masterId || '')}</select></label></div>
      <div class="row"><button data-d="page-up" ${t.index === 0 ? 'disabled' : ''}>↑</button><button data-d="page-down" ${t.index === d.pages.length - 1 ? 'disabled' : ''}>↓</button>
      <button data-d="page-dup">Dupliquer</button><button data-d="page-del" class="danger" ${d.pages.length < 2 ? 'disabled' : ''}>Supprimer</button></div>`;
  }
  h += '<div class="pages-grid">';
  d.pages.forEach((pg, i) => {
    const m = d.masters.find((mm) => mm.id === pg.masterId);
    h += `<div class="pthumb ${t.kind === 'page' && t.index === i ? 'on' : ''}" data-d="page-go" data-i="${i}"><div class="box">${thumbnailSvg(d, c, { kind: 'page', index: i }, 84)}</div><span class="lbl">${i + 1}${m ? ' · ' + esc(m.name.slice(0, 1)) : ''}</span></div>`;
  });
  return h + '</div>';
}

// ---------- Calques ----------
function layersPanel() {
  const d = S.doc;
  let h = `<h3>Calques <button data-d="layer-add">+ Calque</button></h3><p class="muted" style="margin:0 0 8px">Le calque du haut est au premier plan. Le calque actif (surligné) reçoit les nouveaux blocs.</p><div class="list">`;
  d.layers.forEach((L, i) => {
    h += `<div class="li ${S.activeLayer === L.id ? 'on' : ''}" data-d="layer-go" data-i="${i}">
      <span class="layer-dot" style="background:${L.color}"></span><span class="name">${esc(L.name)}</span>
      <button data-d="layer-vis" data-i="${i}" class="${L.visible ? '' : 'off'}" title="Visibilité">👁</button>
      <button data-d="layer-lock" data-i="${i}" class="${L.locked ? '' : 'off'}" title="Verrouillage">🔒</button></div>`;
  });
  h += '</div>';
  const i = d.layers.findIndex((l) => l.id === S.activeLayer);
  h += `<div class="row"><button data-d="layer-up" ${i <= 0 ? 'disabled' : ''}>↑</button><button data-d="layer-down" ${i >= d.layers.length - 1 ? 'disabled' : ''}>↓</button>
    <button data-d="layer-rename">Renommer</button><button data-d="layer-del" class="danger" ${d.layers.length < 2 ? 'disabled' : ''}>Supprimer</button></div>`;
  if (S.sel) h += `<div class="row"><button data-d="layer-move-sel">Déplacer la sélection sur ce calque</button></div>`;
  return h;
}

// ---------- Styles de paragraphe ----------
function paraPanel() {
  const d = S.doc;
  if (!d.paraStyles.find((p) => p.id === S.editStyle.para)) S.editStyle.para = d.paraStyles[0].id;
  let h = `<h3>Styles de paragraphe <button data-d="ps-add">+ Nouveau</button></h3><div class="list">`;
  for (const p of d.paraStyles) h += `<div class="li ${S.editStyle.para === p.id ? 'on' : ''}" data-d="ps-go" data-id="${p.id}"><span class="name">${esc(p.name)}</span><span class="tag">${FONTS.find((f) => f.id === p.font)?.label} ${fmt(p.size, 1)}/${fmt(p.leading, 1)}</span></div>`;
  h += '</div>';
  const p = d.paraStyles.find((x) => x.id === S.editStyle.para);
  const base = p.id === 'ps_base';
  h += `<div class="form" data-form="ps" data-id="${p.id}">
    <div class="full sample" style="font-family:${FONTS.find((f) => f.id === p.font).css};font-weight:${p.bold ? 700 : 400};font-style:${p.italic ? 'italic' : 'normal'};font-size:${Math.min(28, p.size * 1.3)}px;color:${swatchCss(d, p.color)};text-align:${p.align}">Portez ce vieux whisky au juge</div>
    <label>Nom</label><input type="text" data-f="name" value="${esc(p.name)}" ${base ? 'disabled' : ''}>
    <label>Police</label><select data-f="font">${opts(FONTS.map((f) => [f.id, f.label]), p.font)}</select>
    <label>Graisse</label><span class="row" style="margin:0"><label><input type="checkbox" data-f="bold" ${p.bold ? 'checked' : ''}> Gras</label><label><input type="checkbox" data-f="italic" ${p.italic ? 'checked' : ''}> Italique</label></span>
    <label>Corps (pt)</label><input data-f="size" data-n="pt" inputmode="decimal" value="${fmt(p.size)}">
    <label>Interlignage (pt)</label><input data-f="leading" data-n="pt" inputmode="decimal" value="${fmt(p.leading)}">
    <label>Approche (‰ cad.)</label><input data-f="tracking" data-n="int" inputmode="numeric" value="${p.tracking}">
    <label>Alignement</label><span class="seg">${[['left', '⟸'], ['center', '≡'], ['right', '⟹'], ['justify', '☰']].map(([a, l]) => `<button data-d="ps-align" data-v="${a}" class="${p.align === a ? 'on' : ''}" title="${a}">${l}</button>`).join('')}</span>
    <label>Retrait gauche (mm)</label><input data-f="indentLeft" data-n="mm" inputmode="decimal" value="${fmt(p.indentLeft / MM)}">
    <label>Retrait droit (mm)</label><input data-f="indentRight" data-n="mm" inputmode="decimal" value="${fmt(p.indentRight / MM)}">
    <label>Retrait 1re ligne (mm)</label><input data-f="indentFirst" data-n="mm" inputmode="decimal" value="${fmt(p.indentFirst / MM)}">
    <label>Espace avant (pt)</label><input data-f="spaceBefore" data-n="pt" inputmode="decimal" value="${fmt(p.spaceBefore)}">
    <label>Espace après (pt)</label><input data-f="spaceAfter" data-n="pt" inputmode="decimal" value="${fmt(p.spaceAfter)}">
    <label>Couleur</label><select data-f="color">${swatchOptions(p.color, false)}</select>
    ${base ? '' : '<div class="full row between"><span></span><button data-d="ps-del" class="danger">Supprimer le style</button></div>'}
  </div>`;
  return h;
}

// ---------- Styles de caractère ----------
function charPanel() {
  const d = S.doc;
  if (!d.charStyles.find((c) => c.id === S.editStyle.char)) S.editStyle.char = d.charStyles[1]?.id || d.charStyles[0].id;
  let h = `<h3>Styles de caractère <button data-d="cs-add">+ Nouveau</button></h3><p class="muted" style="margin:0 0 8px">Ne définissent que des écarts au style de paragraphe. Applicables depuis l'éditeur de texte.</p><div class="list">`;
  for (const c of d.charStyles) h += `<div class="li ${S.editStyle.char === c.id ? 'on' : ''}" data-d="cs-go" data-id="${c.id}"><span class="name">${esc(c.name)}</span></div>`;
  h += '</div>';
  const c = d.charStyles.find((x) => x.id === S.editStyle.char);
  if (c.locked) return h;
  const tri = (v) => (v === true ? '1' : v === false ? '0' : '');
  h += `<div class="form" data-form="cs" data-id="${c.id}">
    <label>Nom</label><input type="text" data-f="name" value="${esc(c.name)}">
    <label>Police</label><select data-f="font">${opts([['', '— hérité —'], ...FONTS.map((f) => [f.id, f.label])], c.font || '')}</select>
    <label>Gras</label><select data-f="bold" data-n="tri">${opts([['', '— hérité —'], ['1', 'Oui'], ['0', 'Non']], tri(c.bold))}</select>
    <label>Italique</label><select data-f="italic" data-n="tri">${opts([['', '— hérité —'], ['1', 'Oui'], ['0', 'Non']], tri(c.italic))}</select>
    <label>Corps (pt)</label><input data-f="size" data-n="opt" inputmode="decimal" placeholder="hérité" value="${c.size ?? ''}">
    <label>Approche</label><input data-f="tracking" data-n="opt" inputmode="numeric" placeholder="hérité" value="${c.tracking ?? ''}">
    <label>Couleur</label><select data-f="color">${opts([['', '— héritée —'], ...d.swatches.map((s) => [s.id, s.name])], c.color || '')}</select>
    <div class="full row between"><span></span><button data-d="cs-del" class="danger">Supprimer le style</button></div>
  </div>`;
  return h;
}

// ---------- Nuancier ----------
function swatchPanel() {
  const d = S.doc;
  if (!d.swatches.find((s) => s.id === S.editStyle.swatch)) S.editStyle.swatch = d.swatches[2]?.id || d.swatches[0].id;
  let h = `<h3>Nuancier (CMJN) <button data-d="sw-add">+ Nuance</button></h3><div class="list">`;
  for (const s of d.swatches) h += `<div class="li ${S.editStyle.swatch === s.id ? 'on' : ''}" data-d="sw-go" data-id="${s.id}"><span class="swatch-chip" style="background:${swatchCss(d, s.id)}"></span><span class="name">${esc(s.name)}</span><span class="tag">${s.c}/${s.m}/${s.y}/${s.k}</span></div>`;
  h += '</div>';
  const s = d.swatches.find((x) => x.id === S.editStyle.swatch);
  if (s.locked) return h + '<p class="muted">Nuance système, non modifiable.</p>';
  const [r, g, b] = cmykToRgb(s);
  h += `<div class="form" data-form="sw" data-id="${s.id}">
    <div class="full" style="height:36px;border-radius:6px;background:rgb(${r},${g},${b});border:1px solid #555"></div>
    <label>Nom</label><input type="text" data-f="name" value="${esc(s.name)}">
    ${[['c', 'Cyan'], ['m', 'Magenta'], ['y', 'Jaune'], ['k', 'Noir']].map(([k, l]) => `<label>${l}</label><span class="row" style="margin:0;flex-wrap:nowrap"><input type="range" min="0" max="100" data-f="${k}" value="${s[k]}" style="flex:1"><input data-f="${k}" data-n="int" inputmode="numeric" value="${s[k]}" style="width:52px"></span>`).join('')}
    <div class="full row between"><span class="muted">Aperçu écran approximatif (sans profil ICC)</span><button data-d="sw-del" class="danger">Supprimer</button></div>
  </div>`;
  return h;
}

// ---------- Actions du dock ----------
async function onDockClick(e) {
  const el = e.target.closest('[data-d]');
  if (!el) return;
  const a = el.dataset.d;
  const i = +el.dataset.i;
  const d = S.doc;
  if (el.tagName === 'BUTTON') e.stopPropagation();
  switch (a) {
    case 'master-go': S.target = { kind: 'master', index: i }; S.sel = null; emit(); hooks.fit(); break;
    case 'master-add': {
      const name = await hooks.prompt('Nom du gabarit', `${String.fromCharCode(65 + d.masters.length)}-Gabarit`);
      if (!name) return;
      d.masters.push({ id: uid('master'), name, items: [] });
      S.target = { kind: 'master', index: d.masters.length - 1 }; S.sel = null; commit(); break;
    }
    case 'master-rename': { const name = await hooks.prompt('Renommer le gabarit', d.masters[i].name); if (name) { d.masters[i].name = name; commit(); } break; }
    case 'master-del': {
      if (!(await hooks.confirm(`Supprimer le gabarit « ${d.masters[i].name} » ? Les pages qui l'utilisent n'auront plus de gabarit.`))) return;
      const id = d.masters[i].id;
      d.pages.forEach((p) => { if (p.masterId === id) p.masterId = null; });
      d.masters.splice(i, 1);
      S.target = { kind: 'page', index: 0 }; S.sel = null; commit(); break;
    }
    case 'page-go': S.target = { kind: 'page', index: i }; S.sel = null; emit(); hooks.fit(); break;
    case 'page-add': {
      const cur = S.target.kind === 'page' ? d.pages[S.target.index] : null;
      const at = S.target.kind === 'page' ? S.target.index + 1 : d.pages.length;
      d.pages.splice(at, 0, { id: uid('page'), masterId: cur ? cur.masterId : d.masters[0]?.id || null, items: [] });
      S.target = { kind: 'page', index: at }; S.sel = null; commit(); hooks.fit(); break;
    }
    case 'page-dup': {
      const src = d.pages[S.target.index];
      const copy = { id: uid('page'), masterId: src.masterId, items: src.items.map((it) => hooks.cloneItem(it)) };
      d.pages.splice(S.target.index + 1, 0, copy);
      S.target = { kind: 'page', index: S.target.index + 1 }; S.sel = null; commit(); break;
    }
    case 'page-del': {
      if (d.pages.length < 2) return;
      if (!(await hooks.confirm(`Supprimer la page ${S.target.index + 1} et son contenu ?`))) return;
      d.pages.splice(S.target.index, 1);
      S.target.index = Math.min(S.target.index, d.pages.length - 1); S.sel = null; commit(); break;
    }
    case 'page-up': case 'page-down': {
      const j = S.target.index, k = a === 'page-up' ? j - 1 : j + 1;
      if (k < 0 || k >= d.pages.length) return;
      [d.pages[j], d.pages[k]] = [d.pages[k], d.pages[j]];
      S.target.index = k; commit(); break;
    }
    case 'layer-go': S.activeLayer = d.layers[i].id; renderDock(); break;
    case 'layer-vis': d.layers[i].visible = !d.layers[i].visible; if (S.sel && !d.layers[i].visible) S.sel = null; commit(); break;
    case 'layer-lock': d.layers[i].locked = !d.layers[i].locked; if (d.layers[i].locked) S.sel = null; commit(); break;
    case 'layer-add': {
      const colors = ['#4f8cff', '#e5383b', '#3fb6a8', '#f4a261', '#9b5de5', '#2ec4b6', '#ff70a6'];
      const L = { id: uid('layer'), name: `Calque ${d.layers.length + 1}`, visible: true, locked: false, color: colors[d.layers.length % colors.length] };
      d.layers.unshift(L); S.activeLayer = L.id; commit(); break;
    }
    case 'layer-up': case 'layer-down': {
      const j = d.layers.findIndex((l) => l.id === S.activeLayer), k = a === 'layer-up' ? j - 1 : j + 1;
      if (k < 0 || k >= d.layers.length) return;
      [d.layers[j], d.layers[k]] = [d.layers[k], d.layers[j]]; commit(); break;
    }
    case 'layer-rename': { const L = d.layers.find((l) => l.id === S.activeLayer); const n = await hooks.prompt('Nom du calque', L.name); if (n) { L.name = n; commit(); } break; }
    case 'layer-del': {
      const j = d.layers.findIndex((l) => l.id === S.activeLayer);
      const L = d.layers[j];
      const dest = d.layers[j + 1] || d.layers[j - 1];
      if (!(await hooks.confirm(`Supprimer « ${L.name} » ? Ses éléments seront déplacés sur « ${dest.name} ».`))) return;
      for (const c of [...d.pages, ...d.masters]) c.items.forEach((it) => { if (it.layerId === L.id) it.layerId = dest.id; });
      d.layers.splice(j, 1); S.activeLayer = dest.id; commit(); break;
    }
    case 'layer-move-sel': { const it = selected(); if (it) { it.layerId = S.activeLayer; commit(); } break; }

    case 'ps-go': S.editStyle.para = el.dataset.id; renderDock(); break;
    case 'ps-add': {
      const src = d.paraStyles.find((p) => p.id === S.editStyle.para) || d.paraStyles[0];
      const n = { ...src, id: uid('ps'), name: `${src.name.replace(/^\[|\]$/g, '')} copie` };
      d.paraStyles.push(n); S.editStyle.para = n.id; commit(); break;
    }
    case 'ps-align': { const p = d.paraStyles.find((x) => x.id === S.editStyle.para); p.align = el.dataset.v; commit(); break; }
    case 'ps-del': {
      const p = d.paraStyles.find((x) => x.id === S.editStyle.para);
      if (!(await hooks.confirm(`Supprimer le style « ${p.name} » ? Les paragraphes concernés passeront en [Paragraphe standard].`))) return;
      Object.values(d.stories).forEach((st) => st.paragraphs.forEach((pp) => { if (pp.style === p.id) pp.style = 'ps_base'; }));
      d.paraStyles = d.paraStyles.filter((x) => x.id !== p.id); commit(); break;
    }
    case 'cs-go': S.editStyle.char = el.dataset.id; renderDock(); break;
    case 'cs-add': { const n = { id: uid('cs'), name: `Style de caractère ${d.charStyles.length}` }; d.charStyles.push(n); S.editStyle.char = n.id; commit(); break; }
    case 'cs-del': {
      const c = d.charStyles.find((x) => x.id === S.editStyle.char);
      if (!(await hooks.confirm(`Supprimer le style « ${c.name} » ?`))) return;
      Object.values(d.stories).forEach((st) => st.paragraphs.forEach((pp) => pp.runs.forEach((r) => { if (r.cs === c.id) r.cs = null; })));
      d.charStyles = d.charStyles.filter((x) => x.id !== c.id); commit(); break;
    }
    case 'sw-go': S.editStyle.swatch = el.dataset.id; renderDock(); break;
    case 'sw-add': { const n = { id: uid('sw'), name: 'Nouvelle nuance', c: 0, m: 50, y: 100, k: 0 }; d.swatches.push(n); S.editStyle.swatch = n.id; commit(); break; }
    case 'sw-del': {
      const s = d.swatches.find((x) => x.id === S.editStyle.swatch);
      if (!(await hooks.confirm(`Supprimer la nuance « ${s.name} » ? Elle sera remplacée par [Aucune] (fonds/contours) ou Noir (texte).`))) return;
      for (const c of [...d.pages, ...d.masters]) c.items.forEach((it) => { if (it.fill === s.id) it.fill = 'none'; if (it.stroke === s.id) it.stroke = 'none'; });
      d.paraStyles.forEach((p) => { if (p.color === s.id) p.color = 'black'; });
      d.charStyles.forEach((c) => { if (c.color === s.id) delete c.color; });
      d.swatches = d.swatches.filter((x) => x.id !== s.id); commit(); break;
    }
  }
}

function onDockChange(e, live = false) {
  const t = e.target;
  const d = S.doc;
  if (t.dataset.d === 'page-master') { d.pages[S.target.index].masterId = t.value || null; commit(); return; }
  const form = t.closest('[data-form]');
  if (!form || !t.dataset.f) return;
  const kind = form.dataset.form;
  const obj = kind === 'ps' ? d.paraStyles.find((x) => x.id === form.dataset.id) : kind === 'cs' ? d.charStyles.find((x) => x.id === form.dataset.id) : d.swatches.find((x) => x.id === form.dataset.id);
  const f = t.dataset.f, n = t.dataset.n;
  let v;
  if (t.type === 'checkbox') v = t.checked;
  else if (t.type === 'range') v = +t.value;
  else if (n === 'pt') v = num(t.value);
  else if (n === 'mm') { v = num(t.value); if (v !== null) v *= MM; }
  else if (n === 'int') { v = num(t.value); if (v !== null) v = Math.round(v); }
  else if (n === 'tri') v = t.value === '' ? undefined : t.value === '1';
  else if (n === 'opt') v = t.value.trim() === '' ? undefined : num(t.value);
  else v = t.value;
  if (v === null) { renderDock(); return; }
  if (kind === 'sw' && 'cmyk'.includes(f) && f.length === 1) v = Math.max(0, Math.min(100, v));
  if ((f === 'size' || f === 'leading') && kind === 'ps') v = Math.max(1, v);
  if (kind === 'cs' && (v === undefined || v === '')) delete obj[f]; else obj[f] = v;
  if (f === 'size' && kind === 'ps' && obj.leading < v) obj.leading = +(v * 1.2).toFixed(2);
  if (live) { emit('canvas'); return; }
  commit();
}

export { findItem, makeStory };
