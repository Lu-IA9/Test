// Boîtes de dialogue modales.
import { PAGE_PRESETS, MM } from './model.js';
import { esc } from './render.js';

const $ = (s) => document.querySelector(s);

/** Ouvre une modale. actions: [[clé, libellé, classe?]]. Résout avec la clé choisie (ou null). */
export function modal(title, html, actions = [['ok', 'OK', 'accent']], onMount) {
  return new Promise((resolve) => {
    $('#modalTitle').textContent = title;
    const body = $('#modalBody');
    body.innerHTML = html;
    const act = $('#modalActions');
    act.innerHTML = [['cancel', 'Annuler'], ...actions].map(([k, l, c]) => `<button data-m="${k}" class="${c || ''}">${l}</button>`).join('');
    const m = $('#modal');
    m.hidden = false;
    const close = (k) => { m.hidden = true; act.onclick = null; body.onclick = null; document.removeEventListener('keydown', onKey); resolve(k === 'cancel' ? null : k); };
    const onKey = (e) => { if (e.key === 'Escape') close('cancel'); if (e.key === 'Enter' && e.target.tagName === 'INPUT' && actions.length) { e.preventDefault(); close(actions[actions.length - 1][0]); } };
    document.addEventListener('keydown', onKey);
    act.onclick = (e) => { const b = e.target.closest('[data-m]'); if (b) close(b.dataset.m); };
    if (onMount) onMount(body, close);
    const first = body.querySelector('input[type=text], input:not([type])');
    if (first && !matchMedia('(pointer: coarse)').matches) setTimeout(() => first.focus(), 30);
  });
}

export async function promptDialog(title, value = '') {
  let input;
  const k = await modal(title, `<input type="text" id="mPrompt" value="${esc(value)}" style="width:100%">`, [['ok', 'OK', 'accent']], (b) => { input = b.querySelector('#mPrompt'); });
  return k === 'ok' ? input.value.trim() : null;
}

export async function confirmDialog(text, okLabel = 'Confirmer') {
  return (await modal('Confirmation', `<p>${esc(text)}</p>`, [['ok', okLabel, 'danger']])) === 'ok';
}

const f2 = (v) => String(+(+v).toFixed(2));

function setupForm(s, withName, name = '') {
  const w = s.width / MM, h = s.height / MM, m = s.margins;
  const preset = PAGE_PRESETS.findIndex((p) => (Math.abs(p.w - w) < 0.5 && Math.abs(p.h - h) < 0.5) || (Math.abs(p.h - w) < 0.5 && Math.abs(p.w - h) < 0.5));
  return `<div class="form" style="grid-template-columns:auto 1fr auto 1fr">
    ${withName ? `<label>Nom</label><input type="text" id="dName" value="${esc(name)}" class="full" style="grid-column:2/-1">` : ''}
    <label>Format</label><select id="dPreset" style="grid-column:2/-1"><option value="-1">Personnalisé</option>${PAGE_PRESETS.map((p, i) => `<option value="${i}" ${i === preset ? 'selected' : ''}>${p.label} — ${p.w} × ${p.h} mm</option>`).join('')}</select>
    <label>Largeur (mm)</label><input id="dW" inputmode="decimal" value="${f2(w)}">
    <label>Hauteur (mm)</label><input id="dH" inputmode="decimal" value="${f2(h)}">
    <label>Orientation</label><span class="seg" style="grid-column:2/-1"><button type="button" data-o="p">Portrait</button><button type="button" data-o="l">Paysage</button></span>
    <label>Marge haut</label><input id="dMt" inputmode="decimal" value="${f2(m.top / MM)}">
    <label>Marge bas</label><input id="dMb" inputmode="decimal" value="${f2(m.bottom / MM)}">
    <label>Marge gauche</label><input id="dMl" inputmode="decimal" value="${f2(m.left / MM)}">
    <label>Marge droite</label><input id="dMr" inputmode="decimal" value="${f2(m.right / MM)}">
    <label>Colonnes</label><input id="dCols" inputmode="numeric" value="${s.columns}">
    <label>Gouttière (mm)</label><input id="dGut" inputmode="decimal" value="${f2(s.gutter / MM)}">
    <label>Fond perdu (mm)</label><input id="dBleed" inputmode="decimal" value="${f2(s.bleed / MM)}">
  </div>`;
}

