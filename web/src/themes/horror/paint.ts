import { fitText } from "../../engine/fitText";
import type { PaintTargetArgs, PaintValidateArgs, TargetState } from "../types";
import { paintMode } from "../paintMode";
import { hashString, makeCanvas, mulberry, type Rand } from "./textures";

export const CANVAS_FONT = '"Special Elite", "Courier New", monospace';

interface Look {
  paperA: string; paperB: string; ink: string; frame: string | null; glow: string | null;
  badgeFill: string; badgeInk: string; badgeRing: string; board: string;
}
/** Contrastes texte/fond ≥ 7:1 pour chaque état (encre sur papier). */
const LOOKS: Record<TargetState, Look> = {
  normal: { paperA: "#d3c59c", paperB: "#b9aa80", ink: "#1b150b", frame: null, glow: null, badgeFill: "#1b150b", badgeInk: "#e6d9b4", badgeRing: "#1b150b", board: "#2a2017" },
  selected: { paperA: "#f0dfa6", paperB: "#dcc789", ink: "#120d06", frame: "#ff9a2e", glow: "#ff9a2e", badgeFill: "#ff9a2e", badgeInk: "#150c02", badgeRing: "#7a3d00", board: "#3a2514" },
  correct: { paperA: "#c4e3c8", paperB: "#9ccaa6", ink: "#06200f", frame: "#4dffa6", glow: "#4dffa6", badgeFill: "#145a3a", badgeInk: "#e6fff1", badgeRing: "#052b19", board: "#14281d" },
  wrong: { paperA: "#6e1b15", paperB: "#4b100c", ink: "#f8ecdf", frame: "#d02f20", glow: "#d02f20", badgeFill: "#1c0503", badgeInk: "#f8d9d0", badgeRing: "#d02f20", board: "#2a0e0b" },
  dim: { paperA: "#514c3f", paperB: "#403c32", ink: "#e0d9c3", frame: null, glow: null, badgeFill: "#26241d", badgeInk: "#d5cdb5", badgeRing: "#8a826d", board: "#17130f" },
};

let paperNoise: HTMLCanvasElement | null = null;
function getPaperNoise(): HTMLCanvasElement {
  if (paperNoise) return paperNoise;
  const [c, g] = makeCanvas(256, 256), r = mulberry(99);
  g.fillStyle = "#fff"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5000; i++) { const v = 150 + Math.floor(r() * 105); g.fillStyle = `rgb(${v},${v - 6},${v - 18})`; g.fillRect(r() * 256, r() * 256, 1 + r() * 2.5, 1 + r() * 2.5); }
  for (let i = 0; i < 7; i++) {
    const x = r() * 256, y = r() * 256, rad = 20 + r() * 50, gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, "rgba(120,90,40,0.35)"); gr.addColorStop(1, "rgba(120,90,40,0)"); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  return (paperNoise = c);
}

function tornPath(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: Rand, j: number): void {
  g.beginPath();
  const step = Math.max(18, w / 36);
  const jit = (): number => (r() - 0.5) * 2 * j;
  g.moveTo(x + jit(), y + jit());
  for (let px = x + step; px < x + w; px += step) g.lineTo(px, y + jit() * 0.8);
  g.lineTo(x + w + jit(), y + jit());
  for (let py = y + step; py < y + h; py += step) g.lineTo(x + w + jit(), py);
  g.lineTo(x + w + jit(), y + h + jit());
  for (let px = x + w - step; px > x; px -= step) g.lineTo(px, y + h + jit() * 0.8);
  g.lineTo(x + jit(), y + h + jit());
  for (let py = y + h - step; py > y; py -= step) g.lineTo(x + jit(), py);
  g.closePath();
}

