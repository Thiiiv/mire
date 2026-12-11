import type * as THREE from "three";
import { moveCircle, moveInRegion, type Aabb } from "./collision";
import { EYE_Y, VIEW_PITCH } from "./layout";
import { HALF_SIZE } from "./scene";

/** Point d'apparition : les panneaux sont disposés sur un arc centré ici (voir layout.ts). */
export const SPAWN_Z = 12;
const EYE_HEIGHT = EYE_Y;
const MARGIN = 0.8;
/** Regard légèrement vers le bas au départ : les panneaux se placent sous la boîte de question du HUD. */
const START_PITCH = VIEW_PITCH;

export interface MoveInput {
  /** Avant/arrière et gauche/droite dans [-1, 1]. */
  forward: number;
  strafe: number;
  sprint: boolean;
  jump: boolean;
}

/** Un pas par demi-période de `sin(bobT)`. */
export const stepsCrossed = (prev: number, next: number): number => next > prev ? Math.floor(next / Math.PI) - Math.floor(prev / Math.PI) : 0;
/** m/s : bobT avance encore quand la vitesse décroît vers 0, pas de tic en glissade. */
const STEP_MIN_SPEED = 1.5;

/** Zone jouable de l'arène (centre du joueur). */
export const ARENA_BOUNDS: Aabb = { minX: -HALF_SIZE + MARGIN, maxX: HALF_SIZE - MARGIN, minZ: -HALF_SIZE + MARGIN, maxZ: HALF_SIZE - MARGIN };

export class Player {
  x = 0; y = 0; z = SPAWN_Z;
  yaw = 0; pitch = 0;
  /**
   * Zone marchable (union de rectangles pour le centre), obstacles AABB et rayon du joueur : réglés par le mode
   * (arène : un rectangle ; labyrinthe : la salle + les couloirs des portes ouvertes).
   */
  walkable: readonly Aabb[] = [ARENA_BOUNDS];
  colliders: readonly Aabb[] = [];
  radius = 0;
  private vx = 0; private vz = 0; private vy = 0;
  private onGround = true;
  private bobT = 0;
  private steps = 0;

  reset(spawn: { x: number; z: number; yaw: number } = { x: 0, z: SPAWN_Z, yaw: 0 }) {
    this.x = spawn.x; this.y = 0; this.z = spawn.z;
    this.yaw = spawn.yaw; this.pitch = START_PITCH;
    this.vx = this.vz = this.vy = 0;
    this.onGround = true;
  }

  look(dYaw: number, dPitch: number) {
    this.yaw += dYaw;
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + dPitch));
  }

  /** Oriente la vue vers un point monde (hook de test + « viser » programmatique). */
  aimAt(px: number, py: number, pz: number) {
    const dx = px - this.x, dy = py - (this.y + EYE_HEIGHT), dz = pz - this.z;
    this.yaw = Math.atan2(-dx, -dz);
    this.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  }

  /** `active` = le joueur contrôle réellement (pointer lock ou tactile) ; sinon on gèle les déplacements. */
  update(dt: number, m: MoveInput, active: boolean) {
    if (active) {
      const speed = m.sprint ? 11 : 6;
      // Direction locale (x = droite, z = -avant) tournée par le yaw ; normalisée pour ne pas aller plus vite en diagonale.
      let dx = m.strafe, dz = -m.forward;
      const len = Math.hypot(dx, dz);
      if (len > 1) { dx /= len; dz /= len; }
      const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
      const tx = (dx * c + dz * s) * speed, tz = (-dx * s + dz * c) * speed;
      const k = Math.min(1, dt * 12);
      this.vx += (tx - this.vx) * k;
      this.vz += (tz - this.vz) * k;
      const w = this.walkable;
      const p = w.length === 1 ? moveCircle(this.x, this.z, this.vx * dt, this.vz * dt, this.radius, w[0]!, this.colliders)
        : moveInRegion(this.x, this.z, this.vx * dt, this.vz * dt, this.radius, w, this.colliders);
      this.x = p.x; this.z = p.z;
      if (m.jump && this.onGround) { this.vy = 7.5; this.onGround = false; }
    }
    this.vy -= 24 * dt;
    this.y += this.vy * dt;
    if (this.y <= 0) { this.y = 0; this.vy = 0; this.onGround = true; }
    const b0 = this.bobT;
    this.bobT += dt * 11 * Math.min(1, Math.hypot(this.vx, this.vz) / 6);
    if (this.onGround && Math.hypot(this.vx, this.vz) >= STEP_MIN_SPEED) this.steps += stepsCrossed(b0, this.bobT);
  }

  /** Pas faits depuis le dernier appel. */
  takeSteps(): number { const n = this.steps; this.steps = 0; return n; }

  applyTo(camera: THREE.PerspectiveCamera, reducedMotion: boolean) {
    const bob = this.onGround && !reducedMotion ? Math.sin(this.bobT) * Math.min(1, Math.hypot(this.vx, this.vz) / 6) * 0.05 : 0;
    camera.position.set(this.x, this.y + EYE_HEIGHT + bob, this.z);
    camera.rotation.set(this.pitch, this.yaw, 0);
  }
}
