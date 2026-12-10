import * as THREE from "three";
import { fitText } from "../../engine/fitText";
import { blotch, makeCanvas, mulberry, speckle, toTexture, type Rand } from "./textures";

/** Peintures canvas du décor narratif (messages au sang, empreintes, dessins d'enfant, planche Ouija, miroir…). */

export const HAND_FONT = '"Reenie Beanie", "Segoe Print", "Bradley Hand", cursive';

/** Coulure de sang : traînée verticale à tête arrondie. */
function drip(g: CanvasRenderingContext2D, x: number, y: number, len: number, w: number, rgb = "112,10,8"): void {
  const gr = g.createLinearGradient(0, y, 0, y + len);
  gr.addColorStop(0, `rgba(${rgb},0.95)`); gr.addColorStop(1, `rgba(${rgb},0.75)`);
  g.fillStyle = gr; g.fillRect(x - w / 2, y, w, len);
  g.beginPath(); g.arc(x, y + len, w * 0.8, 0, 6.3); g.fill();
}

/** Message écrit au sang, lettre par lettre (tremblé) avec coulures. Fond transparent. */
export function paintBloodWriting(g: CanvasRenderingContext2D, w: number, h: number, text: string, seed: number): void {
  const r = mulberry(seed);
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
  const f = fitText(g, text, { maxW: w * 0.94, maxH: h * 0.62, fontFamily: HAND_FONT, weight: 700, minPx: 30, maxPx: h * 0.8, lineHeight: 1.05 });
  g.textBaseline = "alphabetic"; g.textAlign = "left";
  const totalH = f.lines.length * f.lineHeightPx;
  f.lines.forEach((ln, li) => {
    const lw = g.measureText(ln).width;
    let x = (w - lw) / 2; const base = (h * 0.62 - totalH) / 2 + h * 0.12 + (li + 0.85) * f.lineHeightPx;
    for (const ch of ln) {
      const cw = g.measureText(ch).width, jy = (r() - 0.5) * f.fontPx * 0.1, rot = (r() - 0.5) * 0.12;
      g.save(); g.translate(x + cw / 2, base + jy); g.rotate(rot);
      g.shadowColor = "rgba(150,10,8,0.55)"; g.shadowBlur = f.fontPx * 0.06;
      g.lineWidth = f.fontPx * 0.05; g.strokeStyle = "rgba(78,6,5,0.9)"; g.strokeText(ch, -cw / 2, 0);
      g.fillStyle = r() < 0.5 ? "#8a0e0a" : "#7a0b08"; g.fillText(ch, -cw / 2, 0);
      g.restore();
      if (ch !== " " && r() < 0.55) drip(g, x + cw * (0.2 + r() * 0.6), base + jy + f.fontPx * 0.05, f.fontPx * (0.15 + r() * 0.9), Math.max(2.5, f.fontPx * (0.03 + r() * 0.03)));
      x += cw;
    }
  });
  g.restore();
}

/** Texture de texte au sang ; se repeint quand la police manuscrite est chargée. */
export function writingTexture(text: string, seed: number, W = 1024, H = 256): { tex: THREE.CanvasTexture; repaint: () => void } {
  const [c, g] = makeCanvas(W, H);
  const tex = toTexture(c, false);
  const repaint = (): void => { paintBloodWriting(g, W, H, text, seed); tex.needsUpdate = true; };
  repaint();
  return { tex, repaint };
}

