import * as THREE from "three";

/** PRNG déterministe (mulberry32) : mêmes textures à chaque construction, pas de scintillement au repeint. */
export type Rand = () => number;
export function mulberry(seed: number): Rand {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return [c, c.getContext("2d")!];
}

export function toTexture(c: HTMLCanvasElement, repeat: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Grain : petits rectangles aléatoires (sombres ou clairs). */
export function speckle(g: CanvasRenderingContext2D, w: number, h: number, r: Rand, n: number, maxA: number, light = false): void {
  for (let i = 0; i < n; i++) {
    const a = r() * maxA, s = 1 + r() * 2;
    g.fillStyle = light ? `rgba(255,248,230,${a})` : `rgba(0,0,0,${a})`;
    g.fillRect(r() * w, r() * h, s, s);
  }
}

/** Dessine fn avec décalages ±largeur pour que les taches se raccordent à la répétition horizontale. */
export function wrapX(g: CanvasRenderingContext2D, w: number, fn: () => void): void {
  for (const dx of [-w, 0, w]) { g.save(); g.translate(dx, 0); fn(); g.restore(); }
}
export function wrapXY(g: CanvasRenderingContext2D, w: number, h: number, fn: () => void): void {
  for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { g.save(); g.translate(dx, dy); fn(); g.restore(); }
}

export function blotch(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rgb: string, a: number): void {
  g.save(); g.translate(x, y); g.scale(rx, ry);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, Math.PI * 2); g.fill(); g.restore();
}

/** Papier peint délabré. Tuile 6 m × 9 m (répétée en U uniquement). */
export function wallpaperTexture(S: number): THREE.CanvasTexture {
  const w = S, h = Math.round(S * 1.5), r = mulberry(11);
  const [c, g] = makeCanvas(w, h);
  g.fillStyle = "#3c4a45"; g.fillRect(0, 0, w, h);
  const period = w / 8;
  for (let i = 0; i < 8; i++) {
    g.fillStyle = "rgba(255,255,255,0.055)"; g.fillRect(i * period, 0, period / 2, h);
    g.fillStyle = "rgba(0,0,0,0.28)"; g.fillRect(i * period, 0, 2, h);
  }
  // damas
  for (let i = 0; i < 8; i++) for (let y = period * 0.5; y < h; y += period * 1.1) {
    const cx = i * period + period * 0.25, s = period * 0.22;
    g.fillStyle = "rgba(0,0,0,0.16)";
    g.beginPath(); g.moveTo(cx, y - s); g.lineTo(cx + s * 0.7, y); g.lineTo(cx, y + s); g.lineTo(cx - s * 0.7, y); g.closePath(); g.fill();
    g.fillStyle = "rgba(255,255,255,0.07)"; g.beginPath(); g.arc(cx, y, s * 0.2, 0, 6.3); g.fill();
  }
  wrapX(g, w, () => {
    for (let i = 0; i < 7; i++) blotch(g, r() * w, r() * h * 0.8, 30 + r() * 60, 60 + r() * 130, "78,58,28", 0.3 + r() * 0.25);
    for (let i = 0; i < 9; i++) blotch(g, r() * w, h - r() * h * 0.22, 25 + r() * 50, 20 + r() * 40, "14,26,16", 0.5);
  });
  // coulures
  for (let i = 0; i < 26; i++) {
    const x = r() * w, len = 60 + r() * 380, gr = g.createLinearGradient(0, 0, 0, len);
    gr.addColorStop(0, "rgba(40,30,18,0.45)"); gr.addColorStop(1, "rgba(40,30,18,0)");
    g.fillStyle = gr; g.fillRect(x, 0, 2 + r() * 4, len);
  }
  // lambeaux arrachés : plâtre apparent
  wrapX(g, w, () => {
    for (let k = 0; k < 4; k++) {
      const cx = r() * w, cy = h * (0.15 + r() * 0.65), rad = 40 + r() * 70;
      const pts: [number, number][] = [];
      for (let a = 0; a < 12; a++) { const an = (a / 12) * Math.PI * 2, rr = rad * (0.55 + r() * 0.6); pts.push([cx + Math.cos(an) * rr * 0.8, cy + Math.sin(an) * rr * 1.2]); }
      g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
      g.fillStyle = "#5d574d"; g.fill();
      g.lineWidth = 4; g.strokeStyle = "rgba(0,0,0,0.55)"; g.stroke();
      g.lineWidth = 2; g.strokeStyle = "rgba(220,210,180,0.18)"; g.stroke();
      blotch(g, cx, cy, rad * 0.7, rad, "20,16,10", 0.35);
    }
  });
  speckle(g, w, h, r, 9000, 0.1); speckle(g, w, h, r, 2500, 0.05, true);
  const top = g.createLinearGradient(0, 0, 0, h);
  top.addColorStop(0, "rgba(0,0,0,0.5)"); top.addColorStop(0.2, "rgba(0,0,0,0)"); top.addColorStop(0.85, "rgba(0,0,0,0)"); top.addColorStop(1, "rgba(0,0,0,0.5)");
  g.fillStyle = top; g.fillRect(0, 0, w, h);
  const t = toTexture(c, true); t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

/** Parquet sombre, lames décalées, taches. Tuile 4 m × 4 m. */
export function floorTexture(S: number): THREE.CanvasTexture {
  const r = mulberry(23), [c, g] = makeCanvas(S, S), ph = S / 16;
  g.fillStyle = "#1a130d"; g.fillRect(0, 0, S, S);
  const tones = ["#3a2a1c", "#32241a", "#41301f", "#2c2016", "#463524"];
  for (let row = 0; row < 16; row++) {
    let x = -r() * S * 0.4;
    while (x < S) {
      const len = S * (0.3 + r() * 0.45);
      g.fillStyle = tones[Math.floor(r() * tones.length)]!;
      g.fillRect(x + 1, row * ph + 1, len - 2, ph - 2);
      for (let i = 0; i < 6; i++) {
        g.strokeStyle = `rgba(${r() < 0.5 ? "0,0,0" : "255,220,170"},${0.06 + r() * 0.1})`; g.lineWidth = 1;
        const y = row * ph + 3 + r() * (ph - 6); g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y + (r() - 0.5) * 3); g.stroke();
      }
      x += len;
    }
  }
  wrapXY(g, S, S, () => {
    for (let i = 0; i < 6; i++) blotch(g, r() * S, r() * S, 30 + r() * 70, 25 + r() * 50, "10,6,4", 0.55);
    for (let i = 0; i < 2; i++) blotch(g, r() * S, r() * S, 40 + r() * 40, 30 + r() * 30, "70,10,8", 0.35);
  });
  speckle(g, S, S, r, 12000, 0.12);
  return toTexture(c, true);
}

