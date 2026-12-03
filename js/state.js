// État global de l'application, historique et sauvegarde automatique.
import { LayoutContext } from './render.js';
import { saveDoc, setLastId } from './storage.js';
import { cleanup } from './model.js';

export const S = {
  doc: null,
  docId: null,
  target: { kind: 'page', index: 0 },
  sel: null,
  tool: 'select',
  zoom: 1,
  pan: { x: 0, y: 0 },
  showGuides: true,
  preview: false,
  linking: false,
  activeLayer: null,
  dockTab: 'pages',
  editStyle: { para: null, char: null, swatch: null },
  editingStory: null,
};

const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);

let _ctx = null;
export const ctx = () => (_ctx ||= new LayoutContext(S.doc));
export const invalidate = () => { _ctx = null; };

/** Notifie un changement. scope: 'all' | 'canvas' (rendu du plan de travail seulement) */
export function emit(scope = 'all') {
  invalidate();
  for (const fn of listeners) fn(scope);
}

// ---- Historique (instantanés JSON sans les images, qui sont stockées une seule fois) ----
let history = [];
let future = [];
let lastSnap = null;

function snapshot() {
  const { assets, ...rest } = S.doc;
  return JSON.stringify(rest);
}

export function resetHistory() { history = []; future = []; lastSnap = snapshot(); }

export function commit(scope = 'all') {
  const snap = snapshot();
  if (snap !== lastSnap) {
    if (lastSnap) history.push(lastSnap);
    if (history.length > 120) history.shift();
    lastSnap = snap;
    future = [];
    scheduleSave();
  }
  emit(scope);
}

function restore(snap) {
  const assets = S.doc.assets;
  S.doc = JSON.parse(snap);
  S.doc.assets = assets;
  fixTarget();
}

export function undo() {
  if (!history.length) return false;
  future.push(lastSnap);
  lastSnap = history.pop();
  restore(lastSnap);
  scheduleSave();
  emit();
  return true;
}

export function redo() {
  if (!future.length) return false;
  history.push(lastSnap);
  lastSnap = future.pop();
  restore(lastSnap);
  scheduleSave();
  emit();
  return true;
}

export const canUndo = () => history.length > 0;
export const canRedo = () => future.length > 0;

export function fixTarget() {
  const d = S.doc;
  const list = S.target.kind === 'master' ? d.masters : d.pages;
  if (S.target.index >= list.length) S.target = { kind: 'page', index: Math.max(0, d.pages.length - 1) };
  if (!d.layers.find((l) => l.id === S.activeLayer)) S.activeLayer = d.layers[0].id;
  if (S.sel && !container().items.find((i) => i.id === S.sel)) S.sel = null;
}

// ---- Accès pratiques ----
export const container = () => (S.target.kind === 'master' ? S.doc.masters[S.target.index] : S.doc.pages[S.target.index]);
export const selected = () => (S.sel ? container().items.find((i) => i.id === S.sel) || null : null);
export const layerOf = (it) => S.doc.layers.find((l) => l.id === it.layerId);

// ---- Sauvegarde automatique ----
let saveTimer = null;
export function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 700);
}
export async function saveNow() {
  clearTimeout(saveTimer);
  if (!S.doc || !S.docId) return;
  cleanup(S.doc, { assets: false });
  try { await saveDoc(S.docId, S.doc); setLastId(S.docId); }
  catch (e) { console.error(e); toast('Échec de la sauvegarde locale : ' + e.message); }
}

// ---- Notifications ----
let toastTimer;
export function toast(msg, ms = 2200) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}