function drawBoard(g: CanvasRenderingContext2D, w: number, h: number, base: string, r: Rand): void {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  const bands = h > 700 ? 5 : 3, bh = h / bands;
  for (let i = 0; i < bands; i++) {
    g.fillStyle = `rgba(${r() < 0.5 ? "0,0,0" : "255,230,190"},${0.04 + r() * 0.06})`; g.fillRect(0, i * bh, w, bh);
    g.fillStyle = "rgba(0,0,0,0.55)"; g.fillRect(0, i * bh, w, 3);
  }
  for (let i = 0; i < 70; i++) {
    g.strokeStyle = `rgba(${r() < 0.6 ? "0,0,0" : "255,225,180"},${0.05 + r() * 0.1})`; g.lineWidth = 1 + r() * 1.5;
    const y = r() * h; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 10, w * 0.65, y + (r() - 0.5) * 10, w, y + (r() - 0.5) * 6); g.stroke();
  }
}

function nail(g: CanvasRenderingContext2D, x: number, y: number, rad: number): void {
  const gr = g.createRadialGradient(x - rad * 0.3, y - rad * 0.3, 0, x, y, rad);
  gr.addColorStop(0, "#c4a98a"); gr.addColorStop(0.6, "#6b4a32"); gr.addColorStop(1, "#2a1a10");
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 6.3); g.fill();
  g.strokeStyle = "rgba(120,50,20,0.5)"; g.lineWidth = rad * 0.5; g.beginPath(); g.moveTo(x, y + rad); g.lineTo(x + rad * 0.3, y + rad * 3.2); g.stroke();
}

function tape(g: CanvasRenderingContext2D, x: number, y: number, len: number, ang: number): void {
  g.save(); g.translate(x, y); g.rotate(ang);
  g.fillStyle = "rgba(214,196,150,0.78)"; g.fillRect(-len / 2, -len * 0.17, len, len * 0.34);
  g.fillStyle = "rgba(255,255,255,0.18)"; g.fillRect(-len / 2, -len * 0.17, len, len * 0.06);
  g.restore();
}

function stroke(g: CanvasRenderingContext2D, pts: [number, number][], color: string, lw: number): void {
  g.strokeStyle = color; g.lineWidth = lw; g.lineCap = "round"; g.lineJoin = "round";
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
}

