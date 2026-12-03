// Éditeur d'histoire : édition du texte d'un fil de blocs chaînés, avec styles de paragraphe et de caractère.
import { S, emit, commit, ctx, toast } from './state.js';
import { fontCss, swatchCss, findItem, resolveStyle, PAGE_NUMBER_TOKEN } from './model.js';
import { esc } from './render.js';

const $ = (s) => document.querySelector(s);
let body, lastRange = null, inputTimer = null;
const BLOCK = /^(DIV|P|LI|H[1-6])$/;

export function initEditor() {
  body = $('#seBody');
  body.addEventListener('input', () => { clearTimeout(inputTimer); inputTimer = setTimeout(syncFromDom, 120); });
  body.addEventListener('paste', onPaste);
  document.addEventListener('selectionchange', () => {
    const sel = document.getSelection();
    if (sel.rangeCount && body.contains(sel.anchorNode)) { lastRange = sel.getRangeAt(0).cloneRange(); reflectSelection(); }
  });
  $('#storyEditor').addEventListener('click', (e) => {
    const b = e.target.closest('[data-se]');
    if (!b) return;
    if (b.dataset.se === 'close') closeEditor();
    if (b.dataset.se === 'folio') insertText(PAGE_NUMBER_TOKEN);
  });
  $('#sePara').addEventListener('change', (e) => applyParaStyle(e.target.value));
  $('#seChar').addEventListener('change', (e) => { applyCharStyle(e.target.value); e.target.value = ''; });
}

export function openEditor(itemId) {
  const f = findItem(S.doc, itemId);
  if (!f || f.item.type !== 'text') return;
  S.editingStory = f.item.storyId;
  $('#storyEditor').hidden = false;
  fillSelects();
  renderDom();
  updateInfo();
  setTimeout(() => {
    body.focus();
    const r = document.createRange();
    r.selectNodeContents(body.lastElementChild || body); r.collapse(false);
    const sel = document.getSelection(); sel.removeAllRanges(); sel.addRange(r);
  }, 30);
}

export function closeEditor() {
  if (!S.editingStory) return;
  clearTimeout(inputTimer);
  syncFromDom(true);
  S.editingStory = null;
  $('#storyEditor').hidden = true;
  body.blur();
  commit();
}

export const editorOpen = () => !!S.editingStory;

export function refreshEditorIfOpen() {
  if (!S.editingStory) return;
  if (!S.doc.stories[S.editingStory]) { S.editingStory = null; $('#storyEditor').hidden = true; return; }
  fillSelects();
  const off = getOffsets();
  renderDom();
  if (off && document.activeElement === body) setOffsets(off);
  updateInfo();
}

function story() { return S.doc.stories[S.editingStory]; }

// ---------- DOM <-> modèle ----------
function blockCss(ps) {
  const size = Math.max(12, Math.min(26, ps.size * 1.25));
  return `font-family:${fontCss(ps.font)};font-size:${size}px;font-weight:${ps.bold ? 700 : 400};font-style:${ps.italic ? 'italic' : 'normal'};text-align:${ps.align};color:${swatchCss(S.doc, ps.color) === 'rgb(255,255,255)' ? '#777' : swatchCss(S.doc, ps.color)}`;
}
function spanCss(cs) {
  let c = '';
  if (cs.font) c += `font-family:${fontCss(cs.font)};`;
  if (cs.bold !== undefined && cs.bold !== '') c += `font-weight:${cs.bold ? 700 : 400};`;
  if (cs.italic !== undefined && cs.italic !== '') c += `font-style:${cs.italic ? 'italic' : 'normal'};`;
  if (cs.color) c += `color:${swatchCss(S.doc, cs.color)};`;
  return c + 'background:rgba(63,182,168,.12);border-radius:2px';
}

function renderDom() {
  const st = story();
  let h = '';
  for (const p of st.paragraphs) {
    const ps = S.doc.paraStyles.find((x) => x.id === p.style) || S.doc.paraStyles[0];
    let inner = '';
    for (const r of p.runs) {
      const t = esc(r.text).replace(/ {2}/g, ' &nbsp;');
      const cs = r.cs && S.doc.charStyles.find((c) => c.id === r.cs);
      inner += cs && cs.id !== 'cs_none' ? `<span data-cs="${cs.id}" style="${spanCss(cs)}">${t}</span>` : t;
    }
    h += `<div data-ps="${ps.id}" style="${blockCss(ps)}">${inner || '<br>'}</div>`;
  }
  body.innerHTML = h;
}

