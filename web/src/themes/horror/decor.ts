import * as THREE from "three";
import {
  childDrawingTexture, circleTexture, eyesTexture, footprintTexture, handprintTexture, mirrorTexture, ouijaPos, ouijaTexture,
  presenceTexture, puddleTexture, shadowFigureTexture, writingTexture,
} from "./art";
import { lam } from "./lam";
import { makeCanvas, mulberry, woodTexture } from "./textures";

/** Décor narratif du manoir : messages au sang, empreintes, dessins, Ouija, miroir, poupées, berceau, télé, etc. */
export interface DecorEnv {
  root: THREE.Group;
  camera: THREE.PerspectiveCamera;
  geo: <T extends THREE.BufferGeometry>(g: T) => T;
  mat: <T extends THREE.Material>(m: T) => T;
  tex: <T extends THREE.Texture>(t: T) => T;
  wallFrame: (side: number, t: number, d: number) => THREE.Matrix4;
  placeMesh: (o: THREE.Object3D, frame: THREE.Matrix4, x: number, y: number, z: number, ry?: number) => void;
  r: () => number;
  W: number; H: number; CEIL: number;
  low: boolean; reducedMotion: boolean;
}
export interface Decor {
  update(dt: number, t: number, tens: number, fwd: THREE.Vector3): void;
  /** Pic d'activité (réponse fausse) : la télé crachote, la planchette s'agite. */
  kick(): void;
  /** Bougies rituelles à ajouter au système de bougies du monde. */
  ringCandles: { x: number; z: number }[];
  dispose(): void;
}

const MESSAGES: { side: number; t: number; y: number; w: number; text: string }[] = [
  { side: 1, t: -1.2, y: 2.7, w: 8, text: "IL EST DERRIÈRE TOI" },
  { side: 0, t: 11.6, y: 2.4, w: 5, text: "NE REGARDE PAS" },
  { side: 2, t: 0, y: 2.5, w: 8, text: "ILS SONT DANS LES MURS" },
  { side: 3, t: 11, y: 2.3, w: 4.2, text: "SORS" },
  { side: 0, t: -7, y: 6.1, w: 5.4, text: "ÉLISE · 14 NOV. 1987" },
  { side: 3, t: -14, y: 2.5, w: 5.2, text: "ELLE NOUS ENTEND" },
];
const OUIJA_WORDS = ["FUIS", "SORS", "AIDE", "PARTIR", "ELISE"];

