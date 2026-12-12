import * as THREE from "three";
import type { DoorState, MazeStyle, PaintDoorArgs } from "../types";
import { INK, Kit } from "./kit";
import { createReactions } from "./reactions";

const INK_CSS = "#2b2d5b";
// Palette pastel (CSS) des pièces de construction
const PIECES = ["#ffc9a8", "#cdb8ff", "#a8d8ff", "#9be3c4", "#fff0a0", "#ffc2e2"];

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.roundRect(x, y, w, h, r);
}

/** Mur : briques de construction pastel (4×4 par tuile de 512 px), plots ronds, gros contour bleu nuit. Se répète sans couture. */
function paintWall(g: CanvasRenderingContext2D, size: number): void {
  const n = 4, c = size / n, gap = size * 0.012;
  g.fillStyle = INK_CSS; g.fillRect(0, 0, size, size);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const col = PIECES[(i * 2 + j * 3 + (j % 2)) % PIECES.length]!;
    const x = i * c + gap, y = j * c + gap, w = c - 2 * gap, h = c - 2 * gap;
    roundRect(g, x, y, w, h, c * 0.16); g.fillStyle = col; g.fill();
    // Reflet haut-gauche + ombre basse
    g.save(); roundRect(g, x, y, w, h, c * 0.16); g.clip();
    g.fillStyle = "rgba(255,255,255,.38)"; g.fillRect(x, y, w, h * 0.22);
    g.fillStyle = "rgba(43,45,91,.14)"; g.fillRect(x, y + h * 0.82, w, h * 0.18);
    g.restore();
    // Plot rond
    const r = c * 0.17;
    g.fillStyle = "rgba(43,45,91,.22)"; g.beginPath(); g.arc(x + w / 2, y + h / 2 + r * 0.25, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = col; g.beginPath(); g.arc(x + w / 2, y + h / 2, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(255,255,255,.45)"; g.beginPath(); g.arc(x + w / 2 - r * 0.3, y + h / 2 - r * 0.3, r * 0.35, 0, Math.PI * 2); g.fill();
    g.lineWidth = size * 0.01; g.strokeStyle = INK_CSS; g.beginPath(); g.arc(x + w / 2, y + h / 2, r, 0, Math.PI * 2); g.stroke();
  }
}

/** Sol : damier menthe / crème, avec petites touffes d'herbe et nuages dans les cases. */
function paintFloor(g: CanvasRenderingContext2D, size: number): void {
  const n = 4, c = size / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = (i + j) % 2 === 0;
    g.fillStyle = a ? "#a9e8c8" : "#fff4e0"; g.fillRect(i * c, j * c, c, c);
    const cx = i * c + c / 2, cy = j * c + c / 2;
    if (a) { // touffe d'herbe
      g.strokeStyle = "#6fcf9e"; g.lineWidth = c * 0.035; g.lineCap = "round";
      for (const d of [-0.12, 0, 0.12]) { g.beginPath(); g.moveTo(cx + d * c, cy + c * 0.1); g.lineTo(cx + d * c * 1.6, cy - c * 0.1); g.stroke(); }
    } else { // petit nuage
      g.fillStyle = "#ffffff";
      for (const [dx, dy, r] of [[-0.1, 0.02, 0.09], [0.02, -0.04, 0.12], [0.13, 0.03, 0.08]] as const) { g.beginPath(); g.arc(cx + dx * c, cy + dy * c, r * c, 0, Math.PI * 2); g.fill(); }
    }
  }
  g.strokeStyle = "rgba(43,45,91,.55)"; g.lineWidth = size * 0.008;
  for (let k = 0; k <= n; k++) {
    g.beginPath(); g.moveTo(k * c, 0); g.lineTo(k * c, size); g.stroke();
    g.beginPath(); g.moveTo(0, k * c); g.lineTo(size, k * c); g.stroke();
  }
}