function parseDom() {
  const paras = [];
  let cur = null;
  let lastPs = S.doc.paraStyles[0].id;
  const newPara = (ps) => { cur = { style: ps, runs: [] }; paras.push(cur); lastPs = ps; };
  const push = (text, cs) => {
    text = text.replace(/ /g, ' ').replace(/[\r\n]/g, '');
    if (!text) return;
    if (!cur) newPara(lastPs);
    const last = cur.runs[cur.runs.length - 1];
    if (last && last.cs === cs) last.text += text; else cur.runs.push({ text, cs });
  };
  const walk = (node, cs) => {
    node.childNodes.forEach((ch, i) => {
      if (ch.nodeType === 3) push(ch.nodeValue, cs);
      else if (ch.nodeType === 1) {
        if (ch.tagName === 'BR') { if (i < node.childNodes.length - 1 || node === body) newPara(cur ? cur.style : lastPs); }
        else if (BLOCK.test(ch.tagName)) {
          newPara(ch.dataset.ps || lastPs);
          walk(ch, cs);
          cur = null;
        } else {
          let c = ch.dataset && ch.dataset.cs !== undefined ? ch.dataset.cs : cs;
          if (c === 'cs_none') c = null;
          walk(ch, c);
        }
      }
    });
  };
  walk(body, null);
  if (!paras.length) paras.push({ style: lastPs, runs: [] });
  return paras;
}

function syncFromDom(final = false) {
  const st = story();
  if (!st) return;
  st.paragraphs = parseDom();
  emit('canvas');
  updateInfo();
  if (final) return;
}

function updateInfo() {
  const st = story();
  if (!st) return;
  const words = st.paragraphs.reduce((n, p) => n + p.runs.map((r) => r.text).join('').split(/\s+/).filter(Boolean).length, 0);
  const lay = ctx().story(st.id);
  const info = $('#seInfo');
  info.textContent = `${words} mot${words > 1 ? 's' : ''} · ${st.frames.length} bloc${st.frames.length > 1 ? 's' : ''}${lay && lay.overflow ? ' · texte en excès' : ''}`;
  info.classList.toggle('warn', !!(lay && lay.overflow));
}

function fillSelects() {
  $('#sePara').innerHTML = S.doc.paraStyles.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
  $('#seChar').innerHTML = `<option value="" disabled selected>Appliquer…</option>` + S.doc.charStyles.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
}

function reflectSelection() {
  const blocks = selectedBlocks();
  if (blocks.length) $('#sePara').value = blocks[0].dataset.ps || S.doc.paraStyles[0].id;
}

// ---------- Sélection ----------
function selectedBlocks() {
  if (!lastRange) return [];
  return [...body.children].filter((b) => lastRange.intersectsNode(b));
}

function ensureBlocks() {
  // Enveloppe le texte orphelin à la racine dans des paragraphes
  if ([...body.childNodes].every((n) => n.nodeType === 1 && BLOCK.test(n.tagName))) return;
  const off = getOffsets();
  story().paragraphs = parseDom();
  renderDom();
  if (off) setOffsets(off);
}

function textLenUntil(block, node, offset) {
  const r = document.createRange();
  r.selectNodeContents(block);
  try { r.setEnd(node, offset); } catch { return 0; }
  return r.toString().length;
}

function getOffsets() {
  const sel = document.getSelection();
  const range = sel.rangeCount && body.contains(sel.anchorNode) ? sel.getRangeAt(0) : lastRange;
  if (!range) return null;
  const pos = (node, offset) => {
    let g = 0;
    for (const b of body.children) {
      if (b === node || b.contains(node)) return g + textLenUntil(b, node, offset);
      g += b.textContent.length + 1;
    }
    if (node === body) { let gg = 0; [...body.children].slice(0, offset).forEach((b) => (gg += b.textContent.length + 1)); return gg; }
    return g;
  };
  return { start: pos(range.startContainer, range.startOffset), end: pos(range.endContainer, range.endOffset) };
}

