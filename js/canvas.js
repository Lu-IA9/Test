// Plan de travail : rendu, navigation (pan / pincement) et manipulation des blocs.
import { S, ctx, emit, commit, container, selected, layerOf, toast } from './state.js';
import { pageContentSvg, bbox, drawOrder, esc } from './render.js';
import { makeTextFrame, makeShape, fromMM, uid } from './model.js';

const $ = (s) => document.querySelector(s);
let svg, world, overlay, stage;
const hooks = { openEditor: () => {}, placeImage: () => {}, link: () => {} };
export const setCanvasHooks = (h) => Object.assign(hooks, h);

let snapLines = [];
let rubber = null;

export function initCanvas() {
  svg = $('#canvas'); world = $('#world'); overlay = $('#overlay'); stage = $('#stage');
  svg.addEventListener('pointerdown', onDown);
  svg.addEventListener('pointermove', onMove);
  svg.addEventListener('pointerup', onUp);
  svg.addEventListener('pointercancel', onUp);
  svg.addEventListener('wheel', onWheel, { passive: false });
  // Empêche le zoom de page natif de Safari (gesturestart)
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  new ResizeObserver(() => { if (!S._fitted && S.doc) { zoomFit(); S._fitted = true; } else renderCanvas(); }).observe(stage);
}

// ---------- Vue ----------
export function zoomFit() {
  const r = stage.getBoundingClientRect();
  const s = S.doc.setup;
  const pad = 48;
  S.zoom = Math.max(0.05, Math.min((r.width - pad * 2) / s.width, (r.height - pad * 2) / s.height));
  S.pan = { x: (r.width - s.width * S.zoom) / 2, y: (r.height - s.height * S.zoom) / 2 };
  renderCanvas();
  updateZoomLabel();
}

export function zoomBy(f, cx, cy) {
  const r = stage.getBoundingClientRect();
  if (cx === undefined) { cx = r.width / 2; cy = r.height / 2; }
  const nz = Math.max(0.05, Math.min(32, S.zoom * f));
  S.pan.x = cx - (cx - S.pan.x) * (nz / S.zoom);
  S.pan.y = cy - (cy - S.pan.y) * (nz / S.zoom);
  S.zoom = nz;
  renderCanvas();
  updateZoomLabel();
}

function updateZoomLabel() {
  // 100 % = taille réelle approximative (1 pt doc = 1 px CSS × 96/72)
  $('#zoomLabel').textContent = Math.round((S.zoom * 72) / 96 * 100) + ' %';
}

function toPage(e) {
  const r = svg.getBoundingClientRect();
  return { x: (e.clientX - r.left - S.pan.x) / S.zoom, y: (e.clientY - r.top - S.pan.y) / S.zoom };
}

// ---------- Rendu ----------
export function renderCanvas() {
  if (!S.doc) return;
  const tf = `translate(${S.pan.x} ${S.pan.y}) scale(${S.zoom})`;
  world.setAttribute('transform', tf);
  overlay.setAttribute('transform', tf);
  const s = S.doc.setup;
  const edit = !S.preview && S.showGuides;
  let html = `<rect x="${3 / S.zoom}" y="${4 / S.zoom}" width="${s.width}" height="${s.height}" fill="rgba(0,0,0,.35)"/>`;
  html += pageContentSvg(S.doc, ctx(), S.target, { edit, guides: edit });
  if (S.preview) {
    // Masque le fond perdu en aperçu
    const big = 1e5;
    html += `<path fill="#2b2f38" fill-rule="evenodd" d="M${-big} ${-big}H${big}V${big}H${-big}Z M0 0V${s.height}H${s.width}V0Z"/>`;
  }
  world.innerHTML = html;
  renderOverlay();
  const t = S.target;
  $('#pageIndicator').textContent = t.kind === 'master' ? `Gabarit : ${S.doc.masters[t.index].name}` : `Page ${t.index + 1} / ${S.doc.pages.length}`;
}

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
function handlePoints(it) {
  if (it.type === 'line') return [['p1', it.x, it.y], ['p2', it.x + it.w, it.y + it.h]];
  const b = bbox(it);
  const pos = { nw: [0, 0], n: [0.5, 0], ne: [1, 0], e: [1, 0.5], se: [1, 1], s: [0.5, 1], sw: [0, 1], w: [0, 0.5] };
  return HANDLES.map((h) => [h, b.x + pos[h][0] * b.w, b.y + pos[h][1] * b.h]);
}

