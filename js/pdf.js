// Export PDF vectoriel (texte réel, couleurs CMJN, images, fond perdu et traits de coupe).
import { getSwatch, MM } from './model.js';
import { drawOrder, LayoutContext, bbox } from './render.js';
import { pdfFontStyle } from './layout.js';

const cmyk = (sw) => [sw.c / 100, sw.m / 100, sw.y / 100, sw.k / 100];

function imgFormat(dataUrl) {
  if (dataUrl.startsWith('data:image/png')) return 'PNG';
  if (dataUrl.startsWith('data:image/webp')) return 'WEBP';
  return 'JPEG';
}

export function exportPdf(doc, { pages = 'all', current = 0, bleed = false, marks = false } = {}) {
  const { jsPDF } = window.jspdf;
  const s = doc.setup;
  const markLen = 6 * MM, markGap = 1.5 * MM;
  const o = (bleed ? s.bleed : 0) + (marks ? markLen + markGap + (bleed ? 0 : 1) : 0);
  const W = s.width + 2 * o, H = s.height + 2 * o;
  const pdf = new jsPDF({ unit: 'pt', format: [W, H], orientation: W > H ? 'landscape' : 'portrait', compress: true });
  pdf.setProperties({ title: doc.name, creator: 'Cicero' });
  const ctx = new LayoutContext(doc);
  const list = pages === 'current' ? [current] : doc.pages.map((_, i) => i);

  const setFill = (id) => { const sw = getSwatch(doc, id); if (!sw) return false; pdf.setFillColor(...cmyk(sw)); return true; };
  const setStroke = (id, w) => { const sw = getSwatch(doc, id); if (!sw || !w) return false; pdf.setDrawColor(...cmyk(sw)); pdf.setLineWidth(w); return true; };
  const style = (f, st) => (f && st ? 'FD' : f ? 'F' : st ? 'S' : null);
  const withOpacity = (it, fn) => {
    if (it.opacity < 100) { pdf.saveGraphicsState(); pdf.setGState(new pdf.GState({ opacity: it.opacity / 100, 'stroke-opacity': it.opacity / 100 })); fn(); pdf.restoreGraphicsState(); }
    else fn();
  };

  list.forEach((pi, n) => {
    if (n > 0) pdf.addPage([W, H], W > H ? 'landscape' : 'portrait');
    const page = doc.pages[pi];
    const master = doc.masters.find((m) => m.id === page.masterId);
    // Zone de découpe : on limite le dessin au fond perdu (ou au format fini)
    const clipB = bleed ? s.bleed : 0;
    pdf.saveGraphicsState();
    pdf.rect(o - clipB, o - clipB, s.width + 2 * clipB, s.height + 2 * clipB, null);
    pdf.clip();
    pdf.discardPath();

    for (const { item: it, fromMaster } of drawOrder(doc, page, master)) {
      const b = bbox(it);
      const x = b.x + o, y = b.y + o;
      withOpacity(it, () => {
        switch (it.type) {
          case 'rect': {
            const st = style(setFill(it.fill), setStroke(it.stroke, it.strokeWidth));
            if (!st) break;
            if (it.radius) pdf.roundedRect(x, y, b.w, b.h, it.radius, it.radius, st); else pdf.rect(x, y, b.w, b.h, st);
            break;
          }
          case 'ellipse': {
            const st = style(setFill(it.fill), setStroke(it.stroke, it.strokeWidth));
            if (st) pdf.ellipse(x + b.w / 2, y + b.h / 2, b.w / 2, b.h / 2, st);
            break;
          }
          case 'line':
            if (setStroke(it.stroke, it.strokeWidth)) pdf.line(it.x + o, it.y + o, it.x + it.w + o, it.y + it.h + o);
            break;
          case 'image': {
            if (setFill(it.fill)) pdf.rect(x, y, b.w, b.h, 'F');
            const a = it.assetId && doc.assets[it.assetId];
            if (a) {
              let iw = b.w, ih = b.h, ix = x, iy = y;
              if (it.fit !== 'stretch') {
                const r = a.w / a.h;
                const cover = it.fit !== 'fit';
                if ((b.w / b.h > r) === cover) { iw = b.w; ih = b.w / r; } else { ih = b.h; iw = b.h * r; }
                ix = x + (b.w - iw) / 2; iy = y + (b.h - ih) / 2;
              }
              pdf.saveGraphicsState();
              pdf.rect(x, y, b.w, b.h, null); pdf.clip(); pdf.discardPath();
              pdf.addImage(a.data, imgFormat(a.data), ix, iy, iw, ih, it.assetId, 'MEDIUM');
              pdf.restoreGraphicsState();
            }
            if (setStroke(it.stroke, it.strokeWidth)) pdf.rect(x, y, b.w, b.h, 'S');
            break;
          }
          case 'text': {
            const st = style(it.fill !== 'none' && setFill(it.fill), it.stroke !== 'none' && setStroke(it.stroke, it.strokeWidth));
            if (st) pdf.rect(x, y, b.w, b.h, st);
            const fl = ctx.frame(it, fromMaster ? pi + 1 : null);
            if (!fl) break;
            for (const ln of fl.lines) for (const sg of ln.segs) {
              const t = sg.st;
              pdf.setFont(t.font, pdfFontStyle(t));
              pdf.setFontSize(t.size);
              const sw = getSwatch(doc, t.color) || getSwatch(doc, 'black');
              pdf.setTextColor(...cmyk(sw));
              pdf.text(sg.text, x + sg.x, y + ln.y, { charSpace: t.tracking ? (t.tracking / 1000) * t.size : 0, baseline: 'alphabetic' });
            }
            break;
          }
        }
      });
    }
    pdf.restoreGraphicsState();

    if (marks) {
      // Traits de coupe en couleur de repérage (100 % sur les quatre encres)
      pdf.setDrawColor(1, 1, 1, 1);
      pdf.setLineWidth(0.25);
      const off = (bleed ? s.bleed : 0) + markGap;
      const L = o, T = o, R = o + s.width, B = o + s.height;
      for (const [cx, cy, sx, sy] of [[L, T, -1, -1], [R, T, 1, -1], [L, B, -1, 1], [R, B, 1, 1]]) {
        pdf.line(cx + sx * off, cy, cx + sx * (off + markLen), cy);
        pdf.line(cx, cy + sy * off, cx, cy + sy * (off + markLen));
      }
    }
  });
  return pdf.output('blob');
}
