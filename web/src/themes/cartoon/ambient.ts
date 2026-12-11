import * as THREE from "three";
import { rng } from "./kit";
import type { Kit } from "./kit";

type Box = { min: [number, number, number]; max: [number, number, number] };

/** Ramène v dans [min, max) par modulo (valeurs négatives comprises). */
export function wrap(v: number, min: number, max: number): number {
  const r = max - min;
  return min + (((v - min) % r) + r) % r;
}

/** Dérive lente + léger flottement des grains (p, v : xyz entrelacés) ; recyclage par `wrap` dans la boîte. */
export function pollenStep(p: Float32Array, v: Float32Array, dt: number, box: Box, t: number): void {
  for (let i = 0; i < p.length; i += 3) {
    const ph = i * 0.37;
    for (let k = 0; k < 3; k++) {
      const sway = Math.sin(t * (0.6 + k * 0.25) + ph + k) * 0.25;
      p[i + k] = wrap(p[i + k]! + (v[i + k]! + sway) * dt, box.min[k]!, box.max[k]!);
    }
  }
}

function dotTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = c.height = 32;
  const g = c.getContext("2d")!, grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(0.5, "rgba(255,255,255,0.7)"); grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

/** Faisceau : opaque vers le soleil (haut de la texture), fondu vers le bas et sur les bords. */
function beamTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 32; c.height = 128;
  const g = c.getContext("2d")!;
  const v = g.createLinearGradient(0, 0, 0, 128); v.addColorStop(0, "rgba(255,255,255,1)"); v.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = v; g.fillRect(0, 0, 32, 128);
  const h = g.createLinearGradient(0, 0, 32, 0); h.addColorStop(0, "rgba(0,0,0,0)"); h.addColorStop(0.5, "rgba(0,0,0,1)"); h.addColorStop(1, "rgba(0,0,0,0)");
  g.globalCompositeOperation = "destination-in"; g.fillStyle = h; g.fillRect(0, 0, 32, 128);
  return new THREE.CanvasTexture(c);
}

const SUN = new THREE.Vector3(-34, 30, -62); // même position que le soleil de world.ts
const PASTEL = [0xfff0a0, 0xffc9a8, 0xffc2e2, 0xcdb8ff, 0xa8d8ff].map(c => new THREE.Color(c));

export interface Ambient { update(dt: number, t: number): void; dispose(): void }

/** Grains de pollen flottants (scène) et deux rayons de soleil (groupe `sky`, high seulement). */
export function createAmbient(o: { sky: THREE.Group; scene: THREE.Scene; kit: Kit; low: boolean; reduced(): boolean; halfSize?: number }): Ambient {
  const { sky, scene, kit, low, reduced } = o, hs = o.halfSize ?? 24, rand = rng(4242);
  const n = low ? 60 : 160;
  const box: Box = { min: [-hs * 1.1, 0.4, -hs * 1.1], max: [hs * 1.1, 9, hs * 1.1] };
  const p = new Float32Array(n * 3), v = new Float32Array(n * 3), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    let x: number, y: number;
    do { x = box.min[0] + rand() * (box.max[0] - box.min[0]); y = box.min[1] + rand() * (box.max[1] - box.min[1]); } while (Math.abs(x) <= 3 && y <= 3); // libère l'axe de lecture des panneaux
    p.set([x, y, box.min[2] + rand() * (box.max[2] - box.min[2])], i * 3);
    v.set([0.25 + rand() * 0.3, 0.05 + rand() * 0.12, (rand() - 0.5) * 0.3], i * 3);
    PASTEL[i % PASTEL.length]!.toArray(col, i * 3);
  }
  const geo = kit.geo(new THREE.BufferGeometry());
  geo.setAttribute("position", new THREE.BufferAttribute(p, 3)); geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const pointsMat = new THREE.PointsMaterial({ size: 0.55, map: kit.tex(dotTexture()), vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, sizeAttenuation: true });
  const points = new THREE.Points(geo, pointsMat); points.frustumCulled = false;
  scene.add(kit.track(points));

  const extra: THREE.Material[] = [pointsMat], added: THREE.Object3D[] = [points];
  if (!low) {
    const beamMat = new THREE.MeshBasicMaterial({ map: kit.tex(beamTexture()), color: 0xffe08a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    extra.push(beamMat);
    // Le plan d'un faisceau ne doit pas contenir la caméra (origine du groupe) sinon il est vu de chant : cibles décalées.
    for (const [tx, ty, tz, w] of [[-10, -3, -30, 9], [4, -6, -36, 6]] as const) {
      const top = SUN.clone(), bottom = new THREE.Vector3(tx, ty, tz), y = top.clone().sub(bottom), len = y.length(); y.normalize();
      const center = top.clone().add(bottom).multiplyScalar(0.5), z = center.clone().negate(); z.addScaledVector(y, -z.dot(y)).normalize();
      const m = new THREE.Mesh(kit.geo(new THREE.PlaneGeometry(w, len)), beamMat);
      m.matrix.makeBasis(new THREE.Vector3().crossVectors(y, z), y, z).setPosition(center); m.matrix.decompose(m.position, m.quaternion, m.scale);
      m.renderOrder = -8; m.frustumCulled = false; sky.add(m); added.push(m);
    }
  }

  let done = false;
  return {
    update(dt, t) {
      if (done || reduced()) return;
      pollenStep(p, v, dt, box, t);
      geo.attributes.position!.needsUpdate = true;
    },
    dispose() {
      if (done) return;
      done = true;
      added.forEach(a => a.removeFromParent());
      extra.forEach(m => m.dispose()); // la texture et la géométrie sont libérées par kit.dispose()
    },
  };
}
