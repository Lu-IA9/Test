// Point d'entrée : assemble l'application.
import { S, onChange, commit, emit, undo, redo, resetHistory, container, selected, saveNow, toast, fixTarget, canUndo, canRedo } from './state.js';
import { createDocument, makeTextFrame, makeShape, makeStory, uid, fromMM, cleanup, findItem } from './model.js';
import { initCanvas, renderCanvas, renderOverlay, zoomFit, zoomBy, setCanvasHooks, cancelOps } from './canvas.js';
import { renderTools, initTools, renderControl, initControl, renderDock, initDock, setPanelHooks } from './panels.js';
import { initEditor, openEditor, closeEditor, refreshEditorIfOpen, editorOpen } from './editor.js';
import { setupDialog, openDialog, exportDialog, promptDialog, confirmDialog } from './dialogs.js';
import { exportPdf } from './pdf.js';
import { listDocs, loadDoc, deleteDoc, getLastId, saveDoc } from './storage.js';

const $ = (s) => document.querySelector(s);

// ---------- Rendu ----------
let raf = null;
onChange((scope) => {
  if (scope === 'canvas') { if (!raf) raf = requestAnimationFrame(() => { raf = null; renderCanvas(); }); return; }
  renderCanvas();
  renderControl();
  renderTools();
  if (scope !== 'sel' || S.dockTab === 'layers') renderDock();
  if (scope === 'all') refreshEditorIfOpen();
  $('#docName').value = S.doc.name;
  $('[data-act=undo]').disabled = !canUndo();
  $('[data-act=redo]').disabled = !canRedo();
  $('#guidesBtn').classList.toggle('on', S.showGuides && !S.preview);
  $('#previewBtn').classList.toggle('on', S.preview);
  $('#stage').classList.toggle('linking', S.linking);
});

// ---------- Document ----------
function demoDocument() {
  const d = createDocument({ name: 'Bienvenue dans Cicero', columns: 2 });
  const s = d.setup, m = s.margins, L = d.layers[0].id;
  const innerW = s.width - m.left - m.right;
  const colW = (innerW - s.gutter) / 2;
  const p = d.pages[0];
  p.items.push({ ...makeShape('rect', { x: -s.bleed, y: -s.bleed, w: s.width + 2 * s.bleed, h: fromMM(70) + s.bleed, layerId: L }), fill: 'sw_blue' });
  const title = makeTextFrame(d, { x: m.left, y: m.top + fromMM(8), w: innerW, h: fromMM(40), layerId: L, text: 'Mise en page sur iPad', paraStyle: 'ps_title' });
  d.paraStyles.push({ ...d.paraStyles.find((x) => x.id === 'ps_title'), id: 'ps_title_inv', name: 'Titre inversé', color: 'paper' });
  d.stories[title.storyId].paragraphs[0].style = 'ps_title_inv';
  title.valign = 'bottom';
  p.items.push(title);
  const lorem = [
    ['ps_sub', 'Blocs chaînés'],
    ['ps_body', 'Ce texte coule d\'une colonne à l\'autre grâce au chaînage. Sélectionnez un bloc de texte puis touchez « Chaîner → » et désignez un autre bloc : le texte en excès s\'y déverse automatiquement. Le petit carré rouge signale un texte en excès.'],
    ['ps_body', 'Double-touchez un bloc pour ouvrir l\'éditeur de texte. Les styles de paragraphe et de caractère pilotent toute la typographie : modifiez un style dans le panneau Styles ¶ et tous les paragraphes qui l\'utilisent se recomposent.'],
    ['ps_sub', 'Gabarits et folios'],
    ['ps_body', 'Le gabarit A porte un folio automatique en pied de page. Insérez le marqueur de numéro de page depuis l\'éditeur de texte pour numéroter vos pages. Tout ce qui est posé sur un gabarit apparaît sur les pages qui l\'utilisent.'],
    ['ps_sub', 'Export'],
    ['ps_body', 'L\'export PDF est vectoriel, en couleurs CMJN, avec fond perdu et traits de coupe en option. Les documents sont enregistrés automatiquement sur l\'appareil et fonctionnent hors ligne.'],
  ];
  const sid = makeStory(d, '', 'ps_body');
  d.stories[sid].paragraphs = lorem.map(([st, t]) => ({ style: st, runs: [{ text: t, cs: null }] }));
  d.stories[sid].paragraphs[1].runs = [{ text: 'Ce texte coule d\'une colonne à l\'autre grâce au ', cs: null }, { text: 'chaînage', cs: 'cs_accent' }, { text: '. Sélectionnez un bloc de texte puis touchez « Chaîner → » et désignez un autre bloc : le texte en excès s\'y déverse automatiquement. Le petit carré rouge signale un texte en excès.', cs: null }];
  const top = fromMM(85);
  const f1 = makeTextFrame(d, { x: m.left, y: top, w: colW, h: s.height - m.bottom - top, layerId: L, storyId: sid });
  const img = makeShape('image', { x: m.left + colW + s.gutter, y: top, w: colW, h: fromMM(70), layerId: L });
  img.fill = 'sw_grey';
  const cap = makeTextFrame(d, { x: img.x, y: top + fromMM(72), w: colW, h: fromMM(10), layerId: L, text: 'Bloc image : double-touchez pour placer une photo.', paraStyle: 'ps_caption' });
  const f2 = makeTextFrame(d, { x: img.x, y: top + fromMM(86), w: colW, h: s.height - m.bottom - top - fromMM(86), layerId: L, storyId: sid });
  p.items.push(f1, img, cap, f2);
  return d;
}