/** Main ensanglantée. Alpha. */
export function handprintTexture(seed: number): THREE.CanvasTexture {
  const r = mulberry(seed), W = 128, H = 192, [c, g] = makeCanvas(W, H);
  g.translate(W / 2, H * 0.62); g.rotate((r() - 0.5) * 0.3);
  g.fillStyle = "rgba(106,9,7,0.88)";
  g.beginPath(); g.ellipse(0, 0, W * 0.25, H * 0.19, 0, 0, 6.3); g.fill();
  const fingers: [number, number, number][] = [[-0.62, 0.95, 0.9], [-0.22, 1.1, 1.05], [0.12, 1.15, 1.1], [0.5, 1.0, 0.95], [-1.25, 0.62, 0.6]];
  fingers.forEach(([a, len, wd], i) => {
    g.save(); g.translate(i === 4 ? -W * 0.2 : (i - 1.5) * W * 0.13, i === 4 ? -H * 0.02 : -H * 0.13);
    g.rotate(a * (i === 4 ? 1 : 0.35)); g.lineCap = "round"; g.lineWidth = W * 0.095 * wd; g.strokeStyle = "rgba(106,9,7,0.88)";
    g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -H * 0.3 * len); g.stroke(); g.restore();
  });
  g.setTransform(1, 0, 0, 1, 0, 0);
  for (let i = 0; i < 5; i++) drip(g, W * (0.3 + r() * 0.4), H * (0.7 + r() * 0.1), H * (0.05 + r() * 0.15), 2 + r() * 3);
  speckle(g, W, H, r, 500, 0.35);
  return toTexture(c, false);
}

/** Empreinte de chaussure ensanglantée. Alpha. `left` = pied gauche. */
export function footprintTexture(left: boolean): THREE.CanvasTexture {
  const W = 64, H = 128, [c, g] = makeCanvas(W, H), r = mulberry(left ? 5 : 6);
  g.fillStyle = "rgba(92,8,6,0.85)";
  g.beginPath(); g.ellipse(W / 2 + (left ? -1 : 1), H * 0.3, W * 0.3, H * 0.24, 0, 0, 6.3); g.fill();
  g.beginPath(); g.ellipse(W / 2, H * 0.78, W * 0.22, H * 0.13, 0, 0, 6.3); g.fill();
  g.fillRect(W * 0.38, H * 0.45, W * 0.24, H * 0.22);
  speckle(g, W, H, r, 120, 0.4);
  return toTexture(c, false);
}