export function renderOverlay() {
  const z = S.zoom;
  let o = '';
  const it = selected();
  if (it) {
    const b = bbox(it);
    const col = (layerOf(it) || {}).color || '#4f8cff';
    if (it.type !== 'line') o += `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="none" stroke="${col}" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`;
    // Fils de chaînage du texte
    if (it.type === 'text') o += threadsSvg(it);
    const hs = 11 / z;
    for (const [, x, y] of handlePoints(it)) o += `<rect x="${x - hs / 2}" y="${y - hs / 2}" width="${hs}" height="${hs}" fill="#fff" stroke="${col}" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`;
  }
  for (const l of snapLines) {
    o += l.axis === 'x'
      ? `<line x1="${l.v}" y1="-10000" x2="${l.v}" y2="10000" stroke="#00d1c1" stroke-width="1" vector-effect="non-scaling-stroke"/>`
      : `<line x1="-10000" y1="${l.v}" x2="10000" y2="${l.v}" stroke="#00d1c1" stroke-width="1" vector-effect="non-scaling-stroke"/>`;
  }
  if (rubber) {
    const r = rubber;
    o += r.tool === 'line'
      ? `<line x1="${r.x1}" y1="${r.y1}" x2="${r.x2}" y2="${r.y2}" stroke="#4f8cff" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`
      : `<rect x="${Math.min(r.x1, r.x2)}" y="${Math.min(r.y1, r.y2)}" width="${Math.abs(r.x2 - r.x1)}" height="${Math.abs(r.y2 - r.y1)}" fill="rgba(79,140,255,.08)" stroke="#4f8cff" stroke-width="1" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>`;
    const wmm = Math.abs(r.x2 - r.x1) / fromMM(1), hmm = Math.abs(r.y2 - r.y1) / fromMM(1);
    o += `<text x="${Math.max(r.x1, r.x2) + 6 / z}" y="${Math.max(r.y1, r.y2) + 14 / z}" font-size="${11 / z}" fill="#fff" stroke="#000" stroke-width="${3 / z}" paint-order="stroke" font-family="-apple-system, sans-serif">${esc(wmm.toFixed(1))} × ${esc(hmm.toFixed(1))} mm</text>`;
  }
  overlay.innerHTML = o;
}

function threadsSvg(it) {
  const st = S.doc.stories[it.storyId];
  if (!st || st.frames.length < 2) return '';
  const here = container().items;
  let o = '';
  for (let i = 0; i < st.frames.length - 1; i++) {
    const a = here.find((x) => x.id === st.frames[i]);
    const b = here.find((x) => x.id === st.frames[i + 1]);
    if (!a || !b) continue;
    const A = bbox(a), B = bbox(b);
    o += `<path d="M${A.x + A.w} ${A.y + A.h} L${B.x} ${B.y}" stroke="#4f8cff" stroke-width="1" stroke-dasharray="5 3" vector-effect="non-scaling-stroke" fill="none"/>`;
    o += `<circle cx="${B.x}" cy="${B.y}" r="${4 / S.zoom}" fill="#4f8cff"/>`;
  }
  return o;
}

// ---------- Tests de sélection ----------
function selectableItems() {
  const c = container();
  return drawOrder(S.doc, c, null).filter(({ item }) => { const L = layerOf(item); return L && !L.locked; }).map((x) => x.item).reverse();
}

function distToSeg(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function hitItem(p) {
  const tol = 8 / S.zoom;
  for (const it of selectableItems()) {
    if (it.type === 'line') { if (distToSeg(p, { x: it.x, y: it.y }, { x: it.x + it.w, y: it.y + it.h }) <= tol) return it; continue; }
    const b = bbox(it);
    if (p.x >= b.x - tol / 2 && p.x <= b.x + b.w + tol / 2 && p.y >= b.y - tol / 2 && p.y <= b.y + b.h + tol / 2) return it;
  }
  return null;
}

function hitHandle(p, px = 16) {
  const it = selected();
  if (!it) return null;
  const tol = px / S.zoom; // zone tactile généreuse
  let best = null, bd = Infinity;
  for (const [h, x, y] of handlePoints(it)) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < tol && d < bd) { best = h; bd = d; }
  }
  return best;
}