/** Plafond : ciel bleu clair, nuages ronds et guirlande de fanions (motif répétable). */
function paintCeiling(g: CanvasRenderingContext2D, size: number): void {
  g.fillStyle = "#bfe3ff"; g.fillRect(0, 0, size, size);
  const cloud = (x: number, y: number, s: number) => {
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      g.fillStyle = "#ffffff";
      for (const [dx, dy, r] of [[-0.5, 0.1, 0.45], [0, -0.1, 0.65], [0.55, 0.1, 0.4]] as const) { g.beginPath(); g.arc(x + ox + dx * s, y + oy + dy * s, r * s, 0, Math.PI * 2); g.fill(); }
    }
  };
  cloud(size * 0.25, size * 0.3, size * 0.1); cloud(size * 0.75, size * 0.7, size * 0.12);
  // Guirlande (sinusoïde périodique)
  const flags = 8, step = size / flags, base = (x: number) => size * 0.5 + Math.sin((x / size) * Math.PI * 2) * size * 0.05;
  g.strokeStyle = INK_CSS; g.lineWidth = size * 0.008; g.beginPath();
  for (let x = 0; x <= size; x += 8) { if (x === 0) g.moveTo(x, base(x)); else g.lineTo(x, base(x)); }
  g.stroke();
  for (let k = 0; k < flags; k++) {
    const x0 = k * step + step * 0.1, x1 = (k + 1) * step - step * 0.1, xm = (x0 + x1) / 2;
    g.fillStyle = PIECES[k % PIECES.length]!; g.beginPath(); g.moveTo(x0, base(x0)); g.lineTo(x1, base(x1)); g.lineTo(xm, base(xm) + step * 0.8); g.closePath(); g.fill();
    g.lineWidth = size * 0.007; g.lineJoin = "round"; g.stroke();
  }
}

function sparkle(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string) {
  g.beginPath();
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4 - Math.PI / 2, rr = i % 2 ? r * 0.32 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath(); g.fillStyle = fill; g.fill(); g.lineWidth = r * 0.22; g.lineJoin = "round"; g.strokeStyle = INK_CSS; g.stroke();
}

function puff(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string) {
  g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  g.lineWidth = r * 0.22; g.strokeStyle = INK_CSS; g.stroke();
}

const DOOR_BODY: Record<DoorState, string> = { closed: "#ffd9b0", selected: "#ffe9b8", "open-good": "#b4f2cf", "open-bad": "#ffb3b3", dim: "#dcd8ec" };
const DOOR_PLANK: Record<DoorState, string> = { closed: "#f3b987", selected: "#f6cf8c", "open-good": "#8fdcb2", "open-bad": "#ff9a9a", dim: "#c3bedc" };

/** Battant de porte rigolote : planches pastel, hublot, poignée ronde, gros contour. Le texte est peint ailleurs (paintTarget). */
function paintDoor({ g, width: w, height: h, state }: PaintDoorArgs): void {
  g.clearRect(0, 0, w, h);
  const T = Math.max(8, w * 0.035), m = T * 0.6;
  g.save(); g.lineJoin = "round";
  if (state === "selected") { // halo jaune beurre
    g.fillStyle = "#ffe36e"; roundRect(g, 0, 0, w, h, w * 0.22); g.fill();
  }
  const x = m + (state === "selected" ? T * 1.1 : 0), y = x, bw = w - 2 * x, bh = h - 2 * y, r = bw * 0.2;
  roundRect(g, x, y, bw, bh, r); g.fillStyle = DOOR_BODY[state]; g.fill();
  // Planches verticales
  g.save(); roundRect(g, x, y, bw, bh, r); g.clip();
  const planks = 4, pw = bw / planks;
  for (let i = 0; i < planks; i++) {
    g.fillStyle = i % 2 ? DOOR_PLANK[state] : DOOR_BODY[state]; g.fillRect(x + i * pw, y, pw, bh);
    g.fillStyle = "rgba(255,255,255,.28)"; g.fillRect(x + i * pw + pw * 0.12, y, pw * 0.1, bh);
  }
  g.strokeStyle = INK_CSS; g.lineWidth = T * 0.4;
  for (let i = 1; i < planks; i++) { g.beginPath(); g.moveTo(x + i * pw, y); g.lineTo(x + i * pw, y + bh); g.stroke(); }
  if (state === "dim") { g.fillStyle = "rgba(220,216,236,.45)"; g.fillRect(x, y, bw, bh); }
  g.restore();
  // Hublot
  const hr = bw * 0.2, hx = w / 2, hy = y + bh * 0.3;
  g.fillStyle = INK_CSS; g.beginPath(); g.arc(hx, hy + T * 0.4, hr + T * 0.9, 0, Math.PI * 2); g.fill();
  const win = state === "open-good" ? "#fffbd0" : state === "open-bad" ? "#ffe3e3" : state === "dim" ? "#e9e6f6" : "#bfe3ff";
  g.fillStyle = win; g.beginPath(); g.arc(hx, hy, hr, 0, Math.PI * 2); g.fill();
  g.lineWidth = T * 0.8; g.strokeStyle = state === "selected" ? "#e8a400" : "#ffffff"; g.stroke();
  g.fillStyle = "rgba(255,255,255,.7)"; g.beginPath(); g.ellipse(hx - hr * 0.35, hy - hr * 0.35, hr * 0.25, hr * 0.14, -0.7, 0, Math.PI * 2); g.fill();
  // Poignée ronde
  const kx = x + bw * 0.8, ky = y + bh * 0.62, kr = bw * 0.07;
  g.fillStyle = INK_CSS; g.beginPath(); g.arc(kx, ky + T * 0.3, kr + T * 0.3, 0, Math.PI * 2); g.fill();
  g.fillStyle = state === "dim" ? "#cfcbe3" : "#ffd36b"; g.beginPath(); g.arc(kx, ky, kr, 0, Math.PI * 2); g.fill();
  g.lineWidth = T * 0.5; g.strokeStyle = INK_CSS; g.stroke();
  // Contour épais
  g.lineWidth = T; g.strokeStyle = INK_CSS; roundRect(g, x, y, bw, bh, r); g.stroke();
  // Décorations d'état
  if (state === "open-good") {
    sparkle(g, x + bw * 0.2, y + bh * 0.62, bw * 0.12, "#fff3a0"); sparkle(g, x + bw * 0.5, y + bh * 0.82, bw * 0.09, "#ffffff");
    sparkle(g, x + bw * 0.8, y + bh * 0.12, bw * 0.1, "#fff3a0");
  } else if (state === "open-bad") {
    puff(g, x + bw * 0.25, y + bh * 0.8, bw * 0.13, "#f1eefa"); puff(g, x + bw * 0.5, y + bh * 0.72, bw * 0.17, "#ffffff"); puff(g, x + bw * 0.76, y + bh * 0.82, bw * 0.12, "#e6e1f5");
  }
  g.restore();
}

