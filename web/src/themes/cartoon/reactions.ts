import * as THREE from "three";
import { CONFETTI_MAX, confettiCount } from "../combo";
import type { Kit } from "./kit";

const BUTTER = 0xfff0a0, CORAL = 0xff9a9a, MINT = 0x9be3c4, SKY = 0xa8d8ff, LAV = 0xcdb8ff, PINK = 0xffc2e2, CLOUD_LINE = 0x9a96d6;
const CONF_COLS = [BUTTER, CORAL, MINT, SKY, LAV, PINK].map(c => new THREE.Color(c));

export interface Reactions {
  onAnswer(correct: boolean, streak: number): void;
  update(dt: number): void;
  dispose(): void;
  debug(): { confetti: number; boing: boolean };
}

/** Confettis instanciés (bonne réponse, plus nombreux avec la série) et nuage « boing » (mauvaise), devant la caméra. */
export function createReactions(o: { parent: THREE.Object3D; camera: THREE.PerspectiveCamera; kit: Kit; low: boolean; reduced(): boolean }): Reactions {
  const { parent, camera, kit, low, reduced } = o;
  const NC = low ? CONFETTI_MAX.low : CONFETTI_MAX.high;
  const conf = new THREE.InstancedMesh(kit.geo(new THREE.BoxGeometry(0.22, 0.22, 0.04)), kit.basic(0xffffff, { side: THREE.DoubleSide }), NC);
  conf.frustumCulled = false; conf.count = 0; parent.add(kit.track(conf));
  const confP = Array.from({ length: NC }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, spin: 0, s: 1 }));
  const boing = new THREE.Group(); boing.visible = false; parent.add(kit.track(boing));
  for (const [bx, by, br] of [[-0.55, 0, 0.5], [0, 0.25, 0.7], [0.6, 0, 0.45]] as const) {
    const p = kit.prop(new THREE.IcosahedronGeometry(br, 2), 0xffffff, 0.08, CLOUD_LINE); p.position.set(bx, by, 0); boing.add(p);
  }
  let boingT = -1;
  const fwd = new THREE.Vector3(), dummy = new THREE.Object3D();
  const front = (d: number, out: THREE.Vector3) => out.copy(camera.position).add(fwd.set(0, 0, -1).applyQuaternion(camera.quaternion).multiplyScalar(d));

  return {
    onAnswer(correct, streak) {
      if (reduced()) return; // aucun mouvement décoratif
      if (correct) {
        const org = front(5.5, new THREE.Vector3()); org.y = camera.position.y - 0.4;
        const n = Math.min(NC, confettiCount(streak, low));
        for (let i = 0; i < n; i++) {
          const q = confP[i]!, a = Math.random() * Math.PI * 2, sp = 3 + Math.random() * 5;
          q.p.copy(org); q.v.set(Math.cos(a) * sp, 5 + Math.random() * 5, Math.sin(a) * sp * 0.6); q.life = 1.4 + Math.random() * 0.6; q.spin = 6 + Math.random() * 8; q.s = 0.7 + Math.random() * 0.8;
          conf.setColorAt(i, CONF_COLS[i % CONF_COLS.length]!);
        }
        conf.count = n; if (conf.instanceColor) conf.instanceColor.needsUpdate = true;
      } else { boingT = 0; boing.visible = true; }
    },
    update(dt) {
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
    },
    dispose() { conf.removeFromParent(); boing.removeFromParent(); },
    debug: () => ({ confetti: conf.count, boing: boing.visible }),
  };
}
