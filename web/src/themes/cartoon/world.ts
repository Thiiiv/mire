import * as THREE from "three";
import type { WorldCtx, WorldHandle } from "../types";
import { INK, Kit, mat4, rng } from "./kit";

// Palette pastel
const MINT = 0x9be3c4, MINT_D = 0x7fd3a8, PEACH = 0xffc9a8, LAV = 0xcdb8ff, SKY = 0xa8d8ff,
  BUTTER = 0xfff0a0, CORAL = 0xff9a9a, PINK = 0xffc2e2, WOOD = 0xf3cf9f, WOOD_D = 0xe3b27e, WOOD_L = 0xffe6c4,
  CREAM = 0xfff8ec, CLOUD_LINE = 0x9a96d6;

function skyTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 4; c.height = 512;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, "#a99cf0"); grad.addColorStop(0.26, "#9ccdff"); grad.addColorStop(0.44, "#d6ecff");
  grad.addColorStop(0.5, "#ffd8c0"); grad.addColorStop(0.6, "#ffe6d4"); grad.addColorStop(1, "#e4d8ff");
  g.fillStyle = grad; g.fillRect(0, 0, 4, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function groundTexture(rand: () => number): THREE.CanvasTexture {
  const S = 512, c = document.createElement("canvas"); c.width = c.height = S;
  const g = c.getContext("2d")!;
  g.fillStyle = "#9be3b8"; g.fillRect(0, 0, S, S);
  const blob = (col: string, n: number, rMin: number, rMax: number) => {
    g.fillStyle = col;
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * S * 0.46, r = rMin + rand() * (rMax - rMin);
      g.beginPath(); g.ellipse(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, r, r * 0.7, rand() * 3, 0, Math.PI * 2); g.fill();
    }
  };
  blob("#b5efcb", 70, 10, 34); blob("#86d8a8", 60, 8, 24);
  // Chemin circulaire clair autour de la zone de jeu
  g.strokeStyle = "#e8fbd8"; g.lineWidth = 16; g.beginPath(); g.arc(S / 2, S / 2, S * 0.3, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = "#c9f0d6"; g.lineWidth = 4; g.setLineDash([14, 12]); g.beginPath(); g.arc(S / 2, S / 2, S * 0.3, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
  // Plage
  const ring = g.createRadialGradient(S / 2, S / 2, S * 0.41, S / 2, S / 2, S * 0.5);
  ring.addColorStop(0, "rgba(255,226,184,0)"); ring.addColorStop(0.35, "rgba(255,226,184,1)"); ring.addColorStop(1, "#ffd9a6");
  g.fillStyle = ring; g.beginPath(); g.arc(S / 2, S / 2, S * 0.5, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function buildCartoonWorld(ctx: WorldCtx): WorldHandle {
  const { scene, camera, halfSize: hs, reducedMotion, quality } = ctx;
  const low = quality === "low";
  const rand = rng(1337);
  const kit = new Kit();
  const prevFog = scene.fog, prevBg = scene.background;
  const add = <T extends THREE.Object3D>(o: T): T => { scene.add(kit.track(o)); return o; };

  const bgColor = new THREE.Color(0xffd8c0), fogObj = new THREE.Fog(0xffe0cc, hs * 2.6, hs * 6);
  scene.background = bgColor; scene.fog = fogObj;
  let disposed = false;

  // --- Lumières (2 au total, quelle que soit la qualité)
  const hemi = new THREE.HemisphereLight(0xfff4e6, 0xb8d8e8, 1.9);
  const sun = new THREE.DirectionalLight(0xffffff, 2.1); sun.position.set(-20, 40, 25);
  add(hemi); add(sun);

  // --- Ciel : dôme qui suit la caméra (donc jamais coupé par le plan far) + soleil
  const sky = new THREE.Group(); add(sky);
  const dome = new THREE.Mesh(kit.geo(new THREE.SphereGeometry(80, 24, 16)), new THREE.MeshBasicMaterial({ map: kit.tex(skyTexture()), side: THREE.BackSide, fog: false, depthWrite: false }));
  dome.renderOrder = -10; dome.frustumCulled = false; sky.add(dome);
  const sunMat = new THREE.MeshBasicMaterial({ color: BUTTER, fog: false, depthWrite: false });
  const haloMat = new THREE.MeshBasicMaterial({ color: 0xfff6c8, fog: false, transparent: true, opacity: 0.4, depthWrite: false });
  const sunMesh = new THREE.Mesh(kit.geo(new THREE.CircleGeometry(6, 32)), sunMat);
  const halo = new THREE.Mesh(kit.geo(new THREE.CircleGeometry(11, 32)), haloMat);
  [sunMesh, halo].forEach(m => { m.position.set(-34, 30, -62); m.lookAt(0, 0, 0); m.renderOrder = -9; sky.add(m); });
  halo.position.multiplyScalar(1.001);
  // Les matériaux ci-dessus ne passent pas par kit.toon : on les libère à la main.
  const extraMats = [dome.material as THREE.Material, sunMat, haloMat];

  // --- Île
  const R = hs * 2, H = 3;
  const groundMats = [
    kit.toon(0xe8b48a), kit.toon(0xffffff, { map: kit.tex(groundTexture(rand)) }), kit.toon(0xc9a0b8),
  ];
  const topGeo = kit.geo(new THREE.CylinderGeometry(R, R * 0.93, H, low ? 28 : 48));
  const island = new THREE.Group();
  const top = new THREE.Mesh(topGeo, groundMats); top.position.y = -H / 2;
  const topLine = new THREE.Mesh(kit.hull(topGeo, 0.25), kit.outlineMat()); topLine.position.y = -H / 2;
  const underGeo = kit.geo(new THREE.ConeGeometry(R * 0.93, R * 0.8, low ? 8 : 12).rotateX(Math.PI));
  const under = kit.prop(underGeo, 0xc9a0d8, 0.25); under.position.y = -H - R * 0.4 + 0.05;
  island.add(top, topLine, under); add(island);

  // --- Ombres « blob » (cercles sombres au sol) accumulées puis instanciées
  const shadowMs: THREE.Matrix4[] = [];
  const blob = (x: number, z: number, r: number) => shadowMs.push(mat4(x, 0.03, z, r));

  const ring = (rMin: number, rMax: number): [number, number] => {
    const a = rand() * Math.PI * 2, r = rMin + rand() * (rMax - rMin);
    return [Math.cos(a) * r, Math.sin(a) * r];
  };

  // --- Arbres (3 volumes instanciés + tronc)
  const nTrees = low ? 9 : 20;
  const trunkMs: THREE.Matrix4[] = [], f1: THREE.Matrix4[][] = [[], []], f2: THREE.Matrix4[][] = [[], []];
  for (let i = 0; i < nTrees; i++) {
    const [x, z] = ring(hs * 1.5, hs * 1.78), s = 0.9 + rand() * 0.7, v = i % 2;
    trunkMs.push(mat4(x, 1 * s, z, s));
    f1[v]!.push(mat4(x, 3.3 * s, z, s * 1.05));
    f2[v]!.push(mat4(x, 5.1 * s, z, s * 0.78));
    blob(x, z, 2.4 * s);
  }
  add(kit.instanced(new THREE.CylinderGeometry(0.4, 0.55, 2, 8), WOOD_D, trunkMs, 0.12));
  const FOL = [MINT_D, 0xffb7d5];
  for (let v = 0; v < 2; v++) {
    add(kit.instanced(new THREE.IcosahedronGeometry(2.1, 1), FOL[v]!, f1[v]!, 0.14));
    add(kit.instanced(new THREE.IcosahedronGeometry(1.6, 1), FOL[v]!, f2[v]!, 0.14));
  }

  // --- Rochers
  const rockMs: THREE.Matrix4[] = [];
  for (let i = 0; i < (low ? 4 : 9); i++) { const [x, z] = ring(hs * 1.45, hs * 1.85), s = 0.8 + rand(); rockMs.push(mat4(x, 0.5 * s, z, s * 1.3, s * 0.8, s, rand() * 6)); blob(x, z, 1.6 * s); }
  add(kit.instanced(new THREE.IcosahedronGeometry(1, 0), 0xd9d2ee, rockMs, 0.1));

  // --- Maisons chunky
  const house = (x: number, z: number, wall: number, roof: number) => {
    const g = new THREE.Group();
    const body = kit.prop(new THREE.BoxGeometry(6, 4.5, 6), wall, 0.14); body.position.y = 2.25;
    const rf = kit.prop(new THREE.ConeGeometry(5.2, 3.2, 4).rotateY(Math.PI / 4), roof, 0.14); rf.position.y = 4.5 + 1.6;
    const chim = kit.prop(new THREE.BoxGeometry(0.9, 2, 0.9), WOOD_L, 0.1); chim.position.set(1.6, 6.6, -1);
    const door = kit.prop(new THREE.BoxGeometry(1.5, 2.6, 0.3), WOOD_D, 0.08); door.position.set(0, 1.3, 3.05);
    const win = (wx: number, wy: number, wz: number, ry = 0) => { const w = kit.prop(new THREE.BoxGeometry(1.3, 1.3, 0.3), SKY, 0.08); w.position.set(wx, wy, wz); w.rotation.y = ry; return w; };
    g.add(body, rf, chim, door, win(-1.9, 2.7, 3.05), win(1.9, 2.7, 3.05), win(3.05, 2.7, 0, Math.PI / 2), win(-3.05, 2.7, 0, Math.PI / 2));
    const baked = kit.bake(g); // statique : ~24 meshes → un par matériau
    baked.position.set(x, 0, z); baked.rotation.y = Math.atan2(-x, -z); blob(x, z, 5);
    return add(baked);
  };
  const A = hs * 1.62;
  house(-A * 0.86, -A * 0.5, PINK, LAV);
  house(A * 0.12, -A * 0.99, CREAM, CORAL);
  if (!low) { house(A * 0.95, -A * 0.3, 0xcff3e2, 0xffb08c); }

  // --- Structures de construction (murs/rampes en bois pastel)
  const wallPiece = (w: number, h: number, c: number) => {
    const g = new THREE.Group();
    const panel = kit.prop(new THREE.BoxGeometry(w, h, 0.4), c, 0.12); g.add(panel);
    const beam = kit.toon(WOOD_D);
    const bg = [
      [w, 0.35, 0.6, 0, h / 2 - 0.17], [w, 0.35, 0.6, 0, -h / 2 + 0.17],
      [0.35, h, 0.6, w / 2 - 0.17, 0], [0.35, h, 0.6, -w / 2 + 0.17, 0],
    ] as const;
    for (const [bw, bh, bd, bx, by] of bg) { const m = new THREE.Mesh(kit.geo(new THREE.BoxGeometry(bw, bh, bd)), beam); m.position.set(bx, by, 0); g.add(m); }
    return g;
  };
  const rampShape = new THREE.Shape(); rampShape.moveTo(0, 0); rampShape.lineTo(4, 0); rampShape.lineTo(0, 4); rampShape.lineTo(0, 0);
  const rampGeo = new THREE.ExtrudeGeometry(rampShape, { depth: 4, bevelEnabled: false }).translate(-2, -2, -2);
  const buildCluster = (x: number, z: number, c1: number, c2: number) => {
    const g = new THREE.Group();
    const w1 = wallPiece(4, 4, c1); w1.position.set(0, 2, 0);
    const w2 = wallPiece(4, 4, c1); w2.position.set(-2, 2, 2); w2.rotation.y = Math.PI / 2;
    const fl = kit.prop(new THREE.BoxGeometry(4.4, 0.4, 4.4), c2, 0.1); fl.position.set(-0.2, 4.2, 2);
    const rp = kit.prop(rampGeo, c2, 0.1); rp.position.set(2.2, 2, 2);
    const w3 = wallPiece(4, 4, c2); w3.position.set(-0.2, 6.4, 0); // étage
    g.add(w1, w2, fl, rp, w3);
    const baked = kit.bake(g);
    baked.position.set(x, 0, z); baked.rotation.y = Math.atan2(-x, -z) + 0.5; blob(x, z, 4.5);
    return add(baked);
  };
  buildCluster(A * 0.78, A * 0.7, WOOD, WOOD_L);
  if (!low) buildCluster(-A * 0.8, A * 0.65, WOOD_L, 0xcdb8ff);

  // --- Coffres + étincelles
  const chests: THREE.Group[] = [];
  const chestSpots: [number, number][] = [[-A * 0.35, A * 0.95], [A * 0.4, -A * 0.78], [-A * 0.99, A * 0.1]];
  const nChest = low ? 2 : 3;
  for (let i = 0; i < nChest; i++) {
    const [x, z] = chestSpots[i]!;
    const g = new THREE.Group();
    const base = kit.prop(new THREE.BoxGeometry(1.7, 0.95, 1.1), BUTTER, 0.09); base.position.y = 0.48;
    const lid = kit.prop(new THREE.CylinderGeometry(0.55, 0.55, 1.7, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), BUTTER, 0.09); lid.position.y = 0.95;
    const band1 = kit.prop(new THREE.BoxGeometry(0.22, 1.35, 1.2), LAV, 0.05); band1.position.set(-0.5, 0.7, 0);
    const band2 = band1.clone(); band2.position.x = 0.5;
    const latch = kit.prop(new THREE.BoxGeometry(0.3, 0.38, 0.2), CORAL, 0.05); latch.position.set(0, 0.9, 0.62);
    g.add(base, lid, band1, band2, latch);
    const baked = kit.bake(g); // fusionné : l'animation ne touche que le groupe (échelle), pas ses parties
    baked.scale.setScalar(1.5); baked.position.set(x, 0, z); baked.rotation.y = Math.atan2(-x, -z); blob(x, z, 1.8);
    chests.push(add(baked));
  }
  const nSpark = nChest * 6;
  const sparkGeo = kit.geo(new THREE.OctahedronGeometry(0.28, 0).scale(1, 1.6, 1));
  const sparks = new THREE.InstancedMesh(sparkGeo, kit.basic(0xfff3a0), nSpark);
  sparks.frustumCulled = false; add(sparks);

  // --- Lamas pinata décoratifs
  const llama = (x: number, z: number, body: number, accent: number) => {
    const g = new THREE.Group();
    const part = (geo: THREE.BufferGeometry, c: number, px: number, py: number, pz: number, t = 0.08) => { const p = kit.prop(geo, c, t); p.position.set(px, py, pz); g.add(p); return p; };
    part(new THREE.BoxGeometry(1.3, 1.2, 2.1), body, 0, 1.9, 0, 0.1);
    part(new THREE.BoxGeometry(1.4, 0.18, 1.1), accent, 0, 2.55, 0.1, 0.05);
    for (const [lx, lz] of [[-0.45, -0.7], [0.45, -0.7], [-0.45, 0.7], [0.45, 0.7]] as const) part(new THREE.BoxGeometry(0.4, 1.3, 0.4), body, lx, 0.65, lz, 0.07);
    part(new THREE.BoxGeometry(0.55, 1.5, 0.55), body, 0, 3.0, 0.85, 0.08);
    const head = new THREE.Group(); head.position.set(0, 3.75, 1.05); g.add(head);
    const hh = kit.prop(new THREE.BoxGeometry(0.75, 0.65, 0.95), body, 0.08); head.add(hh);
    const snout = kit.prop(new THREE.BoxGeometry(0.5, 0.35, 0.3), 0xfff0f6, 0.06); snout.position.set(0, -0.08, 0.5); head.add(snout);
    for (const ex of [-0.22, 0.22]) {
      const ear = kit.prop(new THREE.ConeGeometry(0.16, 0.5, 6), accent, 0.05); ear.position.set(ex, 0.5, -0.1); head.add(ear);
      const eye = new THREE.Mesh(kit.geo(new THREE.SphereGeometry(0.07, 8, 6)), kit.basic(INK)); eye.position.set(ex * 1.2, 0.1, 0.46); head.add(eye);
    }
    part(new THREE.BoxGeometry(0.3, 0.3, 0.3), accent, 0, 2.1, -1.2, 0.05);
    const baked = kit.bake(g);
    baked.scale.setScalar(1.25); baked.position.set(x, 0, z); baked.rotation.y = Math.atan2(-x, -z) + (x > 0 ? 0.6 : -0.6); blob(x, z, 2);
    return add(baked);
  };
  const llamas = [llama(A * 0.52, A * 0.92, PINK, LAV), ...(low ? [] : [llama(-A * 0.7, -A * 0.78, 0xcff3e2, CORAL)])];

  // --- Ballons de bataille (vertex colors à rayures)
  const balloon = (x: number, y: number, z: number, s: number, cols: number[]) => {
    const g = new THREE.Group();
    const sg = kit.geo(new THREE.SphereGeometry(3.2, 20, 14).scale(1, 1.18, 1));
    const pos = sg.attributes.position!, colors = new Float32Array(pos.count * 3), tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const a = Math.atan2(pos.getZ(i), pos.getX(i)), k = Math.floor(((a + Math.PI) / (Math.PI * 2)) * 8) % cols.length;
      tmp.setHex(cols[k]!).convertSRGBToLinear(); colors.set([tmp.r, tmp.g, tmp.b], i * 3);
    }
    sg.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const env = new THREE.Mesh(sg, kit.toon(0xffffff, { vertexColors: true })); env.position.y = 5.5; g.add(env);
    const line = new THREE.Mesh(kit.hull(sg, 0.16), kit.outlineMat()); line.position.y = 5.5; g.add(line);
    const basket = kit.prop(new THREE.BoxGeometry(1.5, 1.1, 1.5), WOOD, 0.1); basket.position.y = -0.1; g.add(basket);
    const ropeMat = kit.basic(INK);
    for (const [rx, rz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]] as const) {
      const a = new THREE.Vector3(rx, 0.4, rz), b = new THREE.Vector3(rx * 1.6, 2.7, rz * 1.6), len = a.distanceTo(b);
      const rope = new THREE.Mesh(kit.geo(new THREE.CylinderGeometry(0.04, 0.04, len, 4)), ropeMat);
      rope.position.copy(a.clone().add(b).multiplyScalar(0.5)); rope.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); g.add(rope);
    }
    const baked = kit.bake(g);
    baked.scale.setScalar(s); baked.position.set(x, y, z);
    return add(baked);
  };
  const balloons = [
    { g: balloon(-hs * 1.3, 17, -hs * 2.1, 1.7, [CORAL, BUTTER, MINT, SKY]), y: 17, ph: 0 },
    ...(low ? [] : [{ g: balloon(hs * 1.9, 24, -hs * 1.5, 1.2, [LAV, PINK, BUTTER, MINT]), y: 24, ph: 2 }]),
  ];

  // --- Nuages (sphères blanches contourées, un seul draw call par jeu d'instances)
  const cloudMs: THREE.Matrix4[] = [];
  const nClouds = low ? 9 : 18;
  for (let i = 0; i < nClouds; i++) {
    const a = rand() * Math.PI * 2, d = hs * 2.3 + rand() * hs * 1.4, y = i % 3 === 0 ? -8 + rand() * 8 : 12 + rand() * 20, sc = 1.5 + rand() * 2;
    const cx = Math.cos(a) * d, cz = Math.sin(a) * d, n = 4 + Math.floor(rand() * 3);
    for (let k = 0; k < n; k++) {
      const kk = k - (n - 1) / 2, r = sc * (1.1 - Math.abs(kk) * 0.18);
      cloudMs.push(mat4(cx + kk * sc * 1.2, y + (k % 2) * 0.4 * sc, cz, r, r * 0.8, r));
    }
  }
  const clouds = add(kit.instanced(new THREE.IcosahedronGeometry(1, 2), kit.toon(0xffffff), cloudMs, 0.16, CLOUD_LINE));

  // --- Fleurs
  const flowerSets: [number, number][] = [[PINK, 0], [BUTTER, 1], [0xffffff, 2]];
  const perSet = low ? 6 : 16;
  for (const [col] of flowerSets) {
    const ms: THREE.Matrix4[] = [];
    for (let i = 0; i < perSet; i++) { const [x, z] = ring(5, R * 0.9); ms.push(mat4(x, 0.5, z, 0.9 + rand() * 0.6)); }
    add(kit.instanced(new THREE.SphereGeometry(0.28, 8, 6), col, ms, 0.06));
  }

  // --- Ombres blob
  add(kit.instanced(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), kit.basic(0x5fb08a, { transparent: true, opacity: 0.35, depthWrite: false }), shadowMs, 0));

  // --- Réactions aux réponses : confettis instanciés + nuage « boing » + secousse douce
  const NC = 40;
  const confGeo = kit.geo(new THREE.BoxGeometry(0.22, 0.22, 0.04));
  const conf = new THREE.InstancedMesh(confGeo, kit.basic(0xffffff, { side: THREE.DoubleSide }), NC);
  conf.frustumCulled = false; conf.count = 0; add(conf);
  const confP = Array.from({ length: NC }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, spin: 0, s: 1 }));
  const CONF_COLS = [BUTTER, CORAL, MINT, SKY, LAV, PINK].map(c => new THREE.Color(c));
  const boing = new THREE.Group(); boing.visible = false; add(boing);
  for (const [bx, by, br] of [[-0.55, 0, 0.5], [0, 0.25, 0.7], [0.6, 0, 0.45]] as const) {
    const p = kit.prop(new THREE.IcosahedronGeometry(br, 2), 0xffffff, 0.08, CLOUD_LINE); p.position.set(bx, by, 0); boing.add(p);
  }
  let boingT = -1, shake = 0, tension = 0, tensionShown = 0, tt = 0;
  const fwd = new THREE.Vector3();
  const front = (d: number, out: THREE.Vector3) => out.copy(camera.position).add(fwd.set(0, 0, -1).applyQuaternion(camera.quaternion).multiplyScalar(d));
  const sky0 = new THREE.Color(0xffd8c0), sky1 = new THREE.Color(0xffb4c6), fog0 = new THREE.Color(0xffe0cc), fog1 = new THREE.Color(0xf8c4d4);
  const dome0 = new THREE.Color(0xffffff), dome1 = new THREE.Color(0xffc8d8), hemi0 = new THREE.Color(0xfff4e6), hemi1 = new THREE.Color(0xffd8e2);
  const domeMat = dome.material as THREE.MeshBasicMaterial;

  // --- Animation
  const dummy = new THREE.Object3D();
  const llamaPh = llamas.map((_, i) => i * 1.7), chestPh = chests.map((_, i) => i * 1.3);
  const upd = (dt: number, tReal: number) => {
    void tReal;
    if (disposed) return;
    sky.position.copy(camera.position);
    // Teinte crépuscule rosé (couleur seulement : appliquée aussi en reducedMotion, mais lissée)
    tensionShown += (tension - tensionShown) * Math.min(1, dt * 2);
    const mix = tensionShown * 0.7;
    bgColor.copy(sky0).lerp(sky1, mix);
    fogObj.color.copy(fog0).lerp(fog1, mix);
    domeMat.color.copy(dome0).lerp(dome1, mix);
    hemi.color.copy(hemi0).lerp(hemi1, mix);
    // Particules (confettis) : ne tournent qu'hors reducedMotion (aucune n'est créée sinon)
    if (conf.count > 0) {
      let alive = 0;
      for (let i = 0; i < conf.count; i++) {
        const q = confP[i]!; q.life -= dt;
        if (q.life <= 0) { dummy.position.set(0, -999, 0); dummy.scale.setScalar(0.0001); }
        else {
          alive++; q.v.y -= 7 * dt; q.p.addScaledVector(q.v, dt); q.v.multiplyScalar(1 - dt * 0.8);
          dummy.position.copy(q.p); dummy.rotation.set(q.life * q.spin, q.life * q.spin * 0.7, 0); dummy.scale.setScalar(q.s * Math.min(1, q.life * 2));
        }
        dummy.updateMatrix(); conf.setMatrixAt(i, dummy.matrix);
      }
      conf.instanceMatrix.needsUpdate = true;
      if (!alive) conf.count = 0;
    }
    if (boingT >= 0) {
      boingT += dt;
      const u = boingT / 0.9;
      if (u >= 1) { boingT = -1; boing.visible = false; }
      else {
        const pop = u < 0.3 ? Math.sin((u / 0.3) * Math.PI * 0.5) * 1.25 : 1.25 - 0.25 * Math.min(1, (u - 0.3) / 0.2) + Math.sin(u * 22) * 0.06 * (1 - u);
        boing.scale.setScalar(Math.max(0.01, pop * (1 - Math.max(0, u - 0.75) * 4)));
        front(5, boing.position); boing.position.y += 0.3 + u * 0.8; boing.quaternion.copy(camera.quaternion);
      }
    }
    if (reducedMotion) return;
    tt += dt * (1 + tension * 0.35); // les animations s'accélèrent un peu avec la tension
    const t = tt;
    if (shake > 0.001) {
      shake *= Math.exp(-dt * 5);
      island.position.y = Math.sin(t * 38) * 0.18 * shake; island.rotation.z = Math.sin(t * 31) * 0.012 * shake;
    } else if (island.position.y !== 0) { island.position.y = 0; island.rotation.z = 0; shake = 0; }
    clouds.rotation.y = t * 0.01;
    balloons.forEach(b => { b.g.position.y = b.y + Math.sin(t * 0.6 + b.ph) * 0.9; b.g.rotation.z = Math.sin(t * 0.5 + b.ph) * 0.05; b.g.rotation.y = t * 0.05; });
    llamas.forEach((l, i) => { const s = Math.sin(t * 3.2 + llamaPh[i]!), hop = Math.abs(s); l.position.y = hop * 0.55; l.scale.set(1.25 - hop * 0.05, 1.25 + hop * 0.08, 1.25 - hop * 0.05); });
    chests.forEach((c, i) => { const s = Math.sin(t * 2.4 + chestPh[i]!); c.scale.set(1.5 + s * 0.05, 1.5 - s * 0.05, 1.5 + s * 0.05); });
    let k = 0;
    chests.forEach((c, i) => {
      for (let j = 0; j < 6; j++) {
        const a = t * 0.9 + (j / 6) * Math.PI * 2 + i, ph = t * 2 + j * 1.9 + i;
        const r = 1.7 + Math.sin(ph * 0.7) * 0.3, sc = 0.7 + Math.sin(ph) * 0.45;
        dummy.position.set(c.position.x + Math.cos(a) * r, 2.2 + ((t * 0.8 + j * 0.37) % 1.8), c.position.z + Math.sin(a) * r);
        dummy.rotation.set(0, t * 2 + j, 0); dummy.scale.setScalar(Math.max(sc, 0.15)); dummy.updateMatrix();
        sparks.setMatrixAt(k++, dummy.matrix);
      }
    });
    sparks.instanceMatrix.needsUpdate = true;
  };
  // Première frame : étincelles statiques positionnées même en reducedMotion
  chests.forEach((c, i) => { for (let j = 0; j < 6; j++) { const a = (j / 6) * Math.PI * 2 + i; dummy.position.set(c.position.x + Math.cos(a) * 1.8, 2.4 + (j % 3) * 0.4, c.position.z + Math.sin(a) * 1.8); dummy.rotation.set(0, j, 0); dummy.scale.setScalar(0.8); dummy.updateMatrix(); sparks.setMatrixAt(i * 6 + j, dummy.matrix); } });
  sparks.instanceMatrix.needsUpdate = true;
  sky.position.copy(camera.position);

  return {
    update: upd,
    setTension(v: number) { tension = Math.min(1, Math.max(0, v)); },
    onAnswer(correct: boolean) {
      if (reducedMotion) return; // aucun mouvement décoratif
      if (correct) {
        const o = front(5.5, new THREE.Vector3()); o.y = camera.position.y - 0.4;
        const n = low ? 24 : NC;
        for (let i = 0; i < n; i++) {
          const q = confP[i]!, a = Math.random() * Math.PI * 2, sp = 3 + Math.random() * 5;
          q.p.copy(o); q.v.set(Math.cos(a) * sp, 5 + Math.random() * 5, Math.sin(a) * sp * 0.6); q.life = 1.4 + Math.random() * 0.6; q.spin = 6 + Math.random() * 8; q.s = 0.7 + Math.random() * 0.8;
          conf.setColorAt(i, CONF_COLS[i % CONF_COLS.length]!);
        }
        conf.count = n; if (conf.instanceColor) conf.instanceColor.needsUpdate = true;
      } else { boingT = 0; boing.visible = true; shake = 1; }
    },
    dispose() {
      disposed = true;
      kit.dispose();
      extraMats.forEach(m => { (m as THREE.MeshBasicMaterial).map?.dispose(); m.dispose(); });
      scene.fog = prevFog; scene.background = prevBg;
    },
  };
}
