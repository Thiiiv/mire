import { fitText } from "../../engine/fitText";
import type { PaintTargetArgs, PaintValidateArgs, TargetState } from "../types";
import { paintMode } from "../paintMode";

export const CANVAS_FONT = `Fredoka, "Baloo 2", "Nunito", system-ui, sans-serif`;
const INK = "#2b2d5b";

/** Couleur de rareté par lettre (commun → légendaire). */
const RARITY = ["#b9c6dc", "#8be0b0", "#8ec8ff", "#cdb0ff", "#ffd36b", "#ffb3d1"];
const BODY: Record<TargetState, string> = { normal: "#fff8ec", selected: "#dcf0ff", correct: "#b4f2cf", wrong: "#ffb3b3", dim: "#e6e3f1" };

function star(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, line: number) {
  g.beginPath();
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4 - Math.PI / 2, rr = i % 2 ? r * 0.32 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath(); g.fillStyle = fill; g.fill(); g.lineWidth = line; g.strokeStyle = INK; g.lineJoin = "round"; g.stroke();
}

/** Carte de loot : bande de rareté + pastille-lettre à gauche, texte sombre sur fond pastel, gros contour bleu nuit. */
export function paintCartoonTarget({ g, width: w, height: h, label, letter, state }: PaintTargetArgs): void {
  g.clearRect(0, 0, w, h);
  g.save();
  const T = Math.max(10, h * 0.032);                 // épaisseur du contour
  const off = T * 0.9;                               // décalage de l'ombre dure
  const m = T * 0.9;
  const x = m, y = m, cw = w - 2 * m, ch = h - 2 * m - off, r = Math.min(ch * 0.2, 56);
  const dim = state === "dim";
  const rarity = RARITY[Math.max(0, letter.toUpperCase().charCodeAt(0) - 65) % RARITY.length]!;

  // Halo de sélection
  if (state === "selected") {
    g.fillStyle = "#ffe36e"; g.beginPath(); g.roundRect(x - T * 0.6, y - T * 0.6, cw + T * 1.2, ch + T * 1.2 + off, r + T); g.fill();
  }
  // Ombre dure
  g.fillStyle = dim ? "rgba(43,45,91,.35)" : INK; g.beginPath(); g.roundRect(x, y + off, cw, ch, r); g.fill();
  // Corps
  g.beginPath(); g.roundRect(x, y, cw, ch, r); g.fillStyle = BODY[state]; g.fill();

  g.save(); g.clip();
  // Bande de rareté (diagonale à droite)
  const badge = Math.min(ch * 0.64, cw * 0.2), band = badge + ch * 0.22;
  g.fillStyle = dim ? "#c9c4de" : rarity;
  g.beginPath(); g.moveTo(x, y); g.lineTo(x + band + ch * 0.12, y); g.lineTo(x + band - ch * 0.12, y + ch); g.lineTo(x, y + ch); g.closePath(); g.fill();
  // Reflet brillant
  if (!dim) {
    g.fillStyle = "rgba(255,255,255,.35)";
    g.beginPath(); g.moveTo(x + cw * 0.62, y); g.lineTo(x + cw * 0.7, y); g.lineTo(x + cw * 0.58, y + ch); g.lineTo(x + cw * 0.5, y + ch); g.closePath(); g.fill();
  }
  if (state === "wrong") {
    g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 10;
    for (let i = -ch; i < cw; i += 44) { g.beginPath(); g.moveTo(x + i, y + ch); g.lineTo(x + i + ch, y); g.stroke(); }
  }
  g.restore();

  // Ligne de séparation de la bande
  g.lineWidth = T * 0.55; g.strokeStyle = INK; g.save(); g.beginPath(); g.roundRect(x, y, cw, ch, r); g.clip();
  g.beginPath(); g.moveTo(x + band + ch * 0.12, y); g.lineTo(x + band - ch * 0.12, y + ch); g.stroke(); g.restore();

  // Contour épais
  g.lineWidth = T; g.strokeStyle = INK; g.lineJoin = "round"; g.beginPath(); g.roundRect(x, y, cw, ch, r); g.stroke();

  // Pastille-lettre
  const bx = x + band / 2 - ch * 0.02, by = y + ch / 2, br = badge / 2;
  const multi = paintMode.multi; // QCM multiple : case carrée à cocher ; réponse unique : pastille ronde
  const shape = (cy: number) => { g.beginPath(); if (multi) g.roundRect(bx - br, cy - br, 2 * br, 2 * br, br * 0.28); else g.arc(bx, cy, br, 0, Math.PI * 2); };
  g.fillStyle = INK; shape(by + T * 0.5); g.fill();
  g.fillStyle = dim ? "#f3f1fa" : "#ffffff"; shape(by); g.fill();
  g.lineWidth = T * 0.7; g.strokeStyle = INK; g.stroke();
  g.fillStyle = INK; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = `700 ${Math.round(badge * 0.66)}px ${CANVAS_FONT}`; g.fillText(letter, bx, by + badge * 0.04);

  // Décorations d'état
  const ix = x + cw - T * 2.4, iy = y + T * 2.6;
  if (state === "correct") {
    star(g, x + band * 0.2, y + ch * 0.14, ch * 0.09, "#fff3a0", T * 0.4);
    star(g, x + cw - ch * 0.09, y + ch * 0.82, ch * 0.09, "#ffffff", T * 0.4);
    star(g, x + band * 0.7, y + ch * 0.9, ch * 0.06, "#fff3a0", T * 0.35);
    g.fillStyle = "#3fcf8e"; g.beginPath(); g.arc(ix, iy, ch * 0.1, 0, Math.PI * 2); g.fill(); g.lineWidth = T * 0.5; g.stroke();
    g.strokeStyle = "#fff"; g.lineWidth = T * 0.6; g.lineCap = "round"; g.beginPath(); g.moveTo(ix - ch * 0.05, iy); g.lineTo(ix - ch * 0.01, iy + ch * 0.045); g.lineTo(ix + ch * 0.055, iy - ch * 0.04); g.stroke();
  } else if (state === "wrong") {
    g.fillStyle = "#ff6b6b"; g.beginPath(); g.arc(ix, iy, ch * 0.1, 0, Math.PI * 2); g.fill(); g.lineWidth = T * 0.5; g.strokeStyle = INK; g.stroke();
    g.strokeStyle = "#fff"; g.lineWidth = T * 0.6; g.lineCap = "round";
    g.beginPath(); g.moveTo(ix - ch * 0.04, iy - ch * 0.04); g.lineTo(ix + ch * 0.04, iy + ch * 0.04); g.moveTo(ix + ch * 0.04, iy - ch * 0.04); g.lineTo(ix - ch * 0.04, iy + ch * 0.04); g.stroke();
  } else if (state === "selected") {
    star(g, ix, iy, ch * 0.12, "#ffe36e", T * 0.45);
    if (multi) { // coche sur la case : la sélection ne repose pas que sur la couleur
      const kx = bx + br * 0.78, ky = by + br * 0.78, kr = br * 0.36;
      g.fillStyle = "#3fcf8e"; g.beginPath(); g.roundRect(kx - kr, ky - kr, 2 * kr, 2 * kr, kr * 0.3); g.fill(); g.lineWidth = T * 0.5; g.strokeStyle = INK; g.stroke();
      g.strokeStyle = "#fff"; g.lineWidth = T * 0.55; g.lineCap = "round"; g.beginPath(); g.moveTo(kx - kr * 0.5, ky); g.lineTo(kx - kr * 0.1, ky + kr * 0.4); g.lineTo(kx + kr * 0.55, ky - kr * 0.4); g.stroke();
    }
  }

  // Texte : sombre sur pastel clair (contraste > 7:1), jamais de débordement
  const tx0 = x + band + ch * 0.2, tx1 = x + cw - T * 3.2;
  const f = fitText(g, label, { maxW: tx1 - tx0, maxH: ch - T * 4, fontFamily: CANVAS_FONT, weight: 600, minPx: 24, maxPx: Math.min(140, h * 0.34), lineHeight: 1.12 });
  g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  const cx = (tx0 + tx1) / 2, cy = y + ch / 2, big = f.fontPx >= 90;
  // Extrusion seulement pour les textes courts (gros caractères) : sur du texte long/petit, les traits épais empâtent et floutent.
  f.lines.forEach((l, i) => {
    const ly = cy + (i - (f.lines.length - 1) / 2) * f.lineHeightPx;
    if (big) {
      g.lineWidth = f.fontPx * 0.13; g.strokeStyle = INK;
      for (let k = Math.max(3, Math.round(f.fontPx * 0.06)); k > 0; k--) g.strokeText(l, cx + k * 0.6, ly + k);
      g.strokeText(l, cx, ly);
      g.fillStyle = dim ? "#e6e3f1" : "#ffffff";
    } else g.fillStyle = dim ? "#3a3c6e" : INK;
    g.fillText(l, cx, ly);
  });
  g.restore();
}