function mountSetup(b) {
  const W = b.querySelector('#dW'), H = b.querySelector('#dH');
  b.querySelector('#dPreset').onchange = (e) => {
    const p = PAGE_PRESETS[+e.target.value];
    if (!p) return;
    const land = +W.value > +H.value;
    W.value = land ? p.h : p.w; H.value = land ? p.w : p.h;
  };
  b.querySelectorAll('[data-o]').forEach((btn) => btn.onclick = () => {
    const a = parseFloat(W.value.replace(',', '.')), c = parseFloat(H.value.replace(',', '.'));
    const land = btn.dataset.o === 'l';
    if ((a > c) !== land) { W.value = c; H.value = a; }
  });
}

function readSetup(b) {
  const g = (id) => parseFloat(b.querySelector(id).value.replace(',', '.'));
  const vals = { w: g('#dW'), h: g('#dH'), mt: g('#dMt'), mb: g('#dMb'), ml: g('#dMl'), mr: g('#dMr'), cols: Math.round(g('#dCols')), gut: g('#dGut'), bleed: g('#dBleed') };
  if (Object.values(vals).some((v) => !Number.isFinite(v) || v < 0) || vals.w < 10 || vals.h < 10 || vals.cols < 1) return null;
  return {
    name: b.querySelector('#dName')?.value.trim(),
    setup: {
      width: vals.w * MM, height: vals.h * MM,
      margins: { top: vals.mt * MM, bottom: vals.mb * MM, left: vals.ml * MM, right: vals.mr * MM },
      columns: Math.min(12, vals.cols), gutter: vals.gut * MM, bleed: vals.bleed * MM,
    },
  };
}

export async function setupDialog(setup, { isNew = false, name = '' } = {}) {
  let body;
  const k = await modal(isNew ? 'Nouveau document' : 'Format du document', setupForm(setup, isNew, name)
    + (isNew ? '' : '<p class="muted">Les blocs existants ne sont pas redimensionnés ni déplacés.</p>'),
  [['ok', isNew ? 'Créer' : 'Appliquer', 'accent']], (b) => { body = b; mountSetup(b); });
  if (k !== 'ok') return null;
  const r = readSetup(body);
  if (!r) { alert('Valeurs invalides.'); return null; }
  return r;
}

export async function openDialog(docs, currentId) {
  if (!docs.length) return modal('Ouvrir', '<p class="muted">Aucun document enregistré sur cet appareil.</p>', []);
  const fmtDate = (t) => new Date(t).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
  const html = `<div class="list doc-list">${docs.map((d) => `<div class="li ${d.id === currentId ? 'on' : ''}" data-open="${d.id}"><span class="name"><b>${esc(d.name)}</b><br><span class="muted">${d.pages} page${d.pages > 1 ? 's' : ''} · ${fmtDate(d.updated)}</span></span>${d.id === currentId ? '<span class="tag">ouvert</span>' : `<button data-del="${d.id}" title="Supprimer">🗑</button>`}</div>`).join('')}</div>`;
  let chosen = null;
  const k = await modal('Ouvrir un document', html, [], (b, close) => {
    b.onclick = (e) => {
      const del = e.target.closest('[data-del]');
      if (del) { chosen = { del: del.dataset.del }; close('del'); return; }
      const o = e.target.closest('[data-open]');
      if (o) { chosen = { open: o.dataset.open }; close('open'); }
    };
  });
  return k ? chosen : null;
}

export async function exportDialog(pageCount, current) {
  let body;
  const k = await modal('Exporter en PDF', `<div class="form">
    <label>Pages</label><select id="xPages"><option value="all">Toutes (${pageCount})</option><option value="current">Page courante (${current + 1})</option></select>
    <label>Fond perdu</label><label style="justify-content:flex-start"><input type="checkbox" id="xBleed"> Inclure le fond perdu du document</label>
    <label>Repères</label><label style="justify-content:flex-start"><input type="checkbox" id="xMarks"> Traits de coupe</label>
  </div><p class="muted">PDF vectoriel, texte réel, couleurs CMJN. Polices : Helvetica, Times et Courier (polices standard PDF, non incorporées).</p>`,
  [['ok', 'Exporter', 'accent']], (b) => { body = b; });
  if (k !== 'ok') return null;
  return { pages: body.querySelector('#xPages').value, bleed: body.querySelector('#xBleed').checked, marks: body.querySelector('#xMarks').checked, current };
}