export function plasterTexture(S: number): THREE.CanvasTexture {
  const r = mulberry(31), [c, g] = makeCanvas(S, S);
  g.fillStyle = "#3b3935"; g.fillRect(0, 0, S, S);
  wrapXY(g, S, S, () => {
    for (let i = 0; i < 8; i++) blotch(g, r() * S, r() * S, 30 + r() * 60, 30 + r() * 60, "20,16,10", 0.5);
    for (let i = 0; i < 4; i++) blotch(g, r() * S, r() * S, 40 + r() * 40, 40 + r() * 40, "90,80,60", 0.25);
  });
  g.strokeStyle = "rgba(0,0,0,0.5)"; g.lineWidth = 1.5;
  for (let i = 0; i < 5; i++) {
    let x = r() * S, y = r() * S; g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 8; k++) { x += (r() - 0.5) * 50; y += r() * 40; g.lineTo(x, y); } g.stroke();
  }
  speckle(g, S, S, r, 5000, 0.12);
  return toTexture(c, true);
}

export function woodTexture(S: number): THREE.CanvasTexture {
  const r = mulberry(47), [c, g] = makeCanvas(S, S);
  g.fillStyle = "#4a3624"; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 70; i++) {
    g.strokeStyle = `rgba(${r() < 0.6 ? "0,0,0" : "200,160,110"},${0.08 + r() * 0.16})`; g.lineWidth = 1 + r() * 2;
    const y = r() * S; g.beginPath(); g.moveTo(0, y);
    g.bezierCurveTo(S * 0.3, y + (r() - 0.5) * 12, S * 0.6, y + (r() - 0.5) * 12, S, y + (r() - 0.5) * 8); g.stroke();
  }
  for (let i = 0; i < 3; i++) { g.strokeStyle = "rgba(0,0,0,0.35)"; g.lineWidth = 2; g.beginPath(); g.ellipse(r() * S, r() * S, 6 + r() * 6, 3 + r() * 3, 0, 0, 6.3); g.stroke(); }
  speckle(g, S, S, r, 3000, 0.12);
  return toTexture(c, true);
}

