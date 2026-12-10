import * as THREE from "three";
import { eyesTexture, presenceTexture } from "./art";

/**
 * Présences : silhouettes qui n'existent qu'à la périphérie du regard. Elles se replacent uniquement hors champ
 * (jamais sous les yeux du joueur), se rapprochent quand la tension monte, et s'évanouissent dès qu'on les fixe.
 * Aucune n'approche à moins de ~5,5 m : l'angoisse vient de l'attente, pas d'un jumpscare.
 */
export interface PresenceEnv {
  root: THREE.Group;
  camera: THREE.PerspectiveCamera;
  geo: <T extends THREE.BufferGeometry>(g: T) => T;
  mat: <T extends THREE.Material>(m: T) => T;
  tex: <T extends THREE.Texture>(t: T) => T;
  r: () => number;
  /** Demi-côté de la salle (les présences y restent). */
  limit: number;
  low: boolean; reducedMotion: boolean;
}
export interface Presences {
  update(dt: number, tens: number, relief: number, fwd: THREE.Vector3): void;
  /** Fait surgir une présence dans le champ périphérique (mauvaise réponse). */
  appear(): void;
  /** Les présences s'effacent et se tiennent à distance un moment (bonne réponse). */
  retreat(): void;
}

const KINDS = ["maigre", "dame", "enfant"] as const;
const PLANE_H = 2.75, TEX_H = 640;
const EYE_Y_PX = { maigre: 70, dame: 72, enfant: 300 } as const;

export function createPresences(e: PresenceEnv): Presences {
  const { root, camera, geo, mat, tex, r, limit, low, reducedMotion } = e;
  const texByKind = KINDS.map((k) => tex(presenceTexture(k)));
  const planeGeo = geo(new THREE.PlaneGeometry(PLANE_H * 0.4, PLANE_H));
  const eyeTex = tex(eyesTexture());
  const N = low ? 2 : 3;
  type P = { m: THREE.Mesh; mm: THREE.MeshBasicMaterial; eyes: THREE.Sprite; em: THREE.SpriteMaterial; op: number; timer: number; forced: number; kind: number };
  const ps: P[] = [];
  for (let i = 0; i < N; i++) {
    const mm = mat(new THREE.MeshBasicMaterial({ map: texByKind[0]!, transparent: true, opacity: 0, depthWrite: false, color: 0xd8e2f2 }));
    const m = new THREE.Mesh(planeGeo, mm); m.visible = false;
    const em = mat(new THREE.SpriteMaterial({ map: eyeTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false }));
    const eyes = new THREE.Sprite(em); eyes.scale.set(0.44, 0.22, 1); m.add(eyes);
    root.add(m); ps.push({ m, mm, eyes, em, op: 0, timer: 4 + r() * 8 + i * 4, forced: 0, kind: 0 });
  }
  const setKind = (p: P, k: number): void => {
    p.kind = k; p.mm.map = texByKind[k]!; p.mm.needsUpdate = true;
    const scale = k === 2 ? 1 : 1; p.m.scale.setScalar(scale);
    p.eyes.position.set(0, (0.5 - EYE_Y_PX[KINDS[k]!] / TEX_H) * PLANE_H, 0.02);
    p.eyes.position.y -= 0.02; // les yeux sont dans la tête inclinée
  };
  ps.forEach((p, i) => setKind(p, i % 3));

  const dirH = new THREE.Vector3(), tmp = new THREE.Vector3();
  let hold = 0, placed = false;

  /** Place p à `dist` mètres de la caméra, à `ang` radians du regard (horizontal), borné à la salle. */
  const place = (p: P, ang: number, dist: number): void => {
    dirH.copy(camera.getWorldDirection(tmp)); dirH.y = 0; if (dirH.lengthSq() < 1e-4) dirH.set(0, 0, -1); dirH.normalize();
    const c = Math.cos(ang), s = Math.sin(ang), x = dirH.x * c - dirH.z * s, z = dirH.x * s + dirH.z * c;
    let px = camera.position.x + x * dist, pz = camera.position.z + z * dist;
    px = Math.max(-limit, Math.min(limit, px)); pz = Math.max(-limit, Math.min(limit, pz));
    p.m.position.set(px, PLANE_H / 2, pz);
  };

  return {
    appear() {
      const p = ps.slice().sort((a, b) => a.op - b.op)[0]!;
      setKind(p, Math.floor(r() * 3));
      place(p, (r() < 0.5 ? -1 : 1) * (0.7 + r() * 0.25), 8 + r() * 3);
      p.forced = 3; p.op = 0; hold = 0;
    },
    retreat() { hold = 4; ps.forEach((p) => { p.timer = Math.max(p.timer, 7 + r() * 5); p.forced = 0; }); },
    update(dt, tens, relief, fwd) {
      const tm = Math.max(0, Math.min(1, tens - relief));
      if (!placed) { placed = true; ps.forEach((p, i) => place(p, (i % 2 ? -1 : 1) * (1.7 + r() * 1.2), 22 + i * 3)); }
      hold = Math.max(0, hold - dt);
      const active = low ? (tm > 0.3 ? 2 : 1) : 1 + (tm > 0.35 ? 1 : 0) + (tm > 0.7 ? 1 : 0);
      ps.forEach((p, i) => {
        const on = i < active || p.forced > 0;
        p.forced = Math.max(0, p.forced - dt);
        // direction horizontale vers la présence
        tmp.copy(p.m.position).sub(camera.position); tmp.y = 0; const dist = tmp.length() || 1; tmp.divideScalar(dist);
        const fh = Math.hypot(fwd.x, fwd.z) || 1, dot = (fwd.x * tmp.x + fwd.z * tmp.z) / fh;
        // visible en périphérie, s'efface quand on la fixe
        const peri = THREE.MathUtils.smoothstep(dot, 0.2, 0.48) * (1 - THREE.MathUtils.smoothstep(dot, 0.84, 0.94));
        const target = on && hold <= 0 ? 0.88 * peri : 0;
        const k = target < p.op ? (dot > 0.84 ? 9 : 3) : (reducedMotion ? 6 : 1.6);
        p.op += (target - p.op) * Math.min(1, dt * k);
        if (p.op < 0.004) p.op = 0;
        // replacement uniquement hors champ
        if (p.op === 0 && p.forced <= 0 && dot < 0.05) {
          p.timer -= dt * (on ? 1 : 0);
          if (p.timer <= 0 && on && hold <= 0) {
            setKind(p, Math.floor(r() * 3));
            const behind = tm > 0.7 && r() < 0.5;
            const ang = (r() < 0.5 ? -1 : 1) * (behind ? 2.7 + r() * 0.44 : 1.65 + r() * 1.0);
            place(p, ang, (24 - 17.5 * tm) * (0.85 + r() * 0.3));
            p.timer = (16 - 11 * tm) * (0.7 + r() * 0.6);
          }
        }
        // billboard vertical + léger tremblement de présence
        p.m.rotation.y = Math.atan2(camera.position.x - p.m.position.x, camera.position.z - p.m.position.z);
        p.m.visible = p.op > 0;
        p.mm.opacity = p.op;
        p.em.opacity = Math.min(1, p.op * 1.25) * (p.kind === 1 ? 0 : 1);
      });
    },
  };
}