async function loadInto(doc, id) {
  if (editorOpen()) closeEditor();
  cleanup(doc);
  S.doc = doc; S.docId = id;
  S.target = { kind: 'page', index: 0 }; S.sel = null; S.linking = false;
  S.activeLayer = doc.layers[0].id;
  fixTarget();
  resetHistory();
  emit();
  zoomFit();
  await saveNow();
}

async function newDocument() {
  const base = createDocument();
  const r = await setupDialog(base.setup, { isNew: true, name: 'Sans titre' });
  if (!r) return;
  await saveNow();
  const d = createDocument({ name: r.name || 'Sans titre' });
  Object.assign(d.setup, r.setup);
  // repositionne le folio du gabarit sur le nouveau format
  const folio = d.masters[0].items[0];
  Object.assign(folio, { x: r.setup.margins.left, y: r.setup.height - r.setup.margins.bottom + fromMM(4), w: r.setup.width - r.setup.margins.left - r.setup.margins.right });
  await loadInto(d, uid('doc'));
  toast('Document créé');
}

// ---------- Images ----------
let imageTarget = null;
function placeImage(itemId) {
  imageTarget = itemId;
  const inp = $('#fileImage');
  inp.value = '';
  inp.click();
}

function readImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const max = 2400;
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d');
      const png = file.type === 'image/png';
      if (!png) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); }
      g.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve({ data: c.toDataURL(png ? 'image/png' : 'image/jpeg', 0.88), w, h });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Format d\'image non pris en charge')); };
    img.src = url;
  });
}

async function onImageFile(file) {
  try {
    const asset = await readImage(file);
    const aid = uid('asset');
    S.doc.assets[aid] = asset;
    let it = imageTarget ? container().items.find((i) => i.id === imageTarget) : null;
    if (!it) {
      const s = S.doc.setup;
      const w = Math.min(s.width - s.margins.left - s.margins.right, fromMM(100));
      const h = w * (asset.h / asset.w);
      const layerId = S.doc.layers.find((l) => l.id === S.activeLayer && !l.locked && l.visible)?.id || S.doc.layers.find((l) => !l.locked && l.visible)?.id;
      if (!layerId) { toast('Aucun calque disponible'); return; }
      it = makeShape('image', { x: (s.width - w) / 2, y: (s.height - h) / 2, w, h, layerId });
      container().items.push(it);
    }
    it.assetId = aid;
    S.sel = it.id;
    commit();
  } catch (e) { toast(e.message); }
}

// ---------- Fichiers ----------
const safeName = (n) => (n || 'document').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 80);