// ---------- Magnétisme ----------
function snapTargets(exclude) {
  const s = S.doc.setup, m = s.margins;
  const xs = [0, s.width, s.width / 2, m.left, s.width - m.right];
  const ys = [0, s.height, s.height / 2, m.top, s.height - m.bottom];
  const innerW = s.width - m.left - m.right, cols = Math.max(1, s.columns);
  const colW = (innerW - (cols - 1) * s.gutter) / cols;
  for (let c = 1; c < cols; c++) { const x1 = m.left + c * colW + (c - 1) * s.gutter; xs.push(x1, x1 + s.gutter); }
  xs.push(-s.bleed, s.width + s.bleed); ys.push(-s.bleed, s.height + s.bleed);
  const c = container();
  const master = S.target.kind === 'page' ? S.doc.masters.find((mm) => mm.id === c.masterId) : null;
  for (const it of [...c.items, ...(master ? master.items : [])]) {
    if (it.id === exclude) continue;
    const b = bbox(it);
    xs.push(b.x, b.x + b.w, b.x + b.w / 2);
    ys.push(b.y, b.y + b.h, b.y + b.h / 2);
  }
  return { xs, ys };
}

function snap1(vals, targets) {
  const th = 7 / S.zoom;
  let best = null;
  for (const v of vals) for (const t of targets) {
    const d = t - v;
    if (Math.abs(d) <= th && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, v: t };
  }
  return best;
}

// ---------- Interaction ----------
const pointers = new Map();
let op = null;
let lastTap = { id: null, t: 0 };
let spaceDown = false;
window.addEventListener('keydown', (e) => { if (e.code === 'Space' && !isTyping()) spaceDown = true; });
window.addEventListener('keyup', (e) => { if (e.code === 'Space') spaceDown = false; });
const isTyping = () => { const a = document.activeElement; return a && (a.isContentEditable || /INPUT|SELECT|TEXTAREA/.test(a.tagName)); };

function onDown(e) {
  svg.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (document.activeElement && document.activeElement !== document.body && !document.activeElement.isContentEditable) document.activeElement.blur();

  if (pointers.size === 2) {
    // Pincement : annule l'opération en cours
    if (op && op.restore) op.restore();
    rubber = null; snapLines = [];
    const [a, b] = [...pointers.values()];
    op = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), mid0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, z0: S.zoom, pan0: { ...S.pan } };
    renderCanvas();
    return;
  }
  if (pointers.size > 2) return;

  const p = toPage(e);
  if (S.linking) { const hit = hitItem(p); hooks.link(hit); return; }

  const tool = e.button === 1 || spaceDown ? 'hand' : S.tool;
  if (tool === 'hand') { op = panOp(e); return; }

  if (tool === 'select') {
    const hit = hitItem(p);
    // Double-tap prioritaire (sinon les poignées d'un petit bloc intercepteraient le 2e tap)
    let dbl = false;
    if (hit) {
      const now = Date.now();
      dbl = lastTap.id === hit.id && now - lastTap.t < 400 && S.sel === hit.id;
      lastTap = { id: hit.id, t: dbl ? 0 : now };
      if (dbl && hit.type === 'text') { hooks.openEditor(hit.id); return; }
      if (dbl && hit.type === 'image') { op = { type: 'tapImage', id: hit.id }; return; }
    }
    // Poignées : zone large hors du bloc (le doigt déborde), réduite à l'intérieur ou au-dessus d'un autre bloc
    const cur = selected();
    const b = cur && bbox(cur);
    const inside = b && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
    const h = hitHandle(p, hit && cur && hit.id !== cur.id && !inside ? 5 : inside ? 8 : 16);
    if (h) { op = resizeOp(cur, h, p); return; }
    if (hit) {
      if (S.sel !== hit.id) { S.sel = hit.id; emit('sel'); }
      op = moveOp(hit, p);
      return;
    }
    if (S.sel) { S.sel = null; emit('sel'); }
    op = panOp(e);
    return;
  }

  if (tool === 'text') {
    const hit = hitItem(p);
    if (hit && hit.type === 'text') { S.sel = hit.id; emit('sel'); hooks.openEditor(hit.id); return; }
  }
  // Outils de création
  const sp = snapPoint(p);
  op = { type: 'draw', tool, x1: sp.x, y1: sp.y, moved: false, sx: e.clientX, sy: e.clientY };
  rubber = { tool, x1: sp.x, y1: sp.y, x2: sp.x, y2: sp.y };
}