/** Plante en pot, coffre, ballon, lama piñata ou caisse : formes simples contourées, sans lumière dynamique. */
type PropMaker = (kit: Kit) => THREE.Group;
const PROPS: PropMaker[] = [
  kit => { // plante
    const g = new THREE.Group();
    const pot = kit.prop(new THREE.CylinderGeometry(0.42, 0.3, 0.6, 12), 0xffb08c, 0.05); pot.position.y = 0.3;
    const leaf = kit.prop(new THREE.IcosahedronGeometry(0.55, 1), 0x7fd3a8, 0.06); leaf.position.y = 1.05;
    const leaf2 = kit.prop(new THREE.IcosahedronGeometry(0.35, 1), 0x9be3c4, 0.05); leaf2.position.set(0.3, 1.5, 0.05);
    g.add(pot, leaf, leaf2); return g;
  },
  kit => { // coffre
    const g = new THREE.Group();
    const base = kit.prop(new THREE.BoxGeometry(1.1, 0.6, 0.7), 0xfff0a0, 0.06); base.position.y = 0.3;
    const lid = kit.prop(new THREE.CylinderGeometry(0.35, 0.35, 1.1, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), 0xfff0a0, 0.06); lid.position.y = 0.6;
    const latch = kit.prop(new THREE.BoxGeometry(0.2, 0.25, 0.1), 0xff9a9a, 0.03); latch.position.set(0, 0.55, 0.37);
    g.add(base, lid, latch); return g;
  },
  kit => { // ballon (ancré au sol par un poids)
    const g = new THREE.Group();
    const b = kit.prop(new THREE.SphereGeometry(0.5, 14, 10).scale(1, 1.2, 1), 0xff9a9a, 0.06); b.position.y = 2.2;
    const string = new THREE.Mesh(kit.geo(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 4)), kit.basic(INK)); string.position.y = 1.15;
    const weight = kit.prop(new THREE.BoxGeometry(0.35, 0.3, 0.35), 0xcdb8ff, 0.04); weight.position.y = 0.15;
    g.add(b, string, weight); return g;
  },
  kit => { // lama piñata
    const g = new THREE.Group(), body = 0xffc2e2, accent = 0xcdb8ff;
    const part = (geo: THREE.BufferGeometry, c: number, x: number, y: number, z: number, t = 0.05) => { const p = kit.prop(geo, c, t); p.position.set(x, y, z); g.add(p); return p; };
    part(new THREE.BoxGeometry(0.8, 0.7, 1.2), body, 0, 1.05, 0, 0.06);
    part(new THREE.BoxGeometry(0.85, 0.12, 0.7), accent, 0, 1.45, 0.05);
    for (const [lx, lz] of [[-0.25, -0.4], [0.25, -0.4], [-0.25, 0.4], [0.25, 0.4]] as const) part(new THREE.BoxGeometry(0.22, 0.75, 0.22), body, lx, 0.37, lz, 0.04);
    part(new THREE.BoxGeometry(0.3, 0.9, 0.3), body, 0, 1.7, 0.5, 0.05);
    part(new THREE.BoxGeometry(0.45, 0.4, 0.55), body, 0, 2.3, 0.6, 0.05);
    for (const ex of [-0.12, 0.12]) part(new THREE.ConeGeometry(0.09, 0.3, 6), accent, ex, 2.6, 0.5, 0.03);
    g.scale.setScalar(1.1); return g;
  },
  kit => { // caisse de construction
    const g = new THREE.Group();
    const crate = kit.prop(new THREE.BoxGeometry(0.9, 0.9, 0.9), 0xf3cf9f, 0.06); crate.position.y = 0.45;
    const beam = kit.toon(0xe3b27e);
    for (const [bw, bh, bd, bx, by] of [[0.96, 0.14, 0.96, 0, 0.1], [0.96, 0.14, 0.96, 0, 0.8], [0.14, 0.96, 0.96, 0.4, 0.45], [0.14, 0.96, 0.96, -0.4, 0.45]] as const) {
      const m = new THREE.Mesh(kit.geo(new THREE.BoxGeometry(bw, bh, bd)), beam); m.position.set(bx, by, 0); g.add(m);
    }
    const top = kit.prop(new THREE.BoxGeometry(0.6, 0.6, 0.6), 0xa8d8ff, 0.05); top.position.set(0.1, 1.2, 0.05); top.rotation.y = 0.5;
    g.add(top); return g;
  },
];

