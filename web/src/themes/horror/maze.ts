import * as THREE from "three";
import { bloodTexture, blotch, glowTexture, mulberry, portraitTexture, speckle, webTexture, wrapXY } from "./textures";
import { lam } from "./lam";
import { handprintTexture, puddleTexture } from "./art";
import type { DoorState, MazeStyle, PaintDoorArgs } from "../types";
import { createHorrorMazeFx } from "./mazeFx";

/**
 * Mode LABYRINTHE : couloirs du manoir. Murs de papier peint moisi, sol de carrelage taché, plafond rongé d'humidité,
 * portes de bois pourri (lumière rouge dessous), brouillard dense et torche portée par le joueur.
 * Hypothèse sur decorateRoom : `room` est centré en (0,0,0) au niveau du sol, x ∈ ±w/2, z ∈ ±d/2, y ∈ [0,h].
 * Aucune lumière dynamique n'est ajoutée par le décor (lueurs = sprites) : 0 en low comme en high.
 */

function paintWall(g: CanvasRenderingContext2D, S: number): void {
  const r = mulberry(501), period = S / 4;
  g.fillStyle = "#2f3a35"; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 4; i++) {
    g.fillStyle = "rgba(255,255,255,0.05)"; g.fillRect(i * period, 0, period / 2, S);
    g.fillStyle = "rgba(0,0,0,0.3)"; g.fillRect(i * period, 0, 2, S);
  }
  for (let i = 0; i < 4; i++) for (let y = period * 0.3; y < S; y += period * 0.9) {
    const cx = i * period + period * 0.25, s = period * 0.2;
    g.fillStyle = "rgba(0,0,0,0.2)"; g.beginPath(); g.moveTo(cx, y - s); g.lineTo(cx + s * 0.7, y); g.lineTo(cx, y + s); g.lineTo(cx - s * 0.7, y); g.closePath(); g.fill();
    g.fillStyle = "rgba(255,255,255,0.06)"; g.beginPath(); g.arc(cx, y, s * 0.18, 0, 6.3); g.fill();
  }
  wrapXY(g, S, S, () => {
    for (let i = 0; i < 6; i++) blotch(g, r() * S, r() * S, 30 + r() * 55, 40 + r() * 90, "86,62,26", 0.3 + r() * 0.2);
    for (let i = 0; i < 6; i++) blotch(g, r() * S, S - r() * S * 0.3, 24 + r() * 40, 20 + r() * 30, "10,22,14", 0.55); // moisissure
    // lambeaux arrachés : briques suintantes
    for (let k = 0; k < 2; k++) {
      const cx = r() * S, cy = r() * S, rad = 38 + r() * 40, pts: [number, number][] = [];
      for (let a = 0; a < 11; a++) { const an = (a / 11) * 6.3, rr = rad * (0.6 + r() * 0.55); pts.push([cx + Math.cos(an) * rr * 0.8, cy + Math.sin(an) * rr * 1.15]); }
      g.save(); g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.clip();
      g.fillStyle = "#4a2c24"; g.fillRect(cx - rad * 1.6, cy - rad * 1.6, rad * 3.2, rad * 3.2);
      for (let by = cy - rad * 1.6; by < cy + rad * 1.6; by += 16) for (let bx = cy * 0 + cx - rad * 1.6 + ((Math.round(by / 16) % 2) * 20); bx < cx + rad * 1.6; bx += 40) {
        g.fillStyle = `rgba(${90 + r() * 40},${46 + r() * 20},${34 + r() * 14},1)`; g.fillRect(bx + 1, by + 1, 38, 14);
      }
      blotch(g, cx, cy + rad * 0.5, rad * 0.8, rad * 0.7, "8,18,24", 0.55);
      g.restore();
      g.lineWidth = 3; g.strokeStyle = "rgba(0,0,0,0.6)"; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.stroke();
    }
  });
  for (let i = 0; i < 16; i++) { // coulures d'humidité
    const x = r() * S, len = 50 + r() * 260, gr = g.createLinearGradient(0, 0, 0, len);
    gr.addColorStop(0, "rgba(30,24,14,0.5)"); gr.addColorStop(1, "rgba(30,24,14,0)"); g.fillStyle = gr; g.fillRect(x, r() * S * 0.3, 2 + r() * 4, len);
  }
  speckle(g, S, S, r, 5000, 0.1); speckle(g, S, S, r, 1500, 0.05, true);
}