export function buildDecor(e: DecorEnv): Decor {
  const { root, camera, geo, mat, tex, wallFrame, placeMesh, r, W, H, CEIL, low, reducedMotion } = e;
  const own: THREE.Object3D[] = [];
  const add = <T extends THREE.Object3D>(o: T): T => { root.add(o); own.push(o); return o; };
  const timers = { tv: 0, kick: 0 };
  const woodMap = tex(woodTexture(128));
  const dark = mat(lam({ color: 0x1c140e, roughness: 0.9 }));
  const woodMat = mat(lam({ map: woodMap, color: 0x5a4636, roughness: 0.9 }));
  const bone = mat(lam({ color: 0xb9ad98, roughness: 0.75 }));
  const decal = (m: THREE.Material): void => { m.transparent = true; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -2; };

  // ---------- messages au sang ----------
  const repaints: (() => void)[] = [];
  MESSAGES.forEach((m, i) => {
    const wt = writingTexture(m.text, 40 + i * 7, 1024, Math.round(1024 * (m.w > 6 ? 0.28 : 0.3) * (m.text.length > 14 ? 1 : 0.9)));
    tex(wt.tex); repaints.push(wt.repaint);
    const asp = (wt.tex.image as HTMLCanvasElement).height / (wt.tex.image as HTMLCanvasElement).width;
    const mt = mat(lam({ map: wt.tex, emissiveMap: wt.tex, emissive: 0x8a1c14, emissiveIntensity: 0.9, roughness: 0.5 }));
    decal(mt);
    const bw = m.w * 1.5, p = new THREE.Mesh(geo(new THREE.PlaneGeometry(bw, bw * asp)), mt);
    placeMesh(p, wallFrame(m.side, m.t, 0.1), 0, m.y, 0); add(p);
  });
  // la police manuscrite arrive après le premier rendu : on repeint
  let alive = true;
  if (typeof document !== "undefined" && document.fonts) {
    void document.fonts.load('700 60px "Reenie Beanie"').then(() => { if (alive) repaints.forEach((f) => f()); }).catch(() => undefined);
  }

  // ---------- mains sanglantes sur les murs ----------
  const handMats = [11, 12].map((s) => { const m = mat(lam({ map: tex(handprintTexture(s)), roughness: 0.6, emissive: 0x2a0504, emissiveIntensity: 0.5 })); decal(m); return m; });
  const handGeo = geo(new THREE.PlaneGeometry(0.34, 0.5));
  const hands: [number, number, number][] = [[1, -1.2, 1.5], [1, 2, 1.9], [0, 8.9, 1.6], [0, 5.2, 2.0], [2, -3.6, 1.5], [2, 4, 1.8], [3, 9, 1.5], [3, 11.2, 1.9], [0, -4.4, 1.1], [1, 4.7, 1.2]];
  hands.slice(0, low ? 6 : 10).forEach(([s, t, y], i) => {
    const m = new THREE.Mesh(handGeo, handMats[i % 2]!); placeMesh(m, wallFrame(s, t, 0.045), 0, y, 0); m.rotation.z += (r() - 0.5) * 0.5; add(m);
  });

  // ---------- empreintes de pas vers l'embrasure ----------
  const fpMats = [true, false].map((l) => { const m = mat(lam({ map: tex(footprintTexture(l)), roughness: 0.4, emissive: 0x200403, emissiveIntensity: 0.5 })); decal(m); return m; });
  const fpGeo = geo(new THREE.PlaneGeometry(0.2, 0.42).rotateX(-Math.PI / 2));
  const steps = 36, fpL = new THREE.InstancedMesh(fpGeo, fpMats[0]!, steps / 2), fpR = new THREE.InstancedMesh(fpGeo, fpMats[1]!, steps / 2);
  { const o = new THREE.Object3D(); let li = 0, ri = 0;
    for (let i = 0; i < steps; i++) {
      const u = i / (steps - 1), x = -3 + u * 10 + Math.sin(u * 5) * 2.2, z = 21 - u * 44;
      const nx = -3 + (u + 0.01) * 10 + Math.sin((u + 0.01) * 5) * 2.2, nz = 21 - (u + 0.01) * 44, yaw = Math.atan2(nx - x, nz - z) + Math.PI;
      const side = i % 2 === 0 ? -1 : 1;
      o.position.set(x + Math.cos(yaw) * 0.22 * side, 0.03, z - Math.sin(yaw) * 0.22 * side); o.rotation.set(0, yaw, 0); o.updateMatrix();
      (side < 0 ? fpL : fpR).setMatrixAt(side < 0 ? li++ : ri++, o.matrix);
    } }
  add(fpL); add(fpR);

  // ---------- dessins d'enfant épinglés ----------
  const drawGeo = geo(new THREE.PlaneGeometry(0.64, 0.8));
  [[2, -14, 1.5, 0], [2, -15.1, 1.45, 1], [0, 20.5, 1.5, 2], [3, 17.5, 1.4, 0]].slice(0, low ? 3 : 4).forEach(([s, t, y, v], i) => {
    const m = new THREE.Mesh(drawGeo, mat(lam({ map: tex(childDrawingTexture(v!)), roughness: 1 })));
    placeMesh(m, wallFrame(s!, t!, 0.05), 0, y!, 0); m.rotation.z = (i % 2 ? 1 : -1) * 0.05; add(m);
  });

  // ---------- miroir fêlé (et reflet qui n'en est pas un) ----------
  const mirror = new THREE.Group();
  const frame = new THREE.Mesh(geo(new THREE.BoxGeometry(1.35, 1.95, 0.1)), mat(lam({ color: 0x2a1c10, roughness: 0.6, metalness: 0.2 })));
  const glassMat = mat(new THREE.MeshStandardMaterial({ map: tex(mirrorTexture()), roughness: 0.12, metalness: 0.65, color: 0xaab8b4 }));
  const glass = new THREE.Mesh(geo(new THREE.PlaneGeometry(1.1, 1.7)), glassMat); glass.position.z = 0.056;
  const refMat = mat(new THREE.MeshBasicMaterial({ map: tex(presenceTexture("dame")), transparent: true, opacity: 0, depthWrite: false, fog: false, color: 0xb8c4d8 }));
  const refl = new THREE.Mesh(geo(new THREE.PlaneGeometry(0.62, 1.55)), refMat); refl.position.set(0.12, -0.02, 0.06);
  mirror.add(frame, glass, refl); placeMesh(mirror, wallFrame(3, 9, 0.06), 0, 1.95, 0); add(mirror);

  // ---------- cercle de sel ----------
  const circle = new THREE.Mesh(geo(new THREE.PlaneGeometry(6.4, 6.4).rotateX(-Math.PI / 2)), mat(lam({ map: tex(circleTexture()), transparent: true, depthWrite: false, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 })));
  circle.position.set(-7, 0.025, -5); add(circle);
  const ringCandles: { x: number; z: number }[] = [];
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; ringCandles.push({ x: -7 + Math.cos(a) * 2.75, z: -5 + Math.sin(a) * 2.75 }); }

  // ---------- table Ouija + planchette ----------
  const table = new THREE.Group();
  const top = new THREE.Mesh(geo(new THREE.BoxGeometry(1.5, 0.06, 1.1)), woodMat); top.position.y = 0.78;
  table.add(top);
  for (const [x, z] of [[-0.65, -0.45], [0.65, -0.45], [-0.65, 0.45], [0.65, 0.45]] as const) { const l = new THREE.Mesh(geo(new THREE.BoxGeometry(0.06, 0.78, 0.06)), woodMat); l.position.set(x, 0.39, z); table.add(l); }
  const board = new THREE.Mesh(geo(new THREE.PlaneGeometry(1.2, 0.75).rotateX(-Math.PI / 2)), mat(lam({ map: tex(ouijaTexture()), roughness: 0.7 })));
  board.position.y = 0.815; table.add(board);
  const pShape = new THREE.Shape(); pShape.moveTo(0, 0.07); pShape.bezierCurveTo(0.06, 0.04, 0.06, -0.03, 0.03, -0.05); pShape.lineTo(-0.03, -0.05); pShape.bezierCurveTo(-0.06, -0.03, -0.06, 0.04, 0, 0.07);
  const planchette = new THREE.Mesh(geo(new THREE.ExtrudeGeometry(pShape, { depth: 0.012, bevelEnabled: false }).rotateX(-Math.PI / 2)), mat(lam({ color: 0x8a6a40, roughness: 0.5 })));
  planchette.position.y = 0.822; table.add(planchette);
  table.position.set(5, 0, -3); table.rotation.y = 0.5; add(table);
  const ouija = { word: 0, ch: 0, ph: 0, wait: 3, from: new THREE.Vector2(0.5, 0.65), to: new THREE.Vector2(0.5, 0.65), u: 1 };
  const setPlanchette = (u: number, v: number): void => { planchette.position.x = (u - 0.5) * 1.2; planchette.position.z = (v - 0.5) * 0.75; planchette.rotation.y = (u - 0.5) * 0.5; };
  setPlanchette(0.5, 0.65);

  // ---------- poupée assise qui tourne la tête quand on ne la regarde pas ----------
  const dollMat = mat(lam({ color: 0xcfc3ac, roughness: 0.6 }));
  const dressMat = mat(lam({ color: 0x4a1612, roughness: 0.95 }));
  const makeDoll = (): { g: THREE.Group; head: THREE.Group } => {
    const g = new THREE.Group(), head = new THREE.Group();
    const torso = new THREE.Mesh(geo(new THREE.ConeGeometry(0.2, 0.46, 10)), dressMat); torso.position.y = 0.22; g.add(torso);
    const hd = new THREE.Mesh(geo(new THREE.SphereGeometry(0.14, 12, 10)), dollMat); head.add(hd);
    const eyeG = geo(new THREE.SphereGeometry(0.026, 6, 6)), eyeM = mat(new THREE.MeshBasicMaterial({ color: 0x000000 }));
    for (const x of [-0.05, 0.05]) { const eye = new THREE.Mesh(eyeG, eyeM); eye.position.set(x, 0.015, -0.125); head.add(eye); }
    const mouth = new THREE.Mesh(geo(new THREE.BoxGeometry(0.09, 0.012, 0.01)), mat(new THREE.MeshBasicMaterial({ color: 0x300808 }))); mouth.position.set(0, -0.06, -0.13); head.add(mouth);
    head.position.y = 0.58; g.add(head);
    for (const x of [-1, 1]) { const arm = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.025, 0.02, 0.3, 6)), dollMat); arm.position.set(x * 0.2, 0.3, -0.04); arm.rotation.z = x * 0.5; arm.rotation.x = -0.4; g.add(arm); }
    return { g, head };
  };
  const seated = makeDoll();
  const chairG = new THREE.Group();
  const seat = new THREE.Mesh(geo(new THREE.BoxGeometry(0.5, 0.05, 0.5)), woodMat); seat.position.y = 0.45; chairG.add(seat);
  const back = new THREE.Mesh(geo(new THREE.BoxGeometry(0.5, 0.6, 0.05)), woodMat); back.position.set(0, 0.78, 0.23); chairG.add(back);
  for (const [x, z] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]] as const) { const l = new THREE.Mesh(geo(new THREE.BoxGeometry(0.05, 0.45, 0.05)), woodMat); l.position.set(x, 0.22, z); chairG.add(l); }
  seated.g.position.y = 0.47; chairG.add(seated.g);
  chairG.position.set(-20.3, 0, 4); chairG.rotation.y = -Math.PI / 2 + 0.05; add(chairG);
  let dollYaw = 0.95; // 0 = regarde le joueur ; π = détournée

  // ---------- poupée pendue (la corde monte hors champ, dans le noir) ----------
  const UP = 20;
  const hung = new THREE.Group(); hung.position.set(-14, CEIL, -20);
  const rope = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.012, 0.012, 5.2 + UP, 5)), dark); rope.position.y = -2.6 + UP / 2; // monte dans le vide sombre hung.add(rope);
  const hd = makeDoll(); hd.g.scale.setScalar(1.7); hd.g.position.y = -5.8; hd.g.rotation.z = 0; hd.head.rotation.z = 0.5; hung.add(hd.g); add(hung);

  // ---------- noose + chaise renversée ----------
  const noose = new THREE.Group(); noose.position.set(15, CEIL, -19);
  const nr = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.02, 0.02, 4.6 + UP, 5)), dark); nr.position.y = -2.3 + UP / 2; noose.add(nr);
  const loop = new THREE.Mesh(geo(new THREE.TorusGeometry(0.2, 0.025, 6, 14)), dark); loop.position.y = -4.75; noose.add(loop);
  add(noose);
  const fallen = chairG.clone(true); fallen.remove(fallen.children[fallen.children.length - 1]!); // sans la poupée
  fallen.position.set(15.6, 0.25, -18.3); fallen.rotation.set(0, 0.6, Math.PI / 2 + 0.05); add(fallen);

  // ---------- berceau qui se balance seul ----------
  const cradle = new THREE.Group(); cradle.position.set(-15, 0, -22.2);
  const cBody = new THREE.Group(); cBody.position.y = 0.32;
  cBody.add(new THREE.Mesh(geo(new THREE.BoxGeometry(0.62, 0.3, 1.0)), woodMat));
  const hood = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.31, 0.31, 0.5, 10, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2)), mat(lam({ color: 0x3a2f2a, roughness: 1, side: THREE.DoubleSide })));
  hood.position.set(0, 0.15, -0.3); cBody.add(hood);
  cradle.add(cBody);
  for (const x of [-0.34, 0.34]) { const rk = new THREE.Mesh(geo(new THREE.TorusGeometry(0.5, 0.03, 5, 16, Math.PI * 0.6).rotateZ(Math.PI * 1.2).rotateY(Math.PI / 2)), dark); rk.position.set(x, 0.66, 0); cradle.add(rk); }
  add(cradle);
  let cradleAmp = 0.1;

  // ---------- vieux téléviseur à neige ----------
  const tvG = new THREE.Group();
  const tvBase = new THREE.Mesh(geo(new THREE.BoxGeometry(1.1, 0.7, 0.4)), woodMat); tvBase.position.set(0, 0.35, 0); tvG.add(tvBase);
  const tvBody = new THREE.Mesh(geo(new THREE.BoxGeometry(0.9, 0.7, 0.7)), mat(lam({ color: 0x25221d, roughness: 0.6 }))); tvBody.position.set(0, 1.05, 0); tvG.add(tvBody);
  const TW = 48, TH = 36, tvData = new Uint8Array(TW * TH * 4);
  const tvTex = tex(new THREE.DataTexture(tvData, TW, TH, THREE.RGBAFormat)); tvTex.magFilter = THREE.NearestFilter; tvTex.colorSpace = THREE.SRGBColorSpace; tvTex.needsUpdate = true;
  const tvMat = mat(new THREE.MeshBasicMaterial({ map: tvTex, fog: false, color: 0x8a9aa8 }));
  const tvScreen = new THREE.Mesh(geo(new THREE.PlaneGeometry(0.62, 0.48)), tvMat); tvScreen.position.set(-0.05, 1.06, 0.356); tvG.add(tvScreen);
  const tvGlowMat = mat(new THREE.SpriteMaterial({ map: tex(glowCanvasTex()), color: 0x7fa0c8, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.35, fog: false }));
  const tvGlow = new THREE.Sprite(tvGlowMat); tvGlow.position.set(0, 1.05, 0.9); tvGlow.scale.setScalar(3.2); tvG.add(tvGlow);
  placeMesh(tvG, wallFrame(0, -7, 0.6), 0, 0, 0); tvG.rotation.y += 0.25; add(tvG);
  const fillTv = (bright: number): void => {
    for (let i = 0; i < TW * TH; i++) { const v = Math.random() * 255 * bright, j = i * 4; tvData[j] = tvData[j + 1] = v; tvData[j + 2] = v * 1.1; tvData[j + 3] = 255; }
    tvTex.needsUpdate = true;
  };
  fillTv(0.55);

  // ---------- bocaux sur une planche ----------
  { const jarsN = low ? 6 : 10;
    const plank = new THREE.Mesh(geo(new THREE.BoxGeometry(3, 0.06, 0.4)), woodMat); placeMesh(plank, wallFrame(2, -20, 0.25), 0, 1.6, 0); add(plank);
    const jarM = mat(lam({ color: 0x7aa090, transparent: true, opacity: 0.38, roughness: 0.1, metalness: 0.1, depthWrite: false }));
    const innM = mat(lam({ color: 0xcfc6b0, roughness: 0.8 }));
    const jars = new THREE.InstancedMesh(geo(new THREE.CylinderGeometry(0.1, 0.1, 0.3, 10)), jarM, jarsN), inn = new THREE.InstancedMesh(geo(new THREE.SphereGeometry(0.06, 8, 6)), innM, jarsN);
    const o = new THREE.Object3D(); const base = wallFrame(2, -20, 0.25);
    for (let i = 0; i < jarsN; i++) {
      const lx = -1.3 + (i / (jarsN - 1)) * 2.6;
      o.position.set(lx, 1.78, 0); o.rotation.set(0, 0, 0); o.updateMatrix(); jars.setMatrixAt(i, new THREE.Matrix4().multiplyMatrices(base, o.matrix));
      o.position.set(lx, 1.74 + r() * 0.06, 0); o.updateMatrix(); inn.setMatrixAt(i, new THREE.Matrix4().multiplyMatrices(base, o.matrix));
    }
    add(jars); add(inn); }

  // ---------- flaques humides (reflets de la torche) ----------
  const puddleMat = mat(new THREE.MeshStandardMaterial({ map: tex(puddleTexture()), roughness: 0.04, metalness: 0.35, color: 0x6a7480 })); decal(puddleMat);
  const puddleGeo = geo(new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2));
  [[-2, -9], [9, 4], [-12, 10], [3, -17], [14, -9], [-17, -14]].slice(0, low ? 3 : 6).forEach(([x, z], i) => {
    const m = new THREE.Mesh(puddleGeo, puddleMat); m.position.set(x!, 0.026 + i * 0.001, z!); m.rotation.y = r() * 6; m.scale.setScalar(0.7 + r() * 0.9); add(m);
  });

  // ---------- ombres sans source sur les murs ----------
  const shMat = mat(new THREE.MeshBasicMaterial({ map: tex(shadowFigureTexture()), transparent: true, opacity: 0, depthWrite: false, color: 0x000000, polygonOffset: true, polygonOffsetFactor: -3 }));
  const shGeo = geo(new THREE.PlaneGeometry(2.1, 6.3));
  const shadows = [0, 1, 2].slice(0, low ? 2 : 3).map((i) => {
    const s = [3, 0, 2][i]!, mm = mat(shMat.clone()), m = new THREE.Mesh(shGeo, mm);
    const st = { m, mm, side: s, t: (r() - 0.5) * W, th: [0.12, 0.38, 0.65][i]! };
    placeMesh(m, wallFrame(s, st.t, 0.07), 0, 3.3, 0); add(m); return st;
  });
  shMat.dispose();

  // ---------- yeux qui brillent dans le noir ----------
  const eyeMat = mat(new THREE.SpriteMaterial({ map: tex(eyesTexture()), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8, fog: false }));
  const eyes = [[-W + 1.5, 4.5, -8], [W - 1.5, 0.5, 12], [4, 3.2, -W + 0.6], [-W + 0.6, 5.5, 14], [10, 0.4, W - 1], [-6, 6.8, -W + 0.8]].slice(0, low ? 3 : 6).map(([x, y, z]) => {
    const s = new THREE.Sprite(eyeMat.clone()); mat(s.material); s.position.set(x!, y!, z!); s.scale.set(0.55, 0.28, 1); add(s); return { s, ph: r() * 20 };
  });
  eyeMat.dispose();
  const v3 = new THREE.Vector3(), d3 = new THREE.Vector3();

  return {
    ringCandles,
    kick() { timers.kick = 1.2; },
    update(dt, t, tens, fwd) {
      const still = reducedMotion;
      // télé : neige à ~8 images/s (figée si mouvement réduit)
      timers.tv -= dt; timers.kick = Math.max(0, timers.kick - dt);
      if (!still && timers.tv <= 0) { timers.tv = 0.125; fillTv(0.45 + tens * 0.35 + timers.kick * 0.2); }
      tvGlowMat.opacity = 0.28 + tens * 0.22 + timers.kick * 0.15;

      // planchette : épelle des mots, plus nerveuse quand la tension monte
      if (!still) {
        ouija.wait -= dt * (1 + tens * 1.5 + timers.kick);
        if (ouija.u < 1) { ouija.u = Math.min(1, ouija.u + dt * (0.7 + tens)); const k = ouija.u * ouija.u * (3 - 2 * ouija.u); setPlanchette(ouija.from.x + (ouija.to.x - ouija.from.x) * k, ouija.from.y + (ouija.to.y - ouija.from.y) * k); }
        else if (ouija.wait <= 0) {
          const w = OUIJA_WORDS[ouija.word]!, ch = w[ouija.ch]!;
          const [px, py] = ouijaPos(ch); ouija.from.set((planchette.position.x / 1.2) + 0.5, (planchette.position.z / 0.75) + 0.5); ouija.to.set(px / 1024, py / 640); ouija.u = 0;
          ouija.ch++; if (ouija.ch >= w.length) { ouija.ch = 0; ouija.word = (ouija.word + 1) % OUIJA_WORDS.length; ouija.wait = 6 + r() * 5; } else ouija.wait = 1.3;
        }
      }

      // poupée assise : se tourne vers le joueur seulement quand on ne la regarde pas
      seated.g.getWorldPosition(v3); d3.copy(v3).sub(camera.position); const dist = d3.length(); d3.divideScalar(dist || 1);
      const seen = fwd.dot(d3) > 0.72 && dist < 30;
      const wantTurn = tens * 1.1 + 0.15;
      if (!seen && !still) dollYaw = Math.max(0, dollYaw - dt * 0.12 * (0.4 + tens));
      seated.head.rotation.y = Math.min(0.95, dollYaw) * (1 - Math.min(1, wantTurn) * 0.0) ;

      // berceau : s'immobilise quand on le fixe
      cradle.getWorldPosition(v3); d3.copy(v3).sub(camera.position); const cd = d3.length(); d3.divideScalar(cd || 1);
      const cseen = fwd.dot(d3) > 0.9 && cd < 26;
      const camp = still ? 0.03 : cseen ? 0 : 0.1 + tens * 0.12;
      cradleAmp += (camp - cradleAmp) * Math.min(1, dt * 2.2);
      cBody.rotation.z = Math.sin(t * 1.25) * cradleAmp;

      // pendus : balancement lent
      const sw = still ? 0.01 : 0.03 + tens * 0.05;
      hung.rotation.z = Math.sin(t * 0.7) * sw; hung.rotation.x = Math.sin(t * 0.53 + 1) * sw * 0.8; hd.g.rotation.y = still ? 0 : Math.sin(t * 0.25) * 1.4;
      noose.rotation.z = Math.sin(t * 0.55 + 2) * sw * 1.2;

      // reflet fantôme dans le miroir : apparaît avec la tension
      refMat.opacity = Math.max(0, (tens - 0.35) * 1.1) * (still ? 0.5 : 0.6 + 0.15 * Math.sin(t * 0.8));

      // ombres : se rapprochent du joueur le long du mur quand on ne les regarde pas
      for (const s of shadows) {
        const a = THREE.MathUtils.smoothstep(tens, s.th, s.th + 0.2);
        s.mm.opacity += (a * 0.6 - s.mm.opacity) * Math.min(1, dt * 1.5);
        s.m.getWorldPosition(v3); d3.copy(v3).sub(camera.position).normalize();
        const unseen = fwd.dot(d3) < 0.55;
        if (unseen && !still && a > 0) {
          const target = s.side === 0 ? camera.position.x : s.side === 1 ? -camera.position.x : s.side === 2 ? camera.position.z : -camera.position.z;
          const off = (target - s.t); s.t += Math.sign(off) * Math.min(Math.abs(off), dt * (0.35 + tens * 1.8));
          placeMesh(s.m, wallFrame(s.side, s.t, 0.07), 0, 3.3, 0);
        }
      }

      // yeux : clignent lentement ; s'éteignent quand le faisceau de la torche les cueille
      for (const e2 of eyes) {
        d3.copy(e2.s.position).sub(camera.position); const l = d3.length(); d3.divideScalar(l || 1);
        const lit = fwd.dot(d3) > 0.94;
        const blink = still ? 1 : Math.max(0, Math.min(1, 6 * Math.abs(Math.sin(t * 0.3 + e2.ph)) - 0.1));
        const target = lit ? 0 : 0.85 * blink * (0.4 + 0.6 * Math.min(1, 0.3 + tens));
        e2.s.material.opacity += (target - e2.s.material.opacity) * Math.min(1, dt * (lit ? 8 : 2));
      }
    },
    dispose() {
      alive = false;
      own.forEach((o) => root.remove(o));
    },
  };
}

function glowCanvasTex(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(64, 64), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

void mulberry;
