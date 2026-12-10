import * as THREE from "three";
import type { WeaponHandle } from "../types";
import { Kit } from "./kit";

const LAV = 0xcdb8ff, MINT = 0x9be3c4, PEACH = 0xffc9a8, BUTTER = 0xfff0a0, SKY = 0xa8d8ff, CORAL = 0xff9a9a;

/** Lance-bulles pastel : corps lavande, canon menthe, réservoir de bulles bleu ciel, crosse pêche. */
export function createCartoonWeapon(camera: THREE.PerspectiveCamera): WeaponHandle {
  const kit = new Kit();
  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Les matériaux toon réclament de la lumière : un émissif léger garantit la lisibilité même sans éclairage de scène.
  const lit = (c: number) => kit.toon(c, { emissive: c, emissiveIntensity: 0.38 });

  const root = new THREE.Group();
  const gun = new THREE.Group(); root.add(gun);
  const part = (g: THREE.BufferGeometry, c: number, x: number, y: number, z: number, t = 0.012): THREE.Group => {
    const p = kit.prop(g, lit(c), t); p.position.set(x, y, z); gun.add(p); return p;
  };
  // Corps arrondi (capsule couchée)
  part(new THREE.CapsuleGeometry(0.075, 0.3, 6, 14).rotateX(Math.PI / 2), LAV, 0, 0, 0);
  // Canon large + bague
  part(new THREE.CylinderGeometry(0.07, 0.085, 0.3, 16).rotateX(Math.PI / 2), MINT, 0, 0.005, -0.4);
  part(new THREE.TorusGeometry(0.085, 0.022, 8, 18), BUTTER, 0, 0.005, -0.56);
  // Réservoir de bulles
  const tank = part(new THREE.SphereGeometry(0.1, 16, 12), SKY, 0, 0.14, -0.04, 0.014);
  const hl = new THREE.Mesh(kit.geo(new THREE.SphereGeometry(0.022, 8, 6)), kit.basic(0xffffff)); hl.position.set(-0.04, 0.05, 0.07); tank.add(hl);
  part(new THREE.CylinderGeometry(0.03, 0.04, 0.05, 10), CORAL, 0, 0.245, -0.04, 0.01);
  // Crosse + gâchette
  const grip = part(new THREE.BoxGeometry(0.09, 0.2, 0.1), PEACH, 0, -0.15, 0.13); grip.rotation.x = -0.25;
  part(new THREE.BoxGeometry(0.02, 0.06, 0.03), CORAL, 0, -0.07, 0.03, 0.006);
  // Visée
  part(new THREE.BoxGeometry(0.03, 0.05, 0.03), BUTTER, 0, 0.1, -0.2, 0.008);

  // Bulle de bouche (animation de tir)
  const bubbleMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
  const bubbleRim = new THREE.MeshBasicMaterial({ color: SKY, transparent: true, opacity: 0, depthWrite: false, side: THREE.BackSide });
  const bubbleGeo = new THREE.SphereGeometry(1, 14, 10);
  const bubble = new THREE.Mesh(bubbleGeo, bubbleMat), rim = new THREE.Mesh(bubbleGeo, bubbleRim);
  rim.scale.setScalar(1.1); bubble.add(rim); bubble.position.set(0, 0.005, -0.62); bubble.visible = false; gun.add(bubble);

  root.position.set(0.2, -0.2, -0.5); root.rotation.set(0.04, 0.0, 0); root.scale.setScalar(0.55);
  camera.add(root);

  let kick = 0, pop = 0;
  return {
    root,
    fire() { kick = 1; pop = 1; bubble.visible = true; },
    update(dt, t) {
      kick = Math.max(0, kick - dt * 7); pop = Math.max(0, pop - dt * 3.2);
      // Recul rebondissant (ressort amorti)
      const k = reduced ? kick * 0.4 : Math.sin(kick * Math.PI * 1.5) * kick;
      gun.position.set(0, (reduced ? 0 : Math.sin(t * 1.6) * 0.004) + k * 0.012, k * 0.1);
      gun.rotation.x = k * 0.3;
      tank.scale.setScalar(1 + (reduced ? 0 : Math.sin(t * 4) * 0.015) + kick * 0.12);
      if (pop > 0) {
        const s = 0.04 + (1 - pop) * 0.16; bubble.scale.setScalar(s);
        bubbleMat.opacity = pop * 0.45; bubbleRim.opacity = pop * 0.9;
      } else bubble.visible = false;
    },
    dispose() {
      camera.remove(root);
      bubbleGeo.dispose(); bubbleMat.dispose(); bubbleRim.dispose();
      kit.dispose();
    },
  };
}