/** Bouton VALIDER : dalle oblique verte (actif) ou lavande grisée (inactif). */
export function paintCartoonValidate({ g, width: w, height: h, enabled }: PaintValidateArgs): void {
  g.clearRect(0, 0, w, h);
  const T = Math.max(8, h * 0.06), m = T * 1.2, sk = h * 0.18, off = T * 0.8;
  const poly = (dx: number, dy: number) => {
    g.beginPath(); g.moveTo(m + sk + dx, m + dy); g.lineTo(w - m + dx, m + dy); g.lineTo(w - m - sk + dx, h - m - off + dy); g.lineTo(m + dx, h - m - off + dy); g.closePath();
  };
  g.save(); g.lineJoin = "round";
  g.fillStyle = INK; poly(0, off); g.fill();
  poly(0, 0); g.fillStyle = enabled ? "#8ef0b8" : "#d9d5ea"; g.fill();
  g.save(); poly(0, 0); g.clip(); g.fillStyle = enabled ? "rgba(255,255,255,.4)" : "rgba(255,255,255,.3)"; g.fillRect(0, m, w, (h - 2 * m) * 0.32); g.restore();
  poly(0, 0); g.lineWidth = T; g.strokeStyle = INK; g.stroke();
  g.fillStyle = enabled ? INK : "#4a4c7a"; g.textAlign = "center"; g.textBaseline = "middle";
  const f = fitText(g, "VALIDER", { maxW: w * 0.7, maxH: h * 0.55, fontFamily: CANVAS_FONT, weight: 700, minPx: 24, maxPx: h * 0.46 });
  const vx = w / 2 + sk * 0.1, vy = h / 2 - off * 0.4, vd = Math.round(f.fontPx * 0.09);
  g.lineJoin = "round"; g.lineWidth = f.fontPx * 0.2; g.strokeStyle = INK;
  for (let k = vd; k > 0; k--) g.strokeText(f.lines[0] ?? "", vx + k * 0.7, vy + k); // même extrusion que les réponses
  g.strokeText(f.lines[0] ?? "", vx, vy);
  g.fillStyle = enabled ? "#ffffff" : "#e6e3f1"; g.fillText(f.lines[0] ?? "", vx, vy);
  g.restore();
}
