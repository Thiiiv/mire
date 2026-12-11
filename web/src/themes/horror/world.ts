import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { WorldCtx, WorldHandle } from "../types";
import { mergeStatic } from "../../gfx/mergeStatic";
import { scatterGrains } from "./grains";
import { buildDecor } from "./decor";
import { lam } from "./lam";
import { createHorrorFx } from "./fx";
import { createPresences } from "./presence";
import { horrorState } from "./state";
import { flareGain as flareGainFor } from "../combo";
import {
  beamTexture, bloodTexture, dotTexture, doorwayTexture, floorTexture, glowTexture, mulberry, peelTexture, plasterTexture,
  portraitTexture, rugTexture, wallpaperTexture, webTexture, woodTexture,
} from "./textures";

const CEIL = 9;

/** Monde : manoir abandonné la nuit. Tout est procédural ; dispose() libère l'intégralité. */
export function buildHorrorWorld(ctx: WorldCtx): WorldHandle {
  const { scene, camera, halfSize: H, reducedMotion, quality } = ctx;
  const low = quality === "low";
  const W = H + 5; // demi-côté de la pièce : les meubles vivent dans l'anneau H..W, hors zone jouable
  const r = mulberry(1307);

  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const texs = new Set<THREE.Texture>();
  const geo = <T extends THREE.BufferGeometry>(g: T): T => (geos.add(g), g);
  const mat = <T extends THREE.Material>(m: T): T => (mats.add(m), m);
  const tex = <T extends THREE.Texture>(t: T): T => (texs.add(t), t);

  const prevFog = scene.fog, prevBg = scene.background;
  const fogColor = new THREE.Color(0x0b0f16), fogCalm = new THREE.Color(0x0b0f16), fogBlood = new THREE.Color(0x1d0505);
  const FOG_BASE = low ? 0.016 : 0.012;
  const fog = new THREE.FogExp2(fogColor, FOG_BASE);
  scene.fog = fog;
  scene.background = fogColor;
  const fx = createHorrorFx(reducedMotion);

  const root = new THREE.Group(); root.name = "horror-world"; scene.add(root);
  let addedCamera = false;
  if (!camera.parent) { scene.add(camera); addedCamera = true; }

  // ---------- lumières ----------
  const hemi = new THREE.HemisphereLight(0x7088b8, 0x4a3626, low ? 5.4 : 5);
  root.add(hemi);
  const torch = new THREE.SpotLight(0xffeccb, 420, 0, 0.44, 0.5, 2);
  torch.position.set(0, 0, 0.1);
  torch.target.position.set(0, 0, -10);
  camera.add(torch, torch.target);
  const TORCH_BASE = 420, HEMI_BASE = hemi.intensity;
  const hemiSky = new THREE.Color(0x7088b8), hemiSkyRed = new THREE.Color(0x7a4a5a);

  // ---------- matériaux & textures ----------
  const SZ = low ? 256 : 512;
  const wallTex = tex(wallpaperTexture(SZ));
  const floorTex = tex(floorTexture(SZ));
  const plasterTex = tex(plasterTexture(256));
  const woodTex = tex(woodTexture(256));
  const wallMat = mat(lam({ map: wallTex, roughness: 0.95, metalness: 0 }));
  const floorMat = mat(lam({ map: floorTex, roughness: 0.82, metalness: 0.02 }));
  const ceilMat = mat(lam({ map: plasterTex, roughness: 1 }));
  const woodMat = mat(lam({ map: woodTex, roughness: 0.9, vertexColors: true }));
  const propMat = mat(lam({ roughness: 0.95, vertexColors: true }));

  // ---------- helpers de placement ----------
  const wallFrame = (side: number, t: number, d: number): THREE.Matrix4 => {
    const q = new THREE.Quaternion(), p = new THREE.Vector3();
    if (side === 0) p.set(t, 0, -W + d);
    else if (side === 1) { p.set(-t, 0, W - d); q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.PI); }
    else if (side === 2) { p.set(-W + d, 0, t); q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.PI / 2); }
    else { p.set(W - d, 0, -t); q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -Math.PI / 2); }
    return new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1));
  };
  const placeMesh = (o: THREE.Object3D, frame: THREE.Matrix4, x: number, y: number, z: number, ry = 0): void => {
    const local = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1));
    new THREE.Matrix4().multiplyMatrices(frame, local).decompose(o.position, o.quaternion, o.scale);
  };

  // Décor statique (salle, lambeaux, cadres, toiles, fenêtres, porte, tapis, sang) : fusionné par matériau en fin de construction.
  const stat = new THREE.Group();

  // ---------- salle ----------
  const mkPlane = (w: number, h: number, m: THREE.Material): THREE.Mesh => new THREE.Mesh(geo(new THREE.PlaneGeometry(w, h)), m);
  const floor = mkPlane(W * 2, W * 2, floorMat); floor.rotation.x = -Math.PI / 2;
  const fuv = floor.geometry.attributes.uv!; for (let i = 0; i < fuv.count; i++) fuv.setXY(i, fuv.getX(i) * (W * 2) / 4, fuv.getY(i) * (W * 2) / 4);
  const ceil = mkPlane(W * 2, W * 2, ceilMat); ceil.rotation.x = Math.PI / 2; ceil.position.y = CEIL;
  const cuv = ceil.geometry.attributes.uv!; for (let i = 0; i < cuv.count; i++) cuv.setXY(i, cuv.getX(i) * 8, cuv.getY(i) * 8);
  stat.add(floor, ceil);
  for (let s = 0; s < 4; s++) {
    const wall = mkPlane(W * 2, CEIL, wallMat);
    const uv = wall.geometry.attributes.uv!; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (W * 2) / 6);
    placeMesh(wall, wallFrame(s, 0, 0), 0, CEIL / 2, 0);
    stat.add(wall);
  }

  // ---------- mobilier fusionné (1 draw call par matériau) ----------
  const woodGeos: THREE.BufferGeometry[] = [], propGeos: THREE.BufferGeometry[] = [];
  const stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  const push = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): void => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
    stack.push(new THREE.Matrix4().multiplyMatrices(stack[stack.length - 1]!, m));
  };
  const pop = (): void => { stack.pop(); };
  const emit = (g: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, into: THREE.BufferGeometry[]): void => {
    const jitter = 0.82 + r() * 0.3, c = new THREE.Color(color).multiplyScalar(jitter);
    const n = g.attributes.position!.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    push(x, y, z, rx, ry, rz); g.applyMatrix4(stack[stack.length - 1]!); pop();
    into.push(g);
  };
  const wood = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): void =>
    emit(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz, woodGeos);
  const prop = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): void =>
    emit(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz, propGeos);
  const barrel = (x: number, z: number): void => emit(new THREE.CylinderGeometry(0.3, 0.27, 0.85, 10), 0x2e2a26, x, 0.43, z, 0, 0, 0, propGeos);

  const at = (side: number, t: number, d: number, fn: () => void): void => {
    stack.push(wallFrame(side, t, d)); fn(); pop();
  };
  const chair = (x: number, z: number, ry: number, fallen: boolean): void => {
    push(x, fallen ? 0.22 : 0, z, fallen ? Math.PI / 2 : 0, ry, 0);
    const c = 0x35261a;
    wood(0.46, 0.05, 0.46, c, 0, 0.45, 0);
    for (const [lx, lz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]] as const) wood(0.05, 0.45, 0.05, c, lx, 0.22, lz);
    wood(0.46, 0.5, 0.05, c, 0, 0.72, -0.22);
    pop();
  };
  const wardrobe = (side: number, t: number, d: number): void => at(side, t, d, () => {
    wood(1.6, 2.9, 0.75, 0x2a1d13, 0, 1.45, 0.4);
    wood(0.75, 2.6, 0.05, 0x33241a, -0.4, 1.45, 0.8);
    wood(0.75, 2.6, 0.05, 0x33241a, 1.15, 1.45, 1.05, 0, 1.15, 0);
    wood(1.4, 0.05, 0.6, 0x120c08, 0, 2.95, 0.4);
  });
  const shelf = (side: number, t: number, d: number): void => at(side, t, d, () => {
    wood(0.08, 2.4, 0.35, 0x2c2016, -0.7, 1.2, 0.2); wood(0.08, 2.4, 0.35, 0x2c2016, 0.7, 1.2, 0.2);
    wood(1.4, 2.4, 0.04, 0x1e150e, 0, 1.2, 0.02);
    for (let k = 0; k < 5; k++) {
      const y = 0.1 + k * 0.57; wood(1.4, 0.05, 0.35, 0x2c2016, 0, y, 0.2);
      let x = -0.62; const n = 6 + Math.floor(r() * 5);
      for (let b = 0; b < n && x < 0.6; b++) {
        const bw = 0.05 + r() * 0.07, bh = 0.22 + r() * 0.14, tilt = r() < 0.12 ? 0.35 : 0;
        const cols = [0x4a2a24, 0x2b3a30, 0x3a3326, 0x252a3a, 0x50462c];
        prop(bw, bh, 0.22, cols[Math.floor(r() * cols.length)]!, x + bw / 2, y + 0.03 + bh / 2, 0.2, 0, 0, tilt); x += bw + 0.01;
      }
    }
  });
  const table = (side: number, t: number, d: number): void => at(side, t, d, () => {
    wood(1.7, 0.07, 1.0, 0x3a2a1c, 0, 0.9, 0.9, 0, 0.4, 1.35);
    for (const [lx, lz] of [[-0.75, -0.4], [0.75, -0.4], [-0.75, 0.4], [0.75, 0.4]] as const) wood(0.07, 0.8, 0.07, 0x3a2a1c, 0.55 + lx * 0.15, 0.55 + lx * 0.65, 0.9 + lz, 0, 0, 1.35);
    chair(2.2, 1.6, 0.6, true); chair(-1.8, 1.0, 2.4, false); chair(-2.6, 2.1, -0.5, true);
  });
  const sofa = (side: number, t: number, d: number): void => at(side, t, d, () => {
    prop(2.3, 0.45, 0.95, 0x3b2326, 0, 0.3, 0.55); prop(2.3, 0.7, 0.22, 0x33201f, 0, 0.75, 0.15);
    prop(0.22, 0.6, 0.95, 0x33201f, -1.2, 0.5, 0.55); prop(0.22, 0.6, 0.95, 0x33201f, 1.2, 0.5, 0.55);
    prop(0.9, 0.18, 0.7, 0x452a2d, 0.4, 0.62, 0.62, 0.2, 0.1, -0.15);
    wood(0.08, 0.15, 0.08, 0x1c140d, -1.1, 0.07, 0.2); wood(0.08, 0.15, 0.08, 0x1c140d, 1.1, 0.07, 0.2);
  });
  const bed = (side: number, t: number, d: number): void => at(side, t, d, () => {
    const iron = 0x1b1c1f;
    for (const [px, pz] of [[-0.55, 0.1], [0.55, 0.1], [-0.55, 2.1], [0.55, 2.1]] as const) prop(0.05, pz < 1 ? 1.3 : 0.7, 0.05, iron, px, pz < 1 ? 0.65 : 0.35, pz);
    prop(1.1, 0.04, 0.04, iron, 0, 1.1, 0.1); prop(1.1, 0.04, 0.04, iron, 0, 0.6, 2.1);
    prop(1.05, 0.22, 2.0, 0x6a6652, 0, 0.42, 1.1); prop(1.0, 0.06, 1.4, 0x55302c, 0, 0.55, 1.4, 0, 0.1, 0);
  });
  const piano = (side: number, t: number, d: number): void => at(side, t, d, () => {
    prop(1.6, 1.3, 0.65, 0x121214, 0, 0.75, 0.35); prop(1.62, 0.05, 0.7, 0x0c0c0e, 0, 1.43, 0.36);
    prop(1.4, 0.05, 0.25, 0xb9b3a0, 0, 0.78, 0.8); prop(1.45, 0.07, 0.3, 0x0e0e10, 0, 0.72, 0.82);
    for (const lx of [-0.7, 0.7]) prop(0.08, 0.7, 0.08, 0x0c0c0e, lx, 0.35, 0.7);
    wood(0.8, 0.05, 0.3, 0x2b1e14, 0.2, 0.45, 1.5); wood(0.05, 0.45, 0.05, 0x2b1e14, -0.15, 0.22, 1.45); wood(0.05, 0.45, 0.05, 0x2b1e14, 0.55, 0.22, 1.55);
  });
  const crates = (side: number, t: number, d: number): void => at(side, t, d, () => {
    wood(0.8, 0.7, 0.8, 0x3b2c1c, 0, 0.35, 0.5); wood(0.7, 0.6, 0.7, 0x33261a, 0.2, 1.0, 0.5, 0, 0.3, 0); wood(0.8, 0.7, 0.8, 0x3b2c1c, 1.0, 0.35, 0.6, 0, 0.1, 0);
    barrel(-0.9, 0.5); barrel(-1.3, 1.1);
  });
  const lampFallen = (side: number, t: number, d: number): void => at(side, t, d, () => {
    wood(0.04, 1.6, 0.04, 0x1a1816, 0, 0.04, 1.0, 0, 0.5, Math.PI / 2);
    emit(new THREE.ConeGeometry(0.22, 0.3, 8, 1, true), 0x7a6a48, 0.65, 0.2, 0.55, 0, 0, 1.3, propGeos);
  });

  // 4 murs × mobilier : Nord(0) = fond de la scène
  wardrobe(0, -12, 0.1); table(0, 4, 0.4); piano(0, 15, 0.2); crates(0, -17, 0.3);
  shelf(1, -6, 0.1); sofa(1, 8, 0.4); lampFallen(1, 18, 1.5); shelf(1, -17, 0.1);
  bed(2, -9, 0.2); shelf(2, 8, 0.1); crates(2, 16, 0.4); chair(0, 0, 0, false);
  sofa(3, -11, 0.4); wardrobe(3, 6, 0.1); table(3, -2, 1.2); bed(3, 15, 0.3);
  // plinthes et lambris
  for (let s = 0; s < 4; s++) at(s, 0, 0, () => {
    wood(W * 2, 1.15, 0.12, 0x24190f, 0, 0.58, 0.06); wood(W * 2, 0.1, 0.18, 0x1a120b, 0, 1.18, 0.09); wood(W * 2, 0.22, 0.16, 0x1a120b, 0, 0.11, 0.08);
  });
  // poutres au plafond
  for (let i = -3; i <= 3; i++) wood(W * 2, 0.32, 0.38, 0x1c130c, 0, CEIL - 0.16, i * 8);
  // planches clouées en travers de certains murs (au sol : débris)
  const woodMesh = new THREE.Mesh(geo(mergeGeometries(woodGeos, false)!), woodMat);
  const propMesh = new THREE.Mesh(geo(mergeGeometries(propGeos, false)!), propMat);
  root.add(woodMesh, propMesh);
  woodGeos.forEach((g) => g.dispose()); propGeos.forEach((g) => g.dispose());

  // ---------- décor mural : lambeaux, portraits, toiles, fenêtres, porte ----------
  const peelTex = [tex(peelTexture(5)), tex(peelTexture(9))];
  const peelMats = peelTex.map((t) => mat(lam({ map: t, transparent: true, roughness: 1, side: THREE.DoubleSide })));
  const peelGeo = geo(new THREE.PlaneGeometry(0.9, 1.9));
  for (let i = 0; i < (low ? 8 : 16); i++) {
    const m = new THREE.Mesh(peelGeo, peelMats[i % 2]!);
    placeMesh(m, wallFrame(i % 4, (r() - 0.5) * W * 1.8, 0.03 + r() * 0.04), 0, 4 + r() * 3, 0, 0);
    m.rotation.z = (r() - 0.5) * 0.3; stat.add(m);
    m.updateMatrix();
  }
  const portraitTex = [tex(portraitTexture(3)), tex(portraitTexture(8))];
  const frameMat = mat(lam({ color: 0x2a1b10, roughness: 0.6, metalness: 0.2 }));
  const frameGeo = geo(new THREE.BoxGeometry(1.3, 1.6, 0.1));
  const picGeo = geo(new THREE.PlaneGeometry(1.1, 1.38));
  const picMats = portraitTex.map((t) => mat(lam({ map: t, roughness: 0.8 })));
  const portraitAt = [[0, -4], [0, 9], [1, 3], [1, -14], [2, -2], [2, 18], [3, 11], [3, -16]] as const;
  portraitAt.forEach(([s, t], i) => {
    const g = new THREE.Group(); g.rotation.z = (r() - 0.5) * 0.35;
    const f = new THREE.Mesh(frameGeo, frameMat), p = new THREE.Mesh(picGeo, picMats[i % 2]!); p.position.z = 0.06; g.add(f, p);
    placeMesh(g, wallFrame(s, t, 0.05), 0, 3.8, 0); g.rotation.z = (r() - 0.5) * 0.35; stat.add(g);
  });
  const webTex = tex(webTexture());
  const webMat = mat(new THREE.MeshBasicMaterial({ map: webTex, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
  const webGeo = geo(new THREE.PlaneGeometry(2.2, 2.2));
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const m = new THREE.Mesh(webGeo, webMat); m.position.set(sx * (W - 1.05), CEIL - 1.05, sz * (W - 0.02));
    m.scale.set(-sx, 1, 1); stat.add(m);
  }
  // fenêtres condamnées (lueur lunaire froide + planches)
  const moonMat = mat(new THREE.MeshBasicMaterial({ color: 0x4b6a9c, fog: false }));
  const boardMat = mat(lam({ map: woodTex, color: 0x6b5a4a, roughness: 1 }));
  const winGeo = geo(new THREE.PlaneGeometry(1.6, 2.6)), boardGeo = geo(new THREE.BoxGeometry(2.1, 0.22, 0.06));
  for (const [s, t] of [[0, 14], [0, -2], [1, 0], [2, -14], [3, 8]] as const) {
    const g = new THREE.Group(); g.add(new THREE.Mesh(winGeo, moonMat));
    for (const [by, rz] of [[0.6, 0.16], [0, -0.12], [-0.7, 0.08]] as const) { const b = new THREE.Mesh(boardGeo, boardMat); b.position.set(0, by, 0.05); b.rotation.z = rz; g.add(b); }
    placeMesh(g, wallFrame(s, t, 0.04), 0, 3.6, 0); stat.add(g);
  }
  // rayons de lune obliques
  const shaftMat = mat(new THREE.MeshBasicMaterial({ map: tex(beamTexture()), color: 0x6a86b8, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  const shaftGeo = geo(new THREE.PlaneGeometry(2.2, 9));
  if (!low) for (const [s, t] of [[0, 14], [3, 8]] as const) {
    const m = new THREE.Mesh(shaftGeo, shaftMat); placeMesh(m, wallFrame(s, t, 2.2), 0, 2.2, 0); m.rotation.x = 0.4; stat.add(m);
    // plan croisé à 90° : sans lui, le faisceau vu de face est une tache plate
    const m2 = m.clone(); m2.rotateY(Math.PI / 2); stat.add(m2);
  }

  // embrasure sombre (les présences surgissent de la périphérie, voir presence.ts)
  const doorTex = tex(doorwayTexture());
  const doorMat = mat(new THREE.MeshBasicMaterial({ map: doorTex }));
  const door = new THREE.Mesh(geo(new THREE.PlaneGeometry(2.4, 4.6)), doorMat);
  placeMesh(door, wallFrame(0, 7, 0.04), 0, 2.3, 0);
  stat.add(door);
  const doorFrameMat = mat(lam({ color: 0x1a120b, roughness: 1 }));
  const dfGeoV = geo(new THREE.BoxGeometry(0.22, 4.8, 0.2)), dfGeoH = geo(new THREE.BoxGeometry(2.8, 0.22, 0.2));
  for (const x of [-1.2, 1.2]) { const m = new THREE.Mesh(dfGeoV, doorFrameMat); placeMesh(m, wallFrame(0, 7 + x, 0.1), 0, 2.4, 0); stat.add(m); }
  { const m = new THREE.Mesh(dfGeoH, doorFrameMat); placeMesh(m, wallFrame(0, 7, 0.1), 0, 4.7, 0); stat.add(m); }
  // ---------- sol : tapis, sang, papiers, planches ----------
  const rugMat = mat(lam({ map: tex(rugTexture()), roughness: 1 }));
  const rug = mkPlane(9, 5.6, rugMat); rug.rotation.x = -Math.PI / 2; rug.rotation.z = 0.25; rug.position.set(-2, 0.012, -4); stat.add(rug);
  const bloodMats = [8, 19].map((s) => mat(new THREE.MeshBasicMaterial({ map: tex(bloodTexture(s)), transparent: true, opacity: 0.8, depthWrite: false, color: 0x9a8a8a })));
  const bloodGeo = geo(new THREE.PlaneGeometry(3, 3));
  [[7, -9], [-13, 3], [10, 12], [-5, -16]].forEach(([x, z], i) => {
    const m = new THREE.Mesh(bloodGeo, bloodMats[i % 2]!); m.rotation.x = -Math.PI / 2; m.rotation.z = r() * 6; m.position.set(x!, 0.02 + i * 0.001, z!); stat.add(m);
  });
  const paperCount = low ? 14 : 40, plankCount = low ? 6 : 16;
  const paperMat = mat(lam({ color: 0x9a927a, roughness: 1, side: THREE.DoubleSide }));
  const papers = new THREE.InstancedMesh(geo(new THREE.PlaneGeometry(0.28, 0.2).rotateX(-Math.PI / 2)), paperMat, paperCount);
  const plankMat = mat(lam({ map: woodTex, color: 0x6b5a4a, roughness: 1 }));
  const planks = new THREE.InstancedMesh(geo(new THREE.BoxGeometry(1.4, 0.05, 0.16)), plankMat, plankCount);
  const dm = new THREE.Object3D();
  for (let i = 0; i < paperCount; i++) { dm.position.set((r() - 0.5) * H * 1.9, 0.03 + r() * 0.01, (r() - 0.5) * H * 1.9); dm.rotation.set(0, r() * 6.3, 0); dm.scale.setScalar(0.8 + r() * 0.6); dm.updateMatrix(); papers.setMatrixAt(i, dm.matrix); }
  for (let i = 0; i < plankCount; i++) { dm.position.set((r() - 0.5) * H * 1.9, 0.04, (r() - 0.5) * H * 1.9); dm.rotation.set(0, r() * 6.3, 0); dm.scale.set(0.7 + r() * 0.8, 1, 1); dm.updateMatrix(); planks.setMatrixAt(i, dm.matrix); }
  root.add(papers, planks);

  const merged = mergeStatic(stat, () => true);
  merged.children.forEach((c) => geo((c as THREE.Mesh).geometry));
  root.add(merged);

  // ---------- décor narratif + présences ----------
  const decor = buildDecor({ root, camera, geo, mat, tex, wallFrame, placeMesh, r, W, H, CEIL, low, reducedMotion });
  const presences = createPresences({ root, camera, geo, mat, tex, r, limit: W - 1.6, low, reducedMotion });

  // ---------- bougies ----------
  const glowTex = tex(glowTexture("255,170,80"));
  type Cluster = { x: number; z: number; n: number; ring?: boolean };
  const clusters: Cluster[] = ([
    { x: -9, z: -13, n: 4 }, { x: 11, z: -5, n: 3 }, { x: -14, z: 6, n: 4 }, { x: 5, z: 14, n: 3 }, { x: -2, z: -17, n: 5 }, { x: 15, z: -15, n: 3 }, { x: -16, z: -4, n: 3 },
  ] as Cluster[]).slice(0, low ? 4 : 7);
  clusters.push({ x: -7, z: -5, n: decor.ringCandles.length, ring: true });
  const candleCount = clusters.reduce((a, c) => a + c.n, 0);
  const waxMat = mat(lam({ color: 0xcfc6ac, roughness: 0.7, emissive: 0x3a2a14, emissiveIntensity: 0.6 }));
  const candles = new THREE.InstancedMesh(geo(new THREE.CylinderGeometry(0.035, 0.04, 1, 8)), waxMat, candleCount);
  const flameMat = mat(new THREE.MeshBasicMaterial({ color: 0xffd58a, fog: false }));
  const flames = new THREE.InstancedMesh(geo(new THREE.SphereGeometry(0.035, 8, 6)), flameMat, candleCount);
  type Flame = { x: number; y: number; z: number; ph: number };
  const flameData: Flame[] = [];
  const glowSprites: { s: THREE.Sprite; ph: number; base: number }[] = [];
  const candleLights: { l: THREE.PointLight; base: number; ph: number }[] = [];
  let ci = 0;
  clusters.forEach((cl, k) => {
    for (let i = 0; i < cl.n; i++) {
      const hgt = 0.12 + r() * 0.25;
      const rp = cl.ring ? decor.ringCandles[i]! : null;
      const x = rp ? rp.x : cl.x + (r() - 0.5) * 0.7, z = rp ? rp.z : cl.z + (r() - 0.5) * 0.7;
      dm.position.set(x, hgt / 2, z); dm.rotation.set(0, 0, 0); dm.scale.set(1, hgt, 1); dm.updateMatrix(); candles.setMatrixAt(ci, dm.matrix);
      flameData.push({ x, y: hgt + 0.05, z, ph: r() * 20 }); ci++;
    }
    const sm = mat(new THREE.SpriteMaterial({ map: glowTex, color: 0xffa14a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.6 }));
    const s = new THREE.Sprite(sm); s.position.set(cl.x, 0.45, cl.z); s.scale.setScalar(cl.ring ? 6.5 : 1.8); root.add(s);
    glowSprites.push({ s, ph: r() * 10, base: cl.ring ? 0.35 : 0.6 });
    if (!low && k % 2 === 0 && candleLights.length < 3) {
      const l = new THREE.PointLight(0xff9a40, 14, 14, 2); l.position.set(cl.x, 0.6, cl.z); root.add(l);
      candleLights.push({ l, base: 14, ph: r() * 10 });
    }
  });
  root.add(candles, flames);

  // ---------- lustre brisé + lumière qui grésille ----------
  const lamp = new THREE.Group(); lamp.position.set(0, CEIL, -2);
  const lampMat = mat(new THREE.MeshStandardMaterial({ color: 0x1c1a17, roughness: 0.6, metalness: 0.5 }));
  const chain = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.02, 0.02, 2.4, 5)), lampMat); chain.position.y = -1.2;
  const shade = new THREE.Mesh(geo(new THREE.ConeGeometry(0.5, 0.4, 10, 1, true)), mat(lam({ color: 0x3a342a, roughness: 0.9, side: THREE.DoubleSide })));
  shade.position.y = -2.5;
  const bulbMat = mat(new THREE.MeshBasicMaterial({ color: 0xffe0a0 }));
  const bulb = new THREE.Mesh(geo(new THREE.SphereGeometry(0.1, 8, 6)), bulbMat); bulb.position.y = -2.62;
  lamp.add(chain, shade, bulb); root.add(lamp);
  let lampLight: THREE.PointLight | null = null;
  if (!low) { lampLight = new THREE.PointLight(0xffd9a0, 12, 18, 2); lampLight.position.y = -2.7; lamp.add(lampLight); }

  // ---------- poussière en suspension ----------
  const dustN = low ? 90 : 320;
  const dustPos = new Float32Array(dustN * 3), dustVel = new Float32Array(dustN * 3);
  for (let i = 0; i < dustN; i++) {
    dustPos[i * 3] = (r() - 0.5) * H * 2; dustPos[i * 3 + 1] = 0.3 + r() * 7; dustPos[i * 3 + 2] = (r() - 0.5) * H * 2;
    dustVel[i * 3] = (r() - 0.5) * 0.05; dustVel[i * 3 + 1] = (r() - 0.6) * 0.03; dustVel[i * 3 + 2] = (r() - 0.5) * 0.05;
  }
  const dustGeo = geo(new THREE.BufferGeometry()); dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  const dustMat = mat(new THREE.PointsMaterial({ map: tex(dotTexture()), color: 0xd0d6e4, size: 0.09, transparent: true, opacity: 0.5, depthWrite: false, sizeAttenuation: true }));
  const dust = new THREE.Points(dustGeo, dustMat); dust.frustumCulled = false; root.add(dust);

  // grains lisibles dans les rayons de lune (pulsation d'opacité unique : PointsMaterial n'a pas d'opacité par point)
  const grainN = low ? 40 : 90, grainPer = Math.ceil(grainN / 2);
  const grainPos = new Float32Array(grainN * 3);
  [[0, 14], [3, 8]].forEach(([s, t], k) => {
    const frame = wallFrame(s!, t!, 2.2), v = new THREE.Vector3();
    const pts = scatterGrains(r, Math.min(grainPer, grainN - k * grainPer), { min: [-0.8, 0.5, -1.2], max: [0.8, 4.2, 1.2] });
    for (let i = 0; i < pts.length / 3; i++) { v.fromArray(pts, i * 3).applyMatrix4(frame).toArray(grainPos, (k * grainPer + i) * 3); }
  });
  const grainGeo = geo(new THREE.BufferGeometry()); grainGeo.setAttribute("position", new THREE.BufferAttribute(grainPos, 3));
  const grainMat = mat(new THREE.PointsMaterial({ map: tex(dotTexture()), color: 0xcfdcff, size: 0.16, transparent: true, opacity: 0.8, depthWrite: false, sizeAttenuation: true }));
  const grains = new THREE.Points(grainGeo, grainMat); grains.frustumCulled = false; root.add(grains);

  // ---------- animation ----------
  const fwd = new THREE.Vector3();
  let tension = 0, tensionTarget = 0, relief = 0, blackout = 0, flare = 0, flareGain = 1, blackK = 1, dip = 0, nextDip = 3 + r() * 4;
  let nextFlicker = 6 + r() * 6, flickerLeft = 0, flickerStep = 0;
  const flickerPattern = [0.1, 1, 0.02, 0.7, 0.05, 1];
  const BLACKOUT_LEN = 1.3;
  /** Courbe de coupure : une seule chute, un creux, un retour par palier (< 3 changements/s). */
  const blackoutK = (u: number): number => {
    const lo = reducedMotion ? 0.45 : 0.1;
    if (u < 0.12) return 1 - (1 - lo) * (u / 0.12);
    if (u < 0.62) return lo;
    if (u < 0.82) return lo + (0.55 - lo) * ((u - 0.62) / 0.2);
    if (u < 0.92) return 0.55 - 0.35 * ((u - 0.82) / 0.1);
    return 0.2 + 0.8 * Math.min(1, (u - 0.92) / 0.3);
  };

  return {
    setTension(t) { tensionTarget = Math.max(0, Math.min(1, t)); },
    onAnswer(correct, streak = 1) {
      if (correct) { flare = 1; flareGain = flareGainFor(streak); relief = Math.min(0.5, relief + 0.3); presences.retreat(); }
      else { blackout = BLACKOUT_LEN; presences.appear(); decor.kick(); fx.bleed(); }
    },
    update(dt, t) {
      // tension lissée (publiée pour l'arme et le CSS)
      tension += (tensionTarget - tension) * Math.min(1, dt * 1.4);
      relief = Math.max(0, relief - dt * 0.05); flare = Math.max(0, flare - dt * 0.8);
      horrorState.tension = tension; fx.setTension(tension);
      const tm = Math.max(0, tension - relief);

      // brouillard : s'épaissit et rougit
      fog.density = FOG_BASE * (1 + 0.9 * tm); fogColor.copy(fogCalm).lerp(fogBlood, tm);

      let torchK = 1, hemiK = 1, lampK = 1;
      if (!reducedMotion) {
        torchK = 0.96 + Math.sin(t * 7.3) * (0.015 + tm * 0.04) + Math.sin(t * 17.1) * (0.012 + tm * 0.03);
        torch.target.position.set(Math.sin(t * 1.3) * (0.12 + tm * 0.14), Math.cos(t * 1.7) * (0.08 + tm * 0.1), -10);
        // à-coups : grésillement du lustre et baisse de l'ambiance (plus fréquents quand la tension monte)
        nextFlicker -= dt * (1 + tm * 1.5);
        if (flickerLeft <= 0 && nextFlicker <= 0) { flickerLeft = 1.2 + r() * 0.8; flickerStep = 0; nextFlicker = 9 + r() * 14; }
        if (flickerLeft > 0) {
          flickerLeft -= dt; flickerStep += dt * 2.4;
          const k = flickerPattern[Math.floor(flickerStep) % flickerPattern.length]!;
          lampK = k; hemiK = 0.45 + 0.55 * k; torchK *= 0.85 + 0.15 * k;
        }
        // la torche faiblit par à-coups isolés quand on est au bord de la folie
        nextDip -= dt;
        if (tm > 0.35 && nextDip <= 0 && dip <= 0) { dip = 0.45; nextDip = (7 - 4.5 * tm) + r() * 5; }
      }
      if (dip > 0) { dip -= dt; const u = 1 - dip / 0.45; torchK *= 1 - 0.55 * Math.sin(Math.PI * u); }
      blackK = 1;
      if (blackout > 0) {
        blackout = Math.max(0, blackout - dt);
        const k = blackK = blackoutK(1 - blackout / BLACKOUT_LEN); torchK *= k; hemiK *= 0.3 + 0.7 * k; lampK *= k;
      }
      torch.intensity = TORCH_BASE * torchK * (1 - 0.3 * tm) * (1 + 0.25 * flare * flareGain);
      hemi.intensity = HEMI_BASE * hemiK * (1 - 0.38 * tm);
      hemi.color.copy(hemiSky).lerp(hemiSkyRed, tm * 0.7);
      shaftMat.opacity = 0.22 * blackK; // non éclairé (fog: false) : suit la coupure
      if (lampLight) lampLight.intensity = 12 * lampK;
      bulbMat.color.setScalar(0.4 + 0.6 * lampK).multiply(new THREE.Color(1, 0.88, 0.63));
      if (!reducedMotion) { lamp.rotation.z = Math.sin(t * 0.6) * (0.035 + tm * 0.04); lamp.rotation.x = Math.sin(t * 0.47 + 1) * 0.03; }

      // bougies : flambent quand la réponse est juste
      const fk = flare * flare * (3 - 2 * flare) * flareGain;
      for (let i = 0; i < flameData.length; i++) {
        const f = flameData[i]!, fl = reducedMotion ? 1 : 0.85 + (0.15 + tm * 0.12) * Math.sin(t * 9 + f.ph) * Math.sin(t * 5.3 + f.ph * 2);
        dm.position.set(f.x, f.y, f.z); dm.rotation.set(0, 0, 0); dm.scale.set(0.8 + fk * 0.5, (1.6 + fk * 1.8) * fl, 0.8 + fk * 0.5); dm.updateMatrix(); flames.setMatrixAt(i, dm.matrix);
      }
      flames.instanceMatrix.needsUpdate = true;
      for (const g of glowSprites) { const k = reducedMotion ? 1 : 0.85 + 0.15 * Math.sin(t * 8 + g.ph) * Math.sin(t * 3.1 + g.ph); g.s.material.opacity = Math.min(1, g.base * k * (1 + fk * 0.9)); }
      if (!reducedMotion) for (const c of candleLights) c.l.intensity = c.base * (0.8 + 0.2 * Math.sin(t * 9 + c.ph) * Math.sin(t * 4.3 + c.ph)) * (1 + fk * 1.6);
      else for (const c of candleLights) c.l.intensity = c.base * (1 + fk * 1.6);

      // poussière : s'agite avec la tension
      if (!reducedMotion) {
        const p = dustGeo.attributes.position as THREE.BufferAttribute, sp = 1 + tm * 5;
        for (let i = 0; i < dustN; i++) {
          const j = i * 3; let x = dustPos[j]! + dustVel[j]! * dt * sp, y = dustPos[j + 1]! + dustVel[j + 1]! * dt * sp, z = dustPos[j + 2]! + dustVel[j + 2]! * dt * sp;
          if (tm > 0.2) { x += Math.sin(t * 3 + i) * dt * 0.12 * tm; z += Math.cos(t * 2.6 + i * 1.3) * dt * 0.12 * tm; }
          if (y < 0.1) y = 7.5; if (Math.abs(x) > H) x = -x * 0.98; if (Math.abs(z) > H) z = -z * 0.98;
          dustPos[j] = x; dustPos[j + 1] = y; dustPos[j + 2] = z;
        }
        p.needsUpdate = true;
      }

      if (!reducedMotion) {
        grainMat.opacity = (0.65 + 0.15 * Math.sin(t * 1.7)) * blackK;
        const gp = grainGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < grainN; i++) { let y = grainPos[i * 3 + 1]! - 0.04 * dt * (1 + tm * 5); if (y < 0.3) y = 4.5; grainPos[i * 3 + 1] = y; }
        gp.needsUpdate = true;
      }

      camera.getWorldDirection(fwd);
      presences.update(dt, tension, relief, fwd);
      decor.update(dt, t, tm, fwd);
    },
    dispose() {
      camera.remove(torch, torch.target); torch.dispose();
      decor.dispose();
      scene.remove(root);
      hemi.dispose(); lampLight?.dispose(); candleLights.forEach((c) => c.l.dispose());
      candles.dispose(); flames.dispose(); papers.dispose(); planks.dispose();
      geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose()); texs.forEach((t) => t.dispose());
      geos.clear(); mats.clear(); texs.clear();
      if (addedCamera) scene.remove(camera);
      scene.fog = prevFog; scene.background = prevBg;
      horrorState.tension = 0; fx.dispose();
    },
  };
}