function snapPoint(p) {
  const { xs, ys } = snapTargets(null);
  const sx = snap1([p.x], xs), sy = snap1([p.y], ys);
  snapLines = [];
  if (sx) snapLines.push({ axis: 'x', v: sx.v });
  if (sy) snapLines.push({ axis: 'y', v: sy.v });
  return { x: sx ? sx.v : p.x, y: sy ? sy.v : p.y };
}

function panOp(e) { return { type: 'pan', sx: e.clientX, sy: e.clientY, pan0: { ...S.pan } }; }

function moveOp(it, p) {
  const orig = { x: it.x, y: it.y };
  return {
    type: 'move', id: it.id, p0: p, orig, moved: false, targets: snapTargets(it.id),
    restore: () => { Object.assign(it, orig); },
  };
}

function resizeOp(it, h, p) {
  const orig = { x: it.x, y: it.y, w: it.w, h: it.h };
  return { type: 'resize', id: it.id, h, p0: p, orig, targets: snapTargets(it.id), restore: () => Object.assign(it, orig), moved: false };
}

function onMove(e) {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (!op) return;
  const p = toPage(e);

  switch (op.type) {
    case 'pinch': {
      if (pointers.size < 2) return;
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const r = svg.getBoundingClientRect();
      const nz = Math.max(0.05, Math.min(32, op.z0 * (d / op.d0)));
      const m0x = op.mid0.x - r.left, m0y = op.mid0.y - r.top;
      // point de page sous le milieu initial reste sous le milieu courant
      const px = (m0x - op.pan0.x) / op.z0, py = (m0y - op.pan0.y) / op.z0;
      S.zoom = nz;
      S.pan = { x: mid.x - r.left - px * nz, y: mid.y - r.top - py * nz };
      renderCanvas(); updateZoomLabel();
      break;
    }
    case 'pan':
      S.pan = { x: op.pan0.x + e.clientX - op.sx, y: op.pan0.y + e.clientY - op.sy };
      renderCanvas();
      break;
    case 'move': {
      const it = container().items.find((i) => i.id === op.id);
      if (!it) return;
      let dx = p.x - op.p0.x, dy = p.y - op.p0.y;
      if (!op.moved && Math.hypot(dx, dy) * S.zoom < 4) return;
      op.moved = true;
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      const b0 = bbox({ ...it, x: op.orig.x, y: op.orig.y });
      const nx = b0.x + dx, ny = b0.y + dy;
      const sx = snap1([nx, nx + b0.w / 2, nx + b0.w], op.targets.xs);
      const sy = snap1([ny, ny + b0.h / 2, ny + b0.h], op.targets.ys);
      snapLines = [];
      if (sx) { dx += sx.d; snapLines.push({ axis: 'x', v: sx.v }); }
      if (sy) { dy += sy.d; snapLines.push({ axis: 'y', v: sy.v }); }
      it.x = op.orig.x + dx; it.y = op.orig.y + dy;
      emit('canvas');
      break;
    }
    case 'resize': {
      const it = container().items.find((i) => i.id === op.id);
      if (!it) return;
      op.moved = true;
      resize(it, op, p, e.shiftKey);
      emit('canvas');
      break;
    }
    case 'draw': {
      if (Math.hypot(e.clientX - op.sx, e.clientY - op.sy) > 6) op.moved = true;
      const sp = snapPoint(p);
      let x2 = sp.x, y2 = sp.y;
      if (e.shiftKey) {
        const d = Math.max(Math.abs(x2 - op.x1), Math.abs(y2 - op.y1));
        if (op.tool === 'line') { if (Math.abs(x2 - op.x1) > Math.abs(y2 - op.y1)) y2 = op.y1; else x2 = op.x1; }
        else { x2 = op.x1 + Math.sign(x2 - op.x1 || 1) * d; y2 = op.y1 + Math.sign(y2 - op.y1 || 1) * d; }
      }
      rubber = { tool: op.tool, x1: op.x1, y1: op.y1, x2, y2 };
      renderOverlay();
      break;
    }
  }
}