export function paintHorrorTarget(a: PaintTargetArgs): void {
  const { g, width: w, height: h, label, letter, state } = a;
  const L = LOOKS[state], r = mulberry(hashString(label + "|" + letter));
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; g.shadowBlur = 0; g.textAlign = "left"; g.textBaseline = "alphabetic";
  g.clearRect(0, 0, w, h);
  drawBoard(g, w, h, L.board, r);

  const m = Math.max(14, h * 0.055), pad = h * 0.05;
  const px = m, py = m, pw = w - 2 * m, ph = h - 2 * m;
  const jitter = Math.max(2, h * 0.007);
  const pathSeed = hashString(label + letter + "p");

  // lueur d'état (sous la feuille)
  if (L.glow) {
    g.save(); g.shadowColor = L.glow; g.shadowBlur = h * (state === "selected" ? 0.07 : 0.09); g.fillStyle = L.glow;
    tornPath(g, px, py, pw, ph, mulberry(pathSeed), jitter); g.fill(); g.restore();
  }
  // feuille
  g.save();
  tornPath(g, px, py, pw, ph, mulberry(pathSeed), jitter);
  const grad = g.createLinearGradient(0, py, 0, py + ph); grad.addColorStop(0, L.paperA); grad.addColorStop(1, L.paperB);
  g.fillStyle = grad; g.fill();
  g.clip();
  const pat = g.createPattern(getPaperNoise(), "repeat");
  if (pat) { g.globalCompositeOperation = state === "wrong" ? "overlay" : "multiply"; g.globalAlpha = state === "wrong" ? 0.35 : 0.55; g.fillStyle = pat; g.fillRect(px, py, pw, ph); g.globalCompositeOperation = "source-over"; g.globalAlpha = 1; }
  // bords brunis
  const ed = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.62);
  ed.addColorStop(0, "rgba(40,24,6,0)"); ed.addColorStop(1, state === "wrong" ? "rgba(0,0,0,0.5)" : "rgba(60,36,8,0.5)");
  g.fillStyle = ed; g.fillRect(px, py, pw, ph);
  // pli central
  g.fillStyle = "rgba(0,0,0,0.07)"; g.fillRect(px, py + ph * 0.5 - 1, pw, 3);
  // page de journal intime : lignes, marge rouge, trous de spirale, tache de café, pâtés d'encre
  g.strokeStyle = state === "wrong" ? "rgba(255,200,190,0.08)" : "rgba(40,60,110,0.17)"; g.lineWidth = 2;
  for (let y = py + ph * 0.16; y < py + ph; y += ph * 0.17) { g.beginPath(); g.moveTo(px, y); g.lineTo(px + pw, y); g.stroke(); }
  g.fillStyle = state === "wrong" ? "rgba(255,120,100,0.2)" : "rgba(170,30,24,0.38)"; g.fillRect(px + pw * 0.078, py, 2, ph);
  g.fillStyle = "rgba(0,0,0,0.55)"; for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(px + 6, py + ph * (0.14 + k * 0.24), Math.max(4, h * 0.016), 0, 6.3); g.fill(); }
  if (state !== "wrong") { const cx = px + pw * (0.55 + r() * 0.35), cy = py + ph * (0.25 + r() * 0.5), cr = ph * 0.2; g.strokeStyle = "rgba(96,58,20,0.22)"; g.lineWidth = Math.max(4, h * 0.012); g.beginPath(); g.arc(cx, cy, cr, 0.3, 5.6); g.stroke(); }
  for (let i = 0; i < 3; i++) { g.fillStyle = `rgba(20,16,40,${0.15 + r() * 0.2})`; g.beginPath(); g.ellipse(px + pw * r(), py + ph * (0.75 + r() * 0.2), 3 + r() * 9, 2 + r() * 6, r() * 3, 0, 6.3); g.fill(); }
  if (state === "wrong") { // paume sanglante étalée en filigrane (sous le texte)
    g.fillStyle = "rgba(10,0,0,0.28)"; g.beginPath(); g.ellipse(px + pw * 0.86, py + ph * 0.58, ph * 0.2, ph * 0.26, 0.3, 0, 6.3); g.fill();
    for (let f = 0; f < 4; f++) { g.beginPath(); g.ellipse(px + pw * (0.8 + f * 0.04), py + ph * (0.24 - Math.abs(f - 1.5) * 0.03), ph * 0.045, ph * 0.14, -0.2 + f * 0.12, 0, 6.3); g.fill(); }
  }
  if (state === "correct") { // volutes spectrales
    g.strokeStyle = "rgba(40,170,110,0.28)"; g.lineWidth = Math.max(3, h * 0.012);
    for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(px, py + ph * (0.3 + k * 0.2)); g.bezierCurveTo(px + pw * 0.3, py + ph * (0.1 + k * 0.3), px + pw * 0.6, py + ph * (0.9 - k * 0.2), px + pw, py + ph * (0.4 + k * 0.15)); g.stroke(); }
  }
  if (state === "correct") {
    const mist = g.createRadialGradient(w * 0.2, h * 0.5, 0, w * 0.2, h * 0.5, w * 0.5);
    mist.addColorStop(0, "rgba(160,255,210,0.3)"); mist.addColorStop(1, "rgba(160,255,210,0)"); g.fillStyle = mist; g.fillRect(px, py, pw, ph);
  }
  if (state === "wrong") {
    // sang séché : coulures depuis le bord supérieur et éclaboussures
    for (let i = 0; i < 6; i++) {
      const x = px + pw * (0.04 + r() * 0.92), len = ph * (0.08 + r() * 0.14), wd = Math.max(5, h * 0.016);
      g.fillStyle = "rgba(170,30,20,0.85)"; g.fillRect(x - wd / 2, py, wd, len);
      g.beginPath(); g.arc(x, py + len, wd * 0.75, 0, 6.3); g.fill();
    }
    for (let i = 0; i < 18; i++) { g.fillStyle = `rgba(150,24,16,${0.35 + r() * 0.4})`; g.beginPath(); g.arc(px + r() * pw, py + ph * (0.7 + r() * 0.3), 2 + r() * h * 0.014, 0, 6.3); g.fill(); }
  }
  g.restore();

  // cadre d'état
  if (L.frame) {
    g.save(); tornPath(g, px, py, pw, ph, mulberry(pathSeed), jitter);
    g.lineWidth = Math.max(4, h * 0.016); g.strokeStyle = L.frame; g.stroke(); g.restore();
  }
  // cire de bougie qui a coulé sur la page sélectionnée
  if (state === "selected") for (let k = 0; k < 3; k++) {
    const wx = px + pw * (0.1 + k * 0.17 + r() * 0.05), wl = ph * (0.14 + r() * 0.2), ww = Math.max(8, h * 0.03);
    g.fillStyle = "rgba(240,230,198,0.96)"; g.beginPath(); g.moveTo(wx - ww, py - 2); g.lineTo(wx + ww, py - 2); g.lineTo(wx + ww * 0.45, py + wl); g.arc(wx, py + wl, ww * 0.45, 0, Math.PI); g.closePath(); g.fill();
    g.fillStyle = "rgba(120,90,40,0.25)"; g.fillRect(wx + ww * 0.3, py, ww * 0.25, wl);
  }
  // coulures de sang qui débordent de la page fausse
  if (state === "wrong") for (let k = 0; k < 4; k++) { const dx = px + pw * (0.1 + r() * 0.8), dl = h * (0.03 + r() * 0.04); g.fillStyle = "rgba(150,22,14,0.95)"; g.fillRect(dx - 3, py + ph - 4, 6, dl); g.beginPath(); g.arc(dx, py + ph - 4 + dl, 4.5, 0, 6.3); g.fill(); }
  // adhésif + clous
  tape(g, px + pw * 0.08, py + 2, h * 0.2, -0.45); tape(g, px + pw * 0.92, py + 2, h * 0.2, 0.5);
  nail(g, m * 0.5, h - m * 0.5, Math.max(4, h * 0.014)); nail(g, w - m * 0.5, h - m * 0.5, Math.max(4, h * 0.014));

  // pastille de lettre (tampon)
  const R = Math.min(h * 0.17, w * 0.065), bx = px + pad + R, by = py + ph / 2;
  g.save();
  if (state === "selected") { g.shadowColor = "rgba(255,154,46,0.8)"; g.shadowBlur = R * 0.5; }
  const multi = paintMode.multi; // QCM multiple : case carrée à cocher ; réponse unique : pastille ronde
  const shape = (k: number) => { g.beginPath(); if (multi) g.roundRect(bx - R * k, by - R * k, 2 * R * k, 2 * R * k, R * 0.22 * k); else g.arc(bx, by, R * k, 0, 6.3); };
  g.fillStyle = L.badgeFill; shape(1); g.fill(); g.shadowBlur = 0;
  g.lineWidth = Math.max(3, R * 0.1); g.strokeStyle = L.badgeRing; shape(0.86); g.stroke();
  g.restore();
  g.fillStyle = L.badgeInk; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `400 ${Math.round(R * 1.15)}px ${CANVAS_FONT}`;
  g.fillText(letter, bx, by + R * 0.04);
  // marque de verdict sur la pastille
  if (state === "correct" || state === "wrong") {
    const mx = bx + R * 0.72, my = by - R * 0.72, mr = R * 0.42;
    g.fillStyle = state === "correct" ? "#4dffa6" : "#ff5a44"; g.beginPath(); g.arc(mx, my, mr, 0, 6.3); g.fill();
    const lw = Math.max(3, mr * 0.28), ink = "#06130c";
    if (state === "correct") stroke(g, [[mx - mr * 0.5, my + mr * 0.02], [mx - mr * 0.12, my + mr * 0.42], [mx + mr * 0.55, my - mr * 0.4]], ink, lw);
    else { stroke(g, [[mx - mr * 0.42, my - mr * 0.42], [mx + mr * 0.42, my + mr * 0.42]], "#200402", lw); stroke(g, [[mx + mr * 0.42, my - mr * 0.42], [mx - mr * 0.42, my + mr * 0.42]], "#200402", lw); }
  }

  if (multi && state === "selected") { // coche : la sélection ne repose pas que sur la couleur
    const mx = bx + R * 0.72, my = by + R * 0.72, mr = R * 0.42;
    g.fillStyle = "#4dffa6"; g.beginPath(); g.roundRect(mx - mr, my - mr, 2 * mr, 2 * mr, mr * 0.25); g.fill();
    stroke(g, [[mx - mr * 0.5, my + mr * 0.02], [mx - mr * 0.12, my + mr * 0.42], [mx + mr * 0.55, my - mr * 0.4]], "#06130c", Math.max(3, mr * 0.28));
  }

  // texte : jamais de débordement (fitText), minPx ≥ 22 pour un canvas de 1024 px
  const tx = bx + R + pad * 0.9, tr = px + pw - pad * 1.1;
  const scale = w / 1024, minPx = Math.max(22, 22 * scale);
  const maxW = Math.max(40, tr - tx), maxH = Math.max(30, ph - pad * 1.2);
  const f = fitText(g, label, { maxW, maxH, fontFamily: CANVAS_FONT, minPx, maxPx: Math.min(h * 0.22, 88 * scale), lineHeight: 1.18 });
  g.fillStyle = L.ink; g.textAlign = "left"; g.textBaseline = "middle";
  const top = by - ((f.lines.length - 1) / 2) * f.lineHeightPx;
  f.lines.forEach((ln, i) => g.fillText(ln, tx, top + i * f.lineHeightPx));
  g.restore();
}