function pointAt(g) {
  for (const b of body.children) {
    const len = b.textContent.length;
    if (g <= len) {
      const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) { if (g <= n.nodeValue.length) return [n, g]; g -= n.nodeValue.length; }
      return [b, 0];
    }
    g -= len + 1;
  }
  const last = body.lastChild;
  return last ? [last, last.childNodes.length] : [body, 0];
}

function setOffsets({ start, end }) {
  const r = document.createRange();
  const [sn, so] = pointAt(start), [en, eo] = pointAt(end);
  try { r.setStart(sn, so); r.setEnd(en, eo); } catch { return; }
  const sel = document.getSelection(); sel.removeAllRanges(); sel.addRange(r);
  lastRange = r.cloneRange();
}

// ---------- Application des styles ----------
function applyParaStyle(psId) {
  if (!lastRange) { toast('Placez le curseur dans un paragraphe'); return; }
  ensureBlocks();
  const off = getOffsets();
  const blocks = selectedBlocks();
  const idx = blocks.map((b) => [...body.children].indexOf(b));
  const st = story();
  st.paragraphs = parseDom();
  for (const i of idx) if (st.paragraphs[i]) st.paragraphs[i].style = psId;
  renderDom();
  body.focus();
  if (off) setOffsets(off);
  emit('canvas');
  commit('canvas');
}

function applyCharStyle(csId) {
  if (!lastRange || lastRange.collapsed) { toast('Sélectionnez du texte pour appliquer un style de caractère'); return; }
  ensureBlocks();
  const off = getOffsets();
  if (!off || off.start === off.end) return;
  // Travail sur le modèle : découpe des runs aux bornes de la sélection
  const st = story();
  st.paragraphs = parseDom();
  let g = 0;
  for (const p of st.paragraphs) {
    const runs = [];
    for (const r of p.runs) {
      const a = g, b = g + r.text.length;
      const s0 = Math.max(a, off.start), s1 = Math.min(b, off.end);
      if (s1 > s0) {
        if (s0 > a) runs.push({ text: r.text.slice(0, s0 - a), cs: r.cs });
        runs.push({ text: r.text.slice(s0 - a, s1 - a), cs: csId === 'cs_none' ? null : csId });
        if (b > s1) runs.push({ text: r.text.slice(s1 - a), cs: r.cs });
      } else runs.push(r);
      g = b;
    }
    // fusion
    p.runs = runs.reduce((acc, r) => { const l = acc[acc.length - 1]; if (l && l.cs === r.cs) l.text += r.text; else acc.push({ ...r }); return acc; }, []);
    g += 1;
  }
  renderDom();
  body.focus();
  setOffsets(off);
  emit('canvas');
  commit('canvas');
}

function insertText(t) {
  body.focus();
  if (lastRange) { const sel = document.getSelection(); sel.removeAllRanges(); sel.addRange(lastRange); }
  document.execCommand('insertText', false, t);
}

function onPaste(e) {
  // Collage en texte brut : la mise en forme vient des styles du document
  e.preventDefault();
  const text = (e.clipboardData || window.clipboardData).getData('text/plain');
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length === 1) { document.execCommand('insertText', false, text); return; }
  const off = getOffsets();
  ensureBlocks();
  const st = story();
  st.paragraphs = parseDom();
  // insertion par le modèle pour garantir un paragraphe par ligne
  let g = 0, done = false;
  for (let pi = 0; pi < st.paragraphs.length && !done; pi++) {
    const p = st.paragraphs[pi];
    const full = p.runs.map((r) => r.text).join('');
    if (off.start <= g + full.length) {
      const k = off.start - g;
      const before = full.slice(0, k), after = full.slice(k);
      const newParas = lines.map((l, i) => ({ style: p.style, runs: [{ text: (i === 0 ? before : '') + l + (i === lines.length - 1 ? after : ''), cs: null }] }));
      st.paragraphs.splice(pi, 1, ...newParas);
      done = true;
    }
    g += full.length + 1;
  }
  renderDom();
  setOffsets({ start: off.start + text.length, end: off.start + text.length });
  emit('canvas');
}

export { resolveStyle };