function resize(it, op, p, keepRatio) {
  const o = op.orig;
  const { xs, ys } = op.targets;
  const sx = snap1([p.x], xs), sy = snap1([p.y], ys);
  snapLines = [];
  const px = sx ? sx.v : p.x, py = sy ? sy.v : p.y;
  if (sx) snapLines.push({ axis: 'x', v: sx.v });
  if (sy) snapLines.push({ axis: 'y', v: sy.v });
  if (it.type === 'line') {
    if (op.h === 'p1') { const x2 = o.x + o.w, y2 = o.y + o.h; it.x = px; it.y = py; it.w = x2 - px; it.h = y2 - py; }
    else { it.w = px - o.x; it.h = py - o.y; }
    return;
  }
  const b = bbox(o);
  let L = b.x, T = b.y, R = b.x + b.w, B = b.y + b.h;
  if (op.h.includes('w')) L = px;
  if (op.h.includes('e')) R = px;
  if (op.h.includes('n')) T = py;
  if (op.h.includes('s')) B = py;
  if (keepRatio && op.h.length === 2) {
    const ratio = b.w / b.h;
    const w = Math.abs(R - L), h = Math.abs(B - T);
    if (w / h > ratio) { const nh = w / ratio; if (op.h.includes('n')) T = B - nh * Math.sign(B - T || 1); else B = T + nh * Math.sign(B - T || 1); }
    else { const nw = h * ratio; if (op.h.includes('w')) L = R - nw * Math.sign(R - L || 1); else R = L + nw * Math.sign(R - L || 1); }
  }
  it.x = Math.min(L, R); it.y = Math.min(T, B);
  it.w = Math.max(1, Math.abs(R - L)); it.h = Math.max(1, Math.abs(B - T));
}

function onUp(e) {
  pointers.delete(e.pointerId);
  if (!op) return;
  if (op.type === 'pinch') { if (pointers.size === 0) op = null; return; }
  const cur = op;
  op = null;
  snapLines = [];
  if (cur.type === 'move' || cur.type === 'resize') { if (cur.moved) commit(); else renderOverlay(); return; }
  if (cur.type === 'tapImage') { hooks.placeImage(cur.id); return; }
  if (cur.type === 'draw') { finishDraw(cur, e); return; }
  renderOverlay();
}

function targetLayer() {
  const L = S.doc.layers.find((l) => l.id === S.activeLayer);
  if (L && L.visible && !L.locked) return L.id;
  const any = S.doc.layers.find((l) => l.visible && !l.locked);
  return any ? any.id : null;
}

function finishDraw(cur, e) {
  const r = rubber; rubber = null;
  const layerId = targetLayer();
  if (!layerId) { toast('Aucun calque visible et déverrouillé'); renderOverlay(); return; }
  let x = Math.min(r.x1, r.x2), y = Math.min(r.y1, r.y2), w = Math.abs(r.x2 - r.x1), h = Math.abs(r.y2 - r.y1);
  const small = !cur.moved || (w * S.zoom < 8 && h * S.zoom < 8);
  const defaults = { text: [70, 40], frame: [60, 45], rect: [40, 30], ellipse: [35, 35], line: [50, 0] };
  if (small) { [w, h] = defaults[cur.tool].map(fromMM); x = r.x1; y = r.y1; }
  let it;
  if (cur.tool === 'text') it = makeTextFrame(S.doc, { x, y, w, h, layerId, paraStyle: 'ps_body' });
  else if (cur.tool === 'frame') it = makeShape('image', { x, y, w, h, layerId });
  else if (cur.tool === 'line') it = small ? makeShape('line', { x, y, w, h: 0, layerId }) : makeShape('line', { x: r.x1, y: r.y1, w: r.x2 - r.x1, h: r.y2 - r.y1, layerId });
  else it = makeShape(cur.tool, { x, y, w, h, layerId });
  container().items.push(it);
  S.sel = it.id;
  S.tool = 'select';
  commit();
  if (it.type === 'text') hooks.openEditor(it.id);
  if (it.type === 'image' && e.pointerType !== 'mouse') hooks.placeImage(it.id);
}

function onWheel(e) {
  e.preventDefault();
  const r = svg.getBoundingClientRect();
  if (e.ctrlKey || e.metaKey) zoomBy(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
  else { S.pan.x -= e.deltaX; S.pan.y -= e.deltaY; renderCanvas(); }
}

export function cancelOps() { op = null; rubber = null; snapLines = []; pointers.clear(); }
export { uid };