/**
 * Pose 2 à 3 props dans les coins de la salle (centrée sur l'origine, sol à y = 0, hypothèse du moteur :
 * les portes sont au milieu des murs, les coins restent libres). Chaque appel crée son propre Kit :
 * `room.userData.dispose()` libère tout (le moteur peut l'appeler ; sinon c'est de la géométrie minuscule).
 */
function decorateRoom(room: THREE.Group, rng: () => number, size: { w: number; d: number; h: number }): void {
  const kit = new Kit();
  const grp = new THREE.Group(); room.add(grp);
  const mx = Math.max(size.w / 2 - 1.1, 0.5), mz = Math.max(size.d / 2 - 1.1, 0.5);
  const corners: [number, number][] = [[-mx, -mz], [mx, -mz], [-mx, mz], [mx, mz]];
  for (let i = corners.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [corners[i], corners[j]] = [corners[j]!, corners[i]!]; }
  const n = 2 + (rng() < 0.5 ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const [x, z] = corners[i]!;
    const p = PROPS[Math.floor(rng() * PROPS.length)]!(kit);
    p.position.set(x, 0, z); p.rotation.y = Math.atan2(-x, -z) + (rng() - 0.5) * 0.6;
    grp.add(p);
  }
  room.userData.dispose = () => { grp.removeFromParent(); kit.dispose(); };
}

export const CARTOON_MAZE: MazeStyle = {
  background: 0xffd8c0,
  fog: { color: 0xf3dcea, near: 8, far: 34 }, // lavande-pêche clair
  ambient: { sky: 0xfff4e6, ground: 0xe8d4f0, intensity: 2.3 },
  playerLight: null,
  paintWall, paintFloor, paintCeiling, paintDoor,
  wallImage: "textures/cartoon-wall.webp",
  doorFrameColor: 0x2b2d5b,
  decorateRoom,
  createFx: ctx => {
    const kit = new Kit();
    const r = createReactions({ parent: ctx.group, camera: ctx.camera, kit, low: !ctx.high, reduced: ctx.reduced });
    return { setTension() {}, onAnswer: r.onAnswer, update: dt => r.update(dt), dispose() { r.dispose(); kit.dispose(); }, debug: r.debug };
  },
};