function paintFloor(g: CanvasRenderingContext2D, S: number): void {
  const r = mulberry(502), n = 4, ts = S / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const dark = (i + j) % 2 === 0, v = 0.85 + r() * 0.3;
    g.fillStyle = dark ? `rgb(${24 * v},${26 * v},${27 * v})` : `rgb(${68 * v},${62 * v},${52 * v})`; g.fillRect(i * ts, j * ts, ts, ts);
  }
  g.strokeStyle = "rgba(0,0,0,0.75)"; g.lineWidth = 3;
  for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * ts, 0); g.lineTo(i * ts, S); g.stroke(); g.beginPath(); g.moveTo(0, i * ts); g.lineTo(S, i * ts); g.stroke(); }
  g.strokeStyle = "rgba(0,0,0,0.5)"; g.lineWidth = 1.5; // fissures
  for (let i = 0; i < 9; i++) { let x = r() * S, y = r() * S; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 40; y += (r() - 0.5) * 40; g.lineTo(x, y); } g.stroke(); }
  wrapXY(g, S, S, () => {
    for (let i = 0; i < 7; i++) blotch(g, r() * S, r() * S, 30 + r() * 60, 24 + r() * 50, "12,10,8", 0.5);
    // sang séché : flaques et traînée
    blotch(g, S * 0.3, S * 0.6, 70, 50, "70,6,6", 0.7);
    blotch(g, S * 0.62, S * 0.2, 40, 28, "62,5,5", 0.6);
    for (let k = 0; k < 16; k++) blotch(g, S * (0.3 + k * 0.025) + (r() - 0.5) * 14, S * (0.6 - k * 0.022) + (r() - 0.5) * 10, 7 + r() * 6, 5 + r() * 5, "66,5,5", 0.75);
    for (let i = 0; i < 12; i++) blotch(g, r() * S, r() * S, 3 + r() * 6, 3 + r() * 6, "70,6,6", 0.8);
  });
  speckle(g, S, S, r, 9000, 0.14);
}

function paintCeiling(g: CanvasRenderingContext2D, S: number): void {
  const r = mulberry(503);
  g.fillStyle = "#3b3a36"; g.fillRect(0, 0, S, S);
  wrapXY(g, S, S, () => {
    for (let i = 0; i < 8; i++) blotch(g, r() * S, r() * S, 30 + r() * 80, 30 + r() * 80, "16,12,8", 0.45);
    for (let i = 0; i < 4; i++) { const x = r() * S, y = r() * S, rad = 28 + r() * 50; g.strokeStyle = "rgba(100,76,38,0.22)"; g.lineWidth = 3; g.beginPath(); g.arc(x, y, rad, 0, 6.3); g.stroke(); blotch(g, x, y, rad, rad, "92,70,34", 0.16); }
    for (let i = 0; i < 6; i++) blotch(g, r() * S, r() * S, 18 + r() * 30, 18 + r() * 30, "8,18,12", 0.6);
  });
  g.strokeStyle = "rgba(0,0,0,0.5)"; g.lineWidth = 1.5;
  for (let i = 0; i < 5; i++) { let x = r() * S, y = r() * S; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 7; k++) { x += (r() - 0.5) * 50; y += r() * 40 - 10; g.lineTo(x, y); } g.stroke(); }
  speckle(g, S, S, r, 4000, 0.12);
}

const STATE_TONE: Record<DoorState, { wood: [string, string]; dim: number }> = {
  closed: { wood: ["#3d2a1b", "#2b1c11"], dim: 0 },
  selected: { wood: ["#4a321f", "#33200f"], dim: 0 },
  "open-good": { wood: ["#34291d", "#241a11"], dim: 0 },
  "open-bad": { wood: ["#2b1a14", "#1b0f0b"], dim: 0 },
  dim: { wood: ["#3d2a1b", "#2b1c11"], dim: 0.58 },
};