export function rugTexture(): THREE.CanvasTexture {
  const r = mulberry(59), W = 512, H = 320, [c, g] = makeCanvas(W, H);
  g.fillStyle = "#4a1614"; g.fillRect(0, 0, W, H);
  g.strokeStyle = "#a6874a"; g.lineWidth = 6; g.strokeRect(14, 14, W - 28, H - 28);
  g.strokeStyle = "#2a0b0a"; g.lineWidth = 3; g.strokeRect(30, 30, W - 60, H - 60);
  g.fillStyle = "rgba(166,135,74,0.55)";
  for (let i = 0; i < 6; i++) {
    const cx = W / 2 + (i - 2.5) * 62;
    g.beginPath(); g.moveTo(cx, H / 2 - 50); g.lineTo(cx + 26, H / 2); g.lineTo(cx, H / 2 + 50); g.lineTo(cx - 26, H / 2); g.closePath(); g.fill();
  }
  blotch(g, W * 0.35, H * 0.5, 90, 70, "10,4,4", 0.6);
  blotch(g, W * 0.75, H * 0.3, 60, 40, "10,4,4", 0.4);
  speckle(g, W, H, r, 7000, 0.18);
  return toTexture(c, false);
}

export function glowTexture(inner = "255,200,120"): THREE.CanvasTexture {
  const [c, g] = makeCanvas(128, 128);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, `rgba(${inner},1)`); gr.addColorStop(0.25, `rgba(${inner},0.5)`); gr.addColorStop(1, `rgba(${inner},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return toTexture(c, false);
}

export function dotTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(32, 32);
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.5, "rgba(255,255,255,0.35)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
  return toTexture(c, false);
}

/** Dégradé vertical (alpha 0 -> 0,9 -> 0, pic à 0,35) pour les rayons de lune : bande lumineuse aux bords doux. */
export function beamTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(4, 64);
  const gr = g.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.35, "rgba(255,255,255,0.9)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 4, 64);
  return toTexture(c, false);
}

/** Matcap procédural (éclairage simulé, indépendant des lumières de la scène) pour l'arme. */
export function matcapTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(128, 128);
  g.fillStyle = "#000"; g.fillRect(0, 0, 128, 128);
  const gr = g.createRadialGradient(46, 40, 4, 64, 64, 64);
  gr.addColorStop(0, "#ffffff"); gr.addColorStop(0.18, "#c9ccd2"); gr.addColorStop(0.55, "#6b6f78"); gr.addColorStop(0.9, "#20232a"); gr.addColorStop(1, "#0c0d10");
  g.fillStyle = gr; g.beginPath(); g.arc(64, 64, 64, 0, 6.3); g.fill();
  return toTexture(c, false);
}

/** Papier peint arraché, qui pend. Alpha. */
export function peelTexture(seed: number): THREE.CanvasTexture {
  const r = mulberry(seed), W = 128, H = 256, [c, g] = makeCanvas(W, H);
  g.beginPath(); g.moveTo(6, 0); g.lineTo(W - 6, 0);
  let x = W - 6; for (let y = 10; y < H - 30; y += 24) { x = Math.max(24, Math.min(W - 6, x + (r() - 0.55) * 22)); g.lineTo(x, y); }
  g.lineTo(W * 0.5, H - 4);
  x = 6; for (let y = H - 30; y > 0; y -= 24) { x = Math.max(6, Math.min(W - 24, x + (r() - 0.45) * 22)); g.lineTo(x, y); }
  g.closePath();
  const gr = g.createLinearGradient(0, 0, 0, H);
  gr.addColorStop(0, "#4a5a54"); gr.addColorStop(1, "#2a3430");
  g.fillStyle = gr; g.fill();
  g.strokeStyle = "rgba(0,0,0,0.6)"; g.lineWidth = 3; g.stroke();
  for (let i = 0; i < 4; i++) { g.fillStyle = "rgba(255,255,255,0.06)"; g.fillRect(8 + i * 28, 0, 12, H); }
  speckle(g, W, H, r, 800, 0.15);
  return toTexture(c, false);
}

export function webTexture(): THREE.CanvasTexture {
  const r = mulberry(71), S = 256, [c, g] = makeCanvas(S, S);
  g.strokeStyle = "rgba(230,230,225,0.5)"; g.lineWidth = 1;
  const rays = 7;
  for (let i = 0; i <= rays; i++) { const a = (i / rays) * Math.PI / 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * S, Math.sin(a) * S); g.stroke(); }
  for (let k = 1; k < 9; k++) {
    const rad = k * 30 + r() * 4; g.beginPath();
    for (let i = 0; i <= rays; i++) { const a = (i / rays) * Math.PI / 2, rr = rad * (0.85 + r() * 0.1); const px = Math.cos(a) * rr, py = Math.sin(a) * rr; i ? g.lineTo(px, py) : g.moveTo(px, py); }
    g.stroke();
  }
  return toTexture(c, false);
}

export function bloodTexture(seed: number): THREE.CanvasTexture {
  const r = mulberry(seed), S = 256, [c, g] = makeCanvas(S, S);
  blotch(g, S / 2, S / 2, 90, 80, "70,6,6", 0.9);
  for (let i = 0; i < 26; i++) { const a = r() * 6.3, d = 50 + r() * 70; blotch(g, S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, 4 + r() * 12, 4 + r() * 12, "60,5,5", 0.85); }
  return toTexture(c, false);
}

/** Portrait ancien, visage rayé. */
export function portraitTexture(seed: number): THREE.CanvasTexture {
  const r = mulberry(seed), W = 256, H = 320, [c, g] = makeCanvas(W, H);
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#4a3d2b"); bg.addColorStop(1, "#201810");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.fillStyle = "#15100a"; g.beginPath(); g.ellipse(W / 2, H + 30, 110, 130, 0, Math.PI, 0); g.fill();
  g.fillStyle = "#6e5e44"; g.beginPath(); g.ellipse(W / 2, 135, 42, 54, 0, 0, 6.3); g.fill();
  g.fillStyle = "#0e0a06"; g.beginPath(); g.ellipse(W / 2 - 16, 128, 7, 10, 0, 0, 6.3); g.ellipse(W / 2 + 16, 128, 7, 10, 0, 0, 6.3); g.fill();
  g.strokeStyle = "rgba(110,20,14,0.8)"; g.lineWidth = 2;
  for (let i = 0; i < 7; i++) { g.beginPath(); const x = W / 2 - 40 + r() * 80; g.moveTo(x, 85 + r() * 20); g.lineTo(x + (r() - 0.5) * 40, 180 + r() * 20); g.stroke(); }
  blotch(g, W / 2, H / 2, 160, 200, "0,0,0", 0.45);
  speckle(g, W, H, r, 3000, 0.2);
  return toTexture(c, false);
}

export function silhouetteTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(128, 320);
  g.shadowColor = "#000"; g.shadowBlur = 14; g.fillStyle = "#000";
  g.beginPath(); g.ellipse(64, 46, 20, 26, 0, 0, 6.3); g.fill();
  g.fillRect(56, 66, 16, 20);
  g.beginPath(); g.moveTo(24, 96); g.quadraticCurveTo(64, 78, 104, 96); g.lineTo(98, 200); g.lineTo(30, 200); g.closePath(); g.fill();
  g.fillRect(30, 96, 12, 130); g.fillRect(86, 96, 12, 130);
  g.fillRect(40, 200, 20, 110); g.fillRect(68, 200, 20, 110);
  return toTexture(c, false);
}

export function doorwayTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(128, 256);
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, "#0c1118"); gr.addColorStop(0.55, "#1d2a3a"); gr.addColorStop(1, "#0a0e14");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 256);
  blotch(g, 64, 140, 60, 110, "90,120,160", 0.35);
  return toTexture(c, false);
}