/** Dessin d'enfant au crayon gras, dérangeant. Papier opaque 256×320. */
export function childDrawingTexture(variant: number): THREE.CanvasTexture {
  const W = 256, H = 320, [c, g] = makeCanvas(W, H), r = mulberry(300 + variant);
  g.fillStyle = "#d9d0b4"; g.fillRect(0, 0, W, H);
  blotch(g, W * 0.8, H * 0.1, 70, 60, "120,90,40", 0.35); blotch(g, W * 0.1, H * 0.9, 80, 70, "100,70,30", 0.3);
  const crayon = (pts: [number, number][], col: string, lw: number): void => {
    g.lineCap = "round"; g.lineJoin = "round";
    for (let k = 0; k < 3; k++) {
      g.strokeStyle = col; g.lineWidth = lw; g.globalAlpha = 0.5 + r() * 0.3; g.beginPath();
      pts.forEach(([x, y], i) => { const px = x + (r() - 0.5) * 2.2, py = y + (r() - 0.5) * 2.2; i ? g.lineTo(px, py) : g.moveTo(px, py); }); g.stroke();
    }
    g.globalAlpha = 1;
  };
  const stick = (x: number, y: number, s: number, col: string): void => {
    g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 9 * s, 0, 6.3); g.stroke();
    crayon([[x, y + 9 * s], [x, y + 38 * s]], col, 3); crayon([[x - 16 * s, y + 24 * s], [x + 16 * s, y + 24 * s]], col, 3);
    crayon([[x, y + 38 * s], [x - 11 * s, y + 62 * s]], col, 3); crayon([[x, y + 38 * s], [x + 11 * s, y + 62 * s]], col, 3);
  };
  if (variant === 0) {
    crayon([[30, 200], [30, 130], [90, 90], [150, 130], [150, 200], [30, 200]], "#2d4aa0", 3);
    crayon([[60, 200], [60, 160], [90, 160], [90, 200]], "#2d4aa0", 3);
    g.fillStyle = "#e0b020"; g.beginPath(); g.arc(210, 40, 18, 0, 6.3); g.fill();
    stick(172, 180, 0.7, "#2a8a3a"); stick(200, 178, 0.55, "#c0306a"); stick(224, 184, 0.45, "#c06a20");
    // silhouette noire à la fenêtre, yeux rouges
    g.fillStyle = "#101010"; g.fillRect(100, 150, 40, 50); g.fillStyle = "#c01010"; g.fillRect(108, 164, 6, 4); g.fillRect(126, 164, 6, 4);
    crayon([[100, 200], [92, 240]], "#101010", 5); crayon([[140, 200], [150, 245]], "#101010", 5);
    g.font = `700 30px ${HAND_FONT}`; g.fillStyle = "#4a2a8a"; g.fillText("ma famille", 56, 36);
    g.fillStyle = "#101010"; g.font = `700 24px ${HAND_FONT}`; g.fillText("(il est là aussi)", 50, 290);
  } else if (variant === 1) {
    crayon([[20, 230], [236, 230]], "#5a3a1a", 4); crayon([[40, 200], [200, 200], [200, 230], [40, 230]], "#2d4aa0", 3);
    g.strokeStyle = "#c0306a"; g.lineWidth = 3; g.beginPath(); g.arc(70, 190, 10, 0, 6.3); g.stroke(); crayon([[80, 190], [160, 196]], "#c0306a", 3);
    // forme sous le lit
    g.fillStyle = "#0c0c0c"; g.beginPath(); g.ellipse(120, 246, 70, 14, 0, 0, 6.3); g.fill();
    crayon([[56, 246], [34, 270], [40, 290]], "#0c0c0c", 4); crayon([[184, 246], [208, 268], [200, 292]], "#0c0c0c", 4);
    g.fillStyle = "#c01010"; g.fillRect(104, 240, 6, 4); g.fillRect(126, 240, 6, 4);
    g.font = `700 32px ${HAND_FONT}`; g.fillStyle = "#8a1010"; g.fillText("il est sous", 40, 60); g.fillText("mon lit", 70, 96);
  } else {
    stick(128, 110, 1.3, "#101010");
    g.fillStyle = "#101010"; g.beginPath(); g.arc(128, 110, 20, 0, 6.3); g.fill();
    for (let i = 0; i < 16; i++) crayon([[108 + r() * 40, 92 + r() * 36], [108 + r() * 40, 92 + r() * 36]], "#101010", 4);
    g.font = `700 34px ${HAND_FONT}`; g.fillStyle = "#8a1010"; g.fillText("ne le regarde", 24, 270); g.fillText("pas dans les yeux", 14, 304);
  }
  speckle(g, W, H, r, 1500, 0.1);
  return toTexture(c, false);
}