function paintDoor(a: PaintDoorArgs): void {
  const { g, width: w, height: h, state } = a, r = mulberry(w * 7 + h);
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; g.shadowBlur = 0; g.clearRect(0, 0, w, h);
  const open = state === "open-good" || state === "open-bad";
  if (open) {
    // ouverture : vide + lueur, battant tiré en perspective sur le bord gauche
    const glow = state === "open-good" ? "90,255,170" : "220,24,14";
    g.fillStyle = "#020304"; g.fillRect(0, 0, w, h);
    const rg = g.createRadialGradient(w * 0.5, h * 0.62, 0, w * 0.5, h * 0.62, h * 0.7);
    rg.addColorStop(0, `rgba(${glow},${state === "open-good" ? 0.55 : 0.5})`); rg.addColorStop(0.5, `rgba(${glow},0.14)`); rg.addColorStop(1, `rgba(${glow},0)`);
    g.fillStyle = rg; g.fillRect(0, 0, w, h);
    if (state === "open-good") { for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(200,255,225,${r() * 0.35})`; g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 2.5, 0, 6.3); g.fill(); } }
    else { // mains plaquées sur l'embrasure
      for (let i = 0; i < 5; i++) { g.fillStyle = `rgba(150,16,10,${0.4 + r() * 0.3})`; g.beginPath(); g.ellipse(w * (0.25 + r() * 0.5), h * (0.3 + r() * 0.5), w * 0.05, w * 0.07, 0, 0, 6.3); g.fill(); }
    }
    const leaf = g.createLinearGradient(0, 0, w * 0.18, 0); leaf.addColorStop(0, "#3a281a"); leaf.addColorStop(1, "#1a110a");
    g.fillStyle = leaf; g.beginPath(); g.moveTo(0, 0); g.lineTo(w * 0.16, h * 0.04); g.lineTo(w * 0.16, h * 0.96); g.lineTo(0, h); g.closePath(); g.fill();
    g.strokeStyle = state === "open-good" ? "#7dffbe" : "#ff4a3a"; g.lineWidth = Math.max(3, w * 0.02); g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
    g.restore(); return;
  }
  const tone = STATE_TONE[state], bands = 5, bw = w / bands;
  for (let i = 0; i < bands; i++) {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, tone.wood[0]); gr.addColorStop(1, tone.wood[1]);
    g.fillStyle = gr; g.fillRect(i * bw, 0, bw, h);
    g.fillStyle = `rgba(${r() < 0.5 ? "0,0,0" : "255,220,170"},${0.04 + r() * 0.07})`; g.fillRect(i * bw, 0, bw, h);
    g.fillStyle = "rgba(0,0,0,0.65)"; g.fillRect(i * bw, 0, Math.max(3, w * 0.012), h);
    for (let k = 0; k < 14; k++) { g.strokeStyle = `rgba(${r() < 0.6 ? "0,0,0" : "210,170,120"},${0.06 + r() * 0.12})`; g.lineWidth = 1 + r(); const x = i * bw + r() * bw; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + (r() - 0.5) * 10, h * 0.3, x + (r() - 0.5) * 10, h * 0.6, x + (r() - 0.5) * 6, h); g.stroke(); }
  }
  for (let i = 0; i < 4; i++) blotch(g, r() * w, r() * h, w * (0.1 + r() * 0.15), h * (0.06 + r() * 0.1), "6,16,10", 0.5); // pourriture
  // panneaux moulurés
  g.strokeStyle = "rgba(0,0,0,0.55)"; g.lineWidth = Math.max(3, w * 0.014);
  g.strokeRect(w * 0.14, h * 0.07, w * 0.72, h * 0.34); g.strokeRect(w * 0.14, h * 0.5, w * 0.72, h * 0.42);
  // gonds
  for (const y of [0.16, 0.84]) { g.fillStyle = "#18181a"; g.fillRect(0, h * y - h * 0.018, w * 0.3, h * 0.036); g.fillStyle = "#6b4a32"; for (const x of [0.06, 0.15, 0.24]) { g.beginPath(); g.arc(w * x, h * y, h * 0.007, 0, 6.3); g.fill(); } }
  // griffures
  g.lineCap = "round";
  for (let k = 0; k < 4; k++) {
    g.strokeStyle = "rgba(0,0,0,0.65)"; g.lineWidth = Math.max(2, w * 0.012);
    const x0 = w * (0.38 + k * 0.045), y0 = h * (0.48 + (k % 2) * 0.012); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + w * 0.09, y0 + h * 0.26); g.stroke();
    g.strokeStyle = "rgba(220,190,140,0.35)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x0 + 2, y0); g.lineTo(x0 + w * 0.09 + 2, y0 + h * 0.26); g.stroke();
  }
  // planches clouées en travers
  if (state !== "dim" || r() < 0.5) {
    g.save(); g.translate(w / 2, h * 0.64); g.rotate(-0.12); g.fillStyle = "#4a3828"; g.fillRect(-w * 0.62, -h * 0.03, w * 1.24, h * 0.06);
    g.fillStyle = "rgba(0,0,0,0.5)"; g.fillRect(-w * 0.62, h * 0.025, w * 1.24, 3);
    for (const x of [-0.36, 0.34]) { g.fillStyle = "#7a5a40"; g.beginPath(); g.arc(w * x, 0, h * 0.008, 0, 6.3); g.fill(); g.fillStyle = "rgba(120,50,20,0.6)"; g.fillRect(w * x - 1, 0, 3, h * 0.03); }
    g.restore();
  }
  // serrure + poignée
  const hx = w * 0.82, hy = h * 0.5;
  g.fillStyle = "#1c1c1e"; g.fillRect(hx - w * 0.05, hy - h * 0.06, w * 0.1, h * 0.13);
  const knob = g.createRadialGradient(hx - 3, hy - 3, 1, hx, hy, w * 0.045); knob.addColorStop(0, "#d8b878"); knob.addColorStop(1, "#5a3e1c");
  g.fillStyle = state === "selected" ? "#f0b060" : knob; g.beginPath(); g.arc(hx, hy - h * 0.012, w * 0.04, 0, 6.3); g.fill();
  g.fillStyle = "#050505"; g.beginPath(); g.arc(hx, hy + h * 0.04, w * 0.012, 0, 6.3); g.fill(); g.fillRect(hx - w * 0.005, hy + h * 0.04, w * 0.01, h * 0.03);
  g.fillStyle = "#2a2a2c"; g.fillRect(hx - w * 0.04, hy + h * 0.1, w * 0.08, h * 0.03); // verrou
  // éclats de sang séché
  for (let i = 0; i < 7; i++) { g.fillStyle = `rgba(100,10,8,${0.3 + r() * 0.4})`; g.fillRect(w * (0.05 + r() * 0.9), h * (0.05 + r() * 0.3), 3 + r() * 4, 20 + r() * 80); }
  // lumière rouge sous la porte
  const lit = state === "selected" ? 1 : state === "dim" ? 0.2 : 0.55, ug = g.createLinearGradient(0, h * 0.9, 0, h);
  ug.addColorStop(0, "rgba(255,40,20,0)"); ug.addColorStop(1, `rgba(255,${state === "selected" ? 120 : 50},30,${0.85 * lit})`); g.fillStyle = ug; g.fillRect(0, h * 0.9, w, h * 0.1);
  g.fillStyle = `rgba(255,70,40,${0.9 * lit})`; g.fillRect(w * 0.04, h - Math.max(3, h * 0.008), w * 0.92, Math.max(3, h * 0.008));
  if (state === "selected") { // liseré chaud de la torche
    g.strokeStyle = "#ffa83a"; g.lineWidth = Math.max(4, w * 0.02); g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
    const rg = g.createRadialGradient(hx, hy, 0, hx, hy, w * 0.35); rg.addColorStop(0, "rgba(255,170,70,0.35)"); rg.addColorStop(1, "rgba(255,170,70,0)"); g.fillStyle = rg; g.fillRect(0, 0, w, h);
  }
  if (tone.dim > 0) { g.fillStyle = `rgba(0,0,0,${tone.dim})`; g.fillRect(0, 0, w, h); }
  speckle(g, w, h, r, 2200, 0.12);
  g.restore();
}

// ---------- décor de salle (ressources partagées entre salles) ----------
interface Kit {
  frameGeo: THREE.BufferGeometry; picGeo: THREE.BufferGeometry; frameMat: THREE.Material; picMats: THREE.Material[];
  webGeo: THREE.BufferGeometry; webMat: THREE.Material;
  decalGeo: THREE.BufferGeometry; puddleMat: THREE.Material; bloodMat: THREE.Material; handMat: THREE.Material;
  boxGeo: THREE.BufferGeometry; woodMat: THREE.Material; clothMat: THREE.Material;
  candleGeo: THREE.BufferGeometry; waxMat: THREE.Material; flameGeo: THREE.BufferGeometry; flameMat: THREE.Material; glowMat: THREE.SpriteMaterial;
}
let kit: Kit | null = null;
const calm = (): boolean => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
function getKit(): Kit {
  if (kit) return kit;
  const decal = <T extends THREE.Material>(m: T): T => { m.transparent = true; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -2; return m; };
  const glowMat = new THREE.SpriteMaterial({ map: glowTexture("255,170,80"), color: 0xffa14a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 });
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffd58a, fog: false });
  const c: Kit = {
    frameGeo: new THREE.BoxGeometry(1.0, 1.3, 0.08), picGeo: new THREE.PlaneGeometry(0.82, 1.08),
    frameMat: lam({ color: 0x2a1b10, roughness: 0.6, metalness: 0.2 }),
    picMats: [3, 8, 14].map((s) => lam({ map: portraitTexture(s), roughness: 0.8 })),
    webGeo: new THREE.PlaneGeometry(1.6, 1.6), webMat: new THREE.MeshBasicMaterial({ map: webTexture(), transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }),
    decalGeo: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    puddleMat: decal(new THREE.MeshStandardMaterial({ map: puddleTexture(), roughness: 0.04, metalness: 0.35, color: 0x6a7480 })),
    bloodMat: decal(lam({ map: bloodTexture(8), roughness: 0.4, emissive: 0x200404, emissiveIntensity: 0.4 })),
    handMat: decal(lam({ map: handprintTexture(21), roughness: 0.5, emissive: 0x2a0504, emissiveIntensity: 0.5 })),
    boxGeo: new THREE.BoxGeometry(1, 1, 1), woodMat: lam({ color: 0x33241a, roughness: 0.9 }), clothMat: lam({ color: 0x3a1c1c, roughness: 1 }),
    candleGeo: new THREE.CylinderGeometry(0.03, 0.035, 1, 8), waxMat: lam({ color: 0xcfc6ac, roughness: 0.7, emissive: 0x3a2a14, emissiveIntensity: 0.6 }),
    flameGeo: new THREE.SphereGeometry(0.03, 8, 6), flameMat, glowMat,
  };
  // Ressources du kit : partagées d'une salle à l'autre, le moteur ne doit pas les libérer à chaque question (cf. mazeRound.disposeMaterial).
  for (const v of Object.values(c)) {
    const list = Array.isArray(v) ? v : [v];
    for (const r of list as Array<THREE.Material | THREE.BufferGeometry>) {
      r.userData.shared = true;
      if ((r as THREE.Material).isMaterial) for (const t of Object.values(r)) if (t instanceof THREE.Texture) t.userData.shared = true;
    }
  }
  // vacillement des lueurs sans boucle de mise à jour : animé au rendu (figé si mouvement réduit)
  c.glowMat.onBeforeRender = () => { c.glowMat.opacity = calm() ? 0.55 : 0.45 + 0.12 * Math.sin(performance.now() * 0.009) * Math.sin(performance.now() * 0.0031); };
  return (kit = c);
}

function decorateRoom(room: THREE.Group, rng: () => number, size: { w: number; d: number; h: number }): void {
  const k = getKit(), { w, d, h } = size, hw = w / 2, hd = d / 2;
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): THREE.Mesh => {
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); room.add(o); return o;
  };
  // cadres de portraits (visages rayés), de travers
  const frames = 1 + Math.floor(rng() * 2);
  for (let i = 0; i < frames; i++) {
    const sgn = rng() < 0.5 ? -1 : 1, z = (rng() - 0.5) * d * 0.5, g = new THREE.Group();
    g.add(new THREE.Mesh(k.frameGeo, k.frameMat)); const p = new THREE.Mesh(k.picGeo, k.picMats[Math.floor(rng() * 3)]!); p.position.z = 0.05; g.add(p);
    g.position.set(sgn * (hw - 0.05), Math.min(h - 1, 1.9 + rng() * 0.5), z); g.rotation.y = -sgn * Math.PI / 2; g.rotation.z = (rng() - 0.5) * 0.35; room.add(g);
  }
  // toiles d'araignée dans les coins hauts
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    if (rng() < 0.45) continue;
    const m = mesh(k.webGeo, k.webMat, sx * (hw - 0.8), h - 0.8, sz * (hd - 0.01)); m.scale.set(-sx, 1, 1);
    const m2 = mesh(k.webGeo, k.webMat, sx * (hw - 0.01), h - 0.8, sz * (hd - 0.8)); m2.rotation.y = Math.PI / 2; m2.scale.set(sz, 1, 1);
  }
  // flaques humides, sang, empreinte de main
  for (let i = 0; i < 1 + Math.floor(rng() * 2); i++) { const p = mesh(k.decalGeo, k.puddleMat, (rng() - 0.5) * w * 0.7, 0.012 + i * 0.001, (rng() - 0.5) * d * 0.6); const s = 1.2 + rng() * 1.6; p.scale.set(s, 1, s); p.rotation.y = rng() * 6; }
  if (rng() < 0.6) { const b = mesh(k.decalGeo, k.bloodMat, (rng() - 0.5) * w * 0.6, 0.02, (rng() - 0.5) * d * 0.5); const s = 1.3 + rng() * 1.2; b.scale.set(s, 1, s); b.rotation.y = rng() * 6; }
  if (rng() < 0.7) { const hnd = mesh(new THREE.PlaneGeometry(0.32, 0.48), k.handMat, (rng() < 0.5 ? -1 : 1) * (hw - 0.04), 1.3 + rng() * 0.8, (rng() - 0.5) * d * 0.6); hnd.rotation.y = hnd.position.x > 0 ? -Math.PI / 2 : Math.PI / 2; hnd.rotation.z = (rng() - 0.5) * 0.5; }
  // meuble dans un coin : armoire, ou table + chaise renversée ; bougies dessus
  const cx = (rng() < 0.5 ? -1 : 1) * (hw - 0.65), cz = (rng() < 0.5 ? -1 : 1) * (hd - 0.65);
  const top = rng() < 0.5 ? (() => {
    mesh(k.boxGeo, k.woodMat, cx, 1.2, cz, 0.9, 2.4, 0.7); mesh(k.boxGeo, k.clothMat, cx, 2.45, cz, 1.0, 0.08, 0.8); return 2.5;
  })() : (() => {
    mesh(k.boxGeo, k.woodMat, cx, 0.7, cz, 1.2, 0.07, 0.8);
    for (const [lx, lz] of [[-0.5, -0.3], [0.5, -0.3], [-0.5, 0.3], [0.5, 0.3]] as const) mesh(k.boxGeo, k.woodMat, cx + lx, 0.35, cz + lz, 0.06, 0.7, 0.06);
    const ch = mesh(k.boxGeo, k.woodMat, cx + (cx > 0 ? -1.2 : 1.2), 0.2, cz, 0.45, 0.06, 0.45); ch.rotation.z = Math.PI / 2 - 0.1; mesh(k.boxGeo, k.woodMat, ch.position.x, 0.35, cz, 0.05, 0.6, 0.45).rotation.z = 0.2;
    return 0.74;
  })();
  if (rng() < 0.75) {
    for (let i = 0; i < 2 + Math.floor(rng() * 2); i++) {
      const hgt = 0.12 + rng() * 0.2, x = cx + (rng() - 0.5) * 0.5, z = cz + (rng() - 0.5) * 0.4;
      mesh(k.candleGeo, k.waxMat, x, top + hgt / 2, z, 1, hgt, 1); mesh(k.flameGeo, k.flameMat, x, top + hgt + 0.04, z, 0.8, 1.6, 0.8);
    }
    const g = new THREE.Sprite(k.glowMat); g.position.set(cx, top + 0.3, cz); g.scale.setScalar(1.7); room.add(g);
  }
}

export const HORROR_MAZE: MazeStyle = {
  background: 0x080a0e,
  fog: { color: 0x0a0d12, near: 1, far: 16 },
  ambient: { sky: 0x6678a4, ground: 0x3c2c22, intensity: 1.7 },
  playerLight: { color: 0xffe6c0, intensity: 70, distance: 18 },
  paintWall, paintFloor, paintCeiling, paintDoor,
  wallImage: "textures/horror-wall.webp",
  doorFrameColor: 0x24160c,
  decorateRoom,
  createFx: createHorrorMazeFx,
};