export function paintHorrorValidate(a: PaintValidateArgs): void {
  const { g, width: w, height: h, enabled } = a;
  const r = mulberry(4242);
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; g.shadowBlur = 0;
  const bg = g.createLinearGradient(0, 0, 0, h);
  if (enabled) { bg.addColorStop(0, "#143524"); bg.addColorStop(1, "#0a1d13"); } else { bg.addColorStop(0, "#3a312b"); bg.addColorStop(1, "#231d19"); }
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${enabled ? "0,0,0" : "140,70,30"},${r() * 0.25})`; g.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3); }
  for (let i = 0; i < 6; i++) { const x = r() * w, gr = g.createLinearGradient(0, 0, 0, h * 0.8); gr.addColorStop(0, "rgba(110,50,20,0.4)"); gr.addColorStop(1, "rgba(110,50,20,0)"); g.fillStyle = gr; g.fillRect(x, 0, 3 + r() * 6, h * (0.3 + r() * 0.5)); }
  const bw = Math.max(6, h * 0.05);
  g.lineWidth = bw; g.strokeStyle = enabled ? "#4dffa6" : "#5a4c42";
  if (enabled) { g.shadowColor = "#4dffa6"; g.shadowBlur = h * 0.08; }
  g.strokeRect(bw / 2 + 2, bw / 2 + 2, w - bw - 4, h - bw - 4); g.shadowBlur = 0;
  for (const [x, y] of [[0.07, 0.17], [0.93, 0.17], [0.07, 0.83], [0.93, 0.83]] as const) {
    g.fillStyle = "#6b4a32"; g.beginPath(); g.arc(w * x, h * y, h * 0.04, 0, 6.3); g.fill();
    g.fillStyle = "rgba(255,230,190,0.4)"; g.beginPath(); g.arc(w * x - h * 0.01, h * y - h * 0.01, h * 0.015, 0, 6.3); g.fill();
  }
  const f = fitText(g, "VALIDER", { maxW: w * 0.78, maxH: h * 0.6, fontFamily: CANVAS_FONT, minPx: 22, maxPx: h * 0.5 });
  g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = enabled ? "#b8ffd8" : "#b9ad9c";
  if (enabled) { g.shadowColor = "#4dffa6"; g.shadowBlur = h * 0.06; }
  g.fillText(f.lines[0] ?? "VALIDER", w / 2, h / 2 + f.fontPx * 0.04);
  g.restore();
}