async function shareOrDownload(blob, filename) {
  const file = new File([blob], filename, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ files: [file], title: filename }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

async function importFile(file) {
  try {
    const d = JSON.parse(await file.text());
    if (d.format !== 'cicero' || !Array.isArray(d.pages)) throw new Error('Fichier non reconnu');
    await saveNow();
    await loadInto(d, uid('doc'));
    toast('Document importé');
  } catch (e) { toast('Import impossible : ' + e.message); }
}

// ---------- Éléments ----------
function cloneItem(it, dx = 0, dy = 0) {
  const c = JSON.parse(JSON.stringify(it));
  c.id = uid('item'); c.x += dx; c.y += dy;
  if (c.type === 'text') {
    const src = S.doc.stories[it.storyId];
    const sid = makeStory(S.doc);
    S.doc.stories[sid].paragraphs = JSON.parse(JSON.stringify(src.frames.length > 1 ? [{ style: src.paragraphs[0]?.style || 'ps_base', runs: [] }] : src.paragraphs));
    S.doc.stories[sid].frames = [c.id];
    c.storyId = sid;
  }
  return c;
}

function removeItem(it) {
  const c = container();
  c.items = c.items.filter((i) => i.id !== it.id);
  if (it.type === 'text') {
    const st = S.doc.stories[it.storyId];
    if (st) { st.frames = st.frames.filter((f) => f !== it.id); if (!st.frames.length) delete S.doc.stories[it.storyId]; }
  }
}

function linkTo(target) {
  const src = selected();
  S.linking = false;
  if (!src || src.type !== 'text') { emit('sel'); return; }
  if (!target || target.type !== 'text') { toast('Chaînage annulé : touchez un bloc de texte'); emit('sel'); return; }
  if (target.storyId === src.storyId) { toast('Ce bloc fait déjà partie de ce fil'); emit('sel'); return; }
  const tst = S.doc.stories[target.storyId];
  if (tst.frames.length > 1) { toast('Ce bloc est déjà chaîné à un autre fil'); emit('sel'); return; }
  const sst = S.doc.stories[src.storyId];
  // Le texte éventuel du bloc cible est ajouté à la fin du fil
  const hasText = tst.paragraphs.some((p) => p.runs.some((r) => r.text.trim()));
  if (hasText) sst.paragraphs.push(...tst.paragraphs);
  delete S.doc.stories[target.storyId];
  target.storyId = src.storyId;
  sst.frames.splice(sst.frames.indexOf(src.id) + 1, 0, target.id);
  commit();
  toast('Blocs chaînés');
}

// ---------- Actions ----------
async function action(act) {
  const it = selected();
  switch (act) {
    case 'new': return newDocument();
    case 'open': {
      await saveNow();
      const r = await openDialog(await listDocs(), S.docId);
      if (!r) return;
      if (r.del) { if (await confirmDialog('Supprimer définitivement ce document de l\'appareil ?', 'Supprimer')) { await deleteDoc(r.del); toast('Document supprimé'); } return action('open'); }
      if (r.open && r.open !== S.docId) { const d = await loadDoc(r.open); if (d) await loadInto(d, r.open); }
      return;
    }
    case 'import': { const i = $('#fileDoc'); i.value = ''; i.click(); return; }
    case 'save-file': {
      await saveNow();
      const blob = new Blob([JSON.stringify(S.doc)], { type: 'application/json' });
      return shareOrDownload(blob, `${safeName(S.doc.name)}.cicero.json`);
    }
    case 'setup': {
      const r = await setupDialog(S.doc.setup);
      if (!r) return;
      Object.assign(S.doc.setup, r.setup);
      commit(); zoomFit(); return;
    }
    case 'export': {
      if (editorOpen()) closeEditor();
      const o = await exportDialog(S.doc.pages.length, S.target.kind === 'page' ? S.target.index : 0);
      if (!o) return;
      toast('Export en cours…');
      await new Promise((r) => setTimeout(r, 30));
      try {
        const blob = exportPdf(S.doc, o);
        await shareOrDownload(blob, `${safeName(S.doc.name)}.pdf`);
        toast('PDF exporté');
      } catch (e) { console.error(e); toast('Échec de l\'export : ' + e.message, 4000); }
      return;
    }
    case 'undo': undo(); return;
    case 'redo': redo(); return;
    case 'zoom-in': zoomBy(1.25); return;
    case 'zoom-out': zoomBy(0.8); return;
    case 'zoom-fit': zoomFit(); return;
    case 'toggle-guides': S.showGuides = !S.showGuides; S.preview = false; emit('sel'); return;
    case 'preview': S.preview = !S.preview; emit('sel'); return;
    case 'toggle-panels': $('#app').classList.toggle('no-dock'); setTimeout(renderCanvas, 0); return;
    case 'place': return placeImage(null);
    case 'place-into': if (it) placeImage(it.id); return;
    case 'edit-text': if (it) openEditor(it.id); return;
    case 'link': if (it) { S.linking = true; emit('sel'); } return;
    case 'unlink': {
      if (!it || it.type !== 'text') return;
      const st = S.doc.stories[it.storyId];
      st.frames = st.frames.filter((f) => f !== it.id);
      const sid = makeStory(S.doc, '', st.paragraphs[0]?.style || 'ps_base');
      S.doc.stories[sid].frames = [it.id];
      it.storyId = sid;
      commit(); toast('Bloc retiré du fil'); return;
    }
    case 'fit-frame': {
      const a = it && S.doc.assets[it.assetId];
      if (!a) return;
      it.h = it.w * (a.h / a.w); commit(); return;
    }
    case 'front': case 'back': {
      if (!it) return;
      const c = container();
      c.items = c.items.filter((i) => i !== it);
      if (act === 'front') c.items.push(it); else c.items.unshift(it);
      commit(); return;
    }
    case 'dup': {
      if (!it) return;
      const c = cloneItem(it, fromMM(5), fromMM(5));
      container().items.push(c); S.sel = c.id; commit(); return;
    }
    case 'del': {
      if (!it) return;
      if (editorOpen() && it.type === 'text' && S.editingStory === it.storyId) closeEditor();
      removeItem(it); S.sel = null; commit(); return;
    }
  }
}

// ---------- Clavier ----------
function onKey(e) {
  const typing = (() => { const a = document.activeElement; return a && (a.isContentEditable || /INPUT|SELECT|TEXTAREA/.test(a.tagName)); })();
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveNow().then(() => toast('Enregistré')); return; }
  if (mod && e.key.toLowerCase() === 'e' && !typing) { e.preventDefault(); action('export'); return; }
  if (mod && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
  if (typing) { if (e.key === 'Escape' && editorOpen()) closeEditor(); return; }
  if (e.key === 'Escape') { if (S.linking) { S.linking = false; emit('sel'); } else if (S.sel) { S.sel = null; emit('sel'); } return; }
  if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); action('dup'); return; }
  if (mod && (e.key === '=' || e.key === '+')) { e.preventDefault(); zoomBy(1.25); return; }
  if (mod && e.key === '-') { e.preventDefault(); zoomBy(0.8); return; }
  if (mod && e.key === '0') { e.preventDefault(); zoomFit(); return; }
  if (mod) return;
  const it = selected();
  if ((e.key === 'Backspace' || e.key === 'Delete') && it) { e.preventDefault(); action('del'); return; }
  if (it && e.key.startsWith('Arrow')) {
    e.preventDefault();
    const st = e.shiftKey ? 10 : 1;
    if (e.key === 'ArrowLeft') it.x -= st; if (e.key === 'ArrowRight') it.x += st;
    if (e.key === 'ArrowUp') it.y -= st; if (e.key === 'ArrowDown') it.y += st;
    commit(); return;
  }
  const tools = { v: 'select', t: 'text', f: 'frame', m: 'rect', l: 'ellipse', '\\': 'line', h: 'hand' };
  const tl = tools[e.key.toLowerCase()];
  if (tl) { S.tool = tl; S.linking = false; renderTools(); renderControl(); return; }
  if (e.key === 'w' || e.key === 'W') action('preview');
}

// ---------- Démarrage ----------
async function boot() {
  initCanvas(); initTools(); initControl(); initDock(); initEditor();
  setCanvasHooks({ openEditor, placeImage, link: linkTo });
  setPanelHooks({ action, placeImage, prompt: promptDialog, confirm: confirmDialog, fit: zoomFit, cloneItem });

  $('#appbar').addEventListener('click', (e) => { const b = e.target.closest('button[data-act]'); if (b) action(b.dataset.act); });
  $('#docName').addEventListener('change', (e) => { S.doc.name = e.target.value.trim() || 'Sans titre'; commit(); });
  $('#docName').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.blur(); });
  $('#fileImage').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) onImageFile(f); });
  $('#fileDoc').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) importFile(f); });
  window.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
  window.addEventListener('pagehide', () => saveNow());

  let doc = null, id = getLastId();
  try { if (id) doc = await loadDoc(id); } catch (e) { console.warn(e); }
  if (!doc) { doc = demoDocument(); id = uid('doc'); }
  await loadInto(doc, id);

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW', e));
  }
}

boot();

// Exposé pour le débogage et les tests automatisés
window.cicero = { S, action, exportPdf, renderOverlay, cancelOps, findItem, saveDoc };