/** Positions (pixels) des lettres de la planche, pour piloter la planchette. */
const OUIJA_W = 1024, OUIJA_H = 640;
export function ouijaPos(ch: string): [number, number] {
  const A = "ABCDEFGHIJKLM", B = "NOPQRSTUVWXYZ";
  let i = A.indexOf(ch);
  if (i >= 0) return [512 + (i - 6) * 64, 250 - 36 + Math.pow(i - 6, 2) * 2.2];
  i = B.indexOf(ch);
  if (i >= 0) return [512 + (i - 6) * 64, 350 - 36 + Math.pow(i - 6, 2) * 2.2];
  return [512, 480];
}
export function ouijaTexture(): THREE.CanvasTexture {
  const r = mulberry(77), [c, g] = makeCanvas(OUIJA_W, OUIJA_H);
  const bg = g.createLinearGradient(0, 0, OUIJA_W, OUIJA_H); bg.addColorStop(0, "#6b4a2a"); bg.addColorStop(1, "#4a3018");
  g.fillStyle = bg; g.fillRect(0, 0, OUIJA_W, OUIJA_H);
  for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(0,0,0,${0.05 + r() * 0.1})`; g.lineWidth = 1 + r() * 2; const y = r() * OUIJA_H; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(300, y + (r() - 0.5) * 14, 700, y + (r() - 0.5) * 14, OUIJA_W, y); g.stroke(); }
  g.strokeStyle = "#1a0f06"; g.lineWidth = 8; g.strokeRect(18, 18, OUIJA_W - 36, OUIJA_H - 36);
  g.lineWidth = 3; g.strokeRect(34, 34, OUIJA_W - 68, OUIJA_H - 68);
  g.fillStyle = "#150c05"; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = `700 54px "Special Elite", "Courier New", monospace`;
  for (const ch of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") { const [x, y] = ouijaPos(ch); g.fillText(ch, x, y); }
  g.font = `700 46px "Special Elite", "Courier New", monospace`;
  "1234567890".split("").forEach((d, i) => g.fillText(d, 512 + (i - 4.5) * 62, 440));
  g.font = `700 58px "Special Elite", "Courier New", monospace`; g.fillText("OUI", 150, 110); g.fillText("NON", 874, 110);
  g.font = `700 40px "Special Elite", "Courier New", monospace`; g.fillText("AU REVOIR", 512, 560);
  // soleil et lune
  g.beginPath(); g.arc(120, 560, 26, 0, 6.3); g.stroke(); g.beginPath(); g.arc(904, 560, 26, 0.5, 5.8); g.stroke();
  blotch(g, 700, 300, 160, 120, "30,6,4", 0.4);
  speckle(g, OUIJA_W, OUIJA_H, r, 5000, 0.15);
  return toTexture(c, false);
}

/** Miroir fêlé, piqué, verdâtre. */
export function mirrorTexture(): THREE.CanvasTexture {
  const r = mulberry(404), W = 256, H = 384, [c, g] = makeCanvas(W, H);
  const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, "#26302f"); gr.addColorStop(0.5, "#0f1514"); gr.addColorStop(1, "#1b2423");
  g.fillStyle = gr; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 9; i++) blotch(g, r() * W, r() * H, 20 + r() * 50, 20 + r() * 60, "5,8,8", 0.5);
  const cx = W * 0.62, cy = H * 0.34;
  g.lineCap = "round";
  for (let i = 0; i < 12; i++) {
    let a = r() * 6.3, x = cx, y = cy; const segs = 4 + Math.floor(r() * 5);
    for (let s = 0; s < segs; s++) {
      a += (r() - 0.5) * 0.6; const l = 14 + r() * 40, nx = x + Math.cos(a) * l, ny = y + Math.sin(a) * l;
      g.strokeStyle = "rgba(0,0,0,0.85)"; g.lineWidth = 2.6; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
      g.strokeStyle = "rgba(190,215,210,0.6)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x + 1, y); g.lineTo(nx + 1, ny); g.stroke();
      x = nx; y = ny;
    }
  }
  const edge = g.createRadialGradient(W / 2, H / 2, W * 0.3, W / 2, H / 2, H * 0.62); edge.addColorStop(0, "rgba(0,0,0,0)"); edge.addColorStop(1, "rgba(0,0,0,0.7)");
  g.fillStyle = edge; g.fillRect(0, 0, W, H);
  speckle(g, W, H, r, 1500, 0.2, true);
  return toTexture(c, false);
}

/** Cercle de sel et sigles. Alpha. */
export function circleTexture(): THREE.CanvasTexture {
  const r = mulberry(88), S = 512, [c, g] = makeCanvas(S, S);
  blotch(g, S / 2, S / 2, 120, 120, "20,4,4", 0.6);
  const salt = (rad: number, n: number): void => {
    for (let i = 0; i < n; i++) { const a = r() * 6.3, d = rad + (r() - 0.5) * 9; g.fillStyle = `rgba(235,232,220,${0.5 + r() * 0.5})`; g.fillRect(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, 1.5 + r() * 2.5, 1.5 + r() * 2.5); }
  };
  salt(222, 2600); salt(196, 1500);
  g.strokeStyle = "rgba(225,222,210,0.85)"; g.lineWidth = 3; g.lineCap = "round";
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * 6.3, x = S / 2 + Math.cos(a) * 160, y = S / 2 + Math.sin(a) * 160;
    g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(-14, -16); g.lineTo(14, 0); g.lineTo(-14, 16); g.moveTo(0, -16); g.lineTo(0, 16); g.stroke(); g.restore();
  }
  g.beginPath(); for (let k = 0; k < 6; k++) { const a = (k / 6) * 6.3 - 1.57; const x = S / 2 + Math.cos(a * 1) * 120, y = S / 2 + Math.sin(a) * 120; k ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath(); g.stroke();
  return toTexture(c, false);
}

type Humanoid = "maigre" | "dame" | "enfant";
/** Silhouette de présence (alpha). Halo pâle pour qu'elle se détache du noir. 256×640. */
export function presenceTexture(kind: Humanoid): THREE.CanvasTexture {
  const W = 256, H = 640, [c, g] = makeCanvas(W, H);
  const rim = kind === "dame" ? "rgba(210,225,255,0.9)" : "rgba(150,185,225,0.85)";
  g.shadowColor = rim; g.shadowBlur = 20; g.fillStyle = kind === "dame" ? "#0a0b0e" : "#000";
  const body = (): void => {
    const hx = W / 2 + (kind === "maigre" ? 14 : 0), hy = kind === "enfant" ? 300 : 70, hs = kind === "enfant" ? 1.5 : 1;
    // tête penchée
    g.save(); g.translate(hx, hy); g.rotate(kind === "dame" ? 0.1 : 0.28); g.beginPath(); g.ellipse(0, 0, 22 * hs, 30 * hs, 0, 0, 6.3); g.fill(); g.restore();
    const top = kind === "enfant" ? 345 : 98;
    g.fillRect(hx - 8, top - 18, 16, 24);
    if (kind === "dame") {
      g.beginPath(); g.moveTo(W / 2 - 34, top); g.quadraticCurveTo(W / 2, top - 14, W / 2 + 34, top); g.lineTo(W / 2 + 80, H - 30); g.quadraticCurveTo(W / 2, H - 6, W / 2 - 80, H - 30); g.closePath(); g.fill();
    } else {
      g.beginPath(); g.moveTo(W / 2 - 34, top + 6); g.quadraticCurveTo(W / 2, top - 8, W / 2 + 34, top + 6); g.lineTo(W / 2 + 22, top + 170); g.lineTo(W / 2 - 22, top + 170); g.closePath(); g.fill();
      g.lineCap = "round"; g.lineJoin = "round"; g.strokeStyle = "#000"; g.lineWidth = kind === "enfant" ? 12 : 11;
      g.beginPath(); g.moveTo(W / 2 - 32, top + 12); g.lineTo(W / 2 - 52, top + 120); g.lineTo(W / 2 - 46, top + 250); g.stroke();
      g.beginPath(); g.moveTo(W / 2 + 32, top + 12); g.lineTo(W / 2 + 54, top + 130); g.lineTo(W / 2 + 50, top + 262); g.stroke();
      g.lineWidth = 14; g.beginPath(); g.moveTo(W / 2 - 14, top + 165); g.lineTo(W / 2 - 18, H - 20); g.stroke();
      g.beginPath(); g.moveTo(W / 2 + 14, top + 165); g.lineTo(W / 2 + 20, H - 20); g.stroke();
    }
  };
  body();
  g.shadowBlur = 0;
  // la dame blanche : robe pâle fondue vers le bas, cheveux noirs sur le visage
  if (kind === "dame") {
    const gr = g.createLinearGradient(0, 100, 0, H); gr.addColorStop(0, "rgba(205,214,228,0.78)"); gr.addColorStop(1, "rgba(205,214,228,0)");
    g.fillStyle = gr; g.beginPath(); g.moveTo(W / 2 - 32, 100); g.quadraticCurveTo(W / 2, 90, W / 2 + 32, 100); g.lineTo(W / 2 + 76, H - 30); g.quadraticCurveTo(W / 2, H - 6, W / 2 - 76, H - 30); g.closePath(); g.fill();
    g.strokeStyle = "#050507"; g.lineWidth = 3;
    for (let i = 0; i < 26; i++) { const x = W / 2 - 24 + i * 1.9; g.beginPath(); g.moveTo(x, 46); g.quadraticCurveTo(x + (i % 3 - 1) * 10, 130, x + (i % 5 - 2) * 8, 210 + (i % 4) * 14); g.stroke(); }
    g.fillStyle = "#050507"; g.beginPath(); g.ellipse(W / 2, 72, 24, 32, 0.1, 0, 6.3); g.fill();
  }
  return toTexture(c, false);
}

/** Ombre allongée sans source : silhouette noire floue (alpha). */
export function shadowFigureTexture(): THREE.CanvasTexture {
  const W = 128, H = 384, [c, g] = makeCanvas(W, H);
  g.filter = "blur(5px)"; g.fillStyle = "#000";
  g.beginPath(); g.ellipse(W / 2, 40, 16, 22, 0, 0, 6.3); g.fill();
  g.fillRect(W / 2 - 5, 56, 10, 14);
  g.beginPath(); g.moveTo(W / 2 - 24, 74); g.lineTo(W / 2 + 24, 74); g.lineTo(W / 2 + 14, 210); g.lineTo(W / 2 - 14, 210); g.closePath(); g.fill();
  g.lineWidth = 9; g.strokeStyle = "#000"; g.lineCap = "round";
  g.beginPath(); g.moveTo(W / 2 - 24, 80); g.lineTo(W / 2 - 40, 230); g.stroke(); g.beginPath(); g.moveTo(W / 2 + 24, 80); g.lineTo(W / 2 + 40, 240); g.stroke();
  g.lineWidth = 11; g.beginPath(); g.moveTo(W / 2 - 8, 205); g.lineTo(W / 2 - 12, 370); g.stroke(); g.beginPath(); g.moveTo(W / 2 + 8, 205); g.lineTo(W / 2 + 12, 370); g.stroke();
  return toTexture(c, false);
}

/** Yeux qui brillent (sprite). */
export function eyesTexture(): THREE.CanvasTexture {
  const W = 128, H = 64, [c, g] = makeCanvas(W, H);
  for (const x of [38, 90]) {
    const gr = g.createRadialGradient(x, 32, 0, x, 32, 22); gr.addColorStop(0, "rgba(255,255,240,1)"); gr.addColorStop(0.2, "rgba(190,255,215,0.9)"); gr.addColorStop(1, "rgba(120,255,180,0)");
    g.fillStyle = gr; g.fillRect(x - 24, 8, 48, 48);
    g.fillStyle = "#020202"; g.beginPath(); g.ellipse(x, 32, 2.2, 6, 0, 0, 6.3); g.fill();
  }
  return toTexture(c, false);
}

/** Flaque sombre humide (alpha). */
export function puddleTexture(): THREE.CanvasTexture {
  const S = 128, [c, g] = makeCanvas(S, S), r: Rand = mulberry(9);
  blotch(g, S / 2, S / 2, 52, 40, "2,3,5", 0.95);
  for (let i = 0; i < 5; i++) blotch(g, S / 2 + (r() - 0.5) * 60, S / 2 + (r() - 0.5) * 50, 16 + r() * 14, 12 + r() * 12, "2,3,5", 0.6);
  return toTexture(c, false);
}
