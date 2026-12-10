import * as THREE from "three";
import type { WeaponHandle } from "../types";
import { horrorState } from "./state";
import { glowTexture, makeCanvas, matcapTexture } from "./textures";

/**
 * Arme : revolver d'enquêteur à sel consacré, torche tactique clipsée sous le canon
 * et jauge EMF à 5 LED sur le flanc (s'allume en cascade à chaque tir).
 * Matcap procédural : lisible dans la pénombre sans dépendre des lumières de la scène.
 */
export function createHorrorWeapon(camera: THREE.PerspectiveCamera): WeaponHandle {
  const calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const geos: THREE.BufferGeometry[] = [], mats: THREE.Material[] = [], texs: THREE.Texture[] = [];
  const G = <T extends THREE.BufferGeometry>(g: T): T => (geos.push(g), g);
  const M = <T extends THREE.Material>(m: T): T => (mats.push(m), m);

  const matcap = matcapTexture(); texs.push(matcap);
  const metal = (c: number): THREE.MeshMatcapMaterial => M(new THREE.MeshMatcapMaterial({ matcap, color: c, fog: false }));
  const steel = metal(0x7c838e), dark = metal(0x2a2d33), grip = metal(0x3a2616), brass = metal(0xb08a46);

  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Mesh => {
    const o = new THREE.Mesh(G(g), m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); body.add(o); return o;
  };
  // canon (pointe vers -Z)
  add(new THREE.CylinderGeometry(0.017, 0.019, 0.34, 12).rotateX(Math.PI / 2), steel, 0, 0.01, -0.2);
  add(new THREE.BoxGeometry(0.012, 0.012, 0.3), dark, 0, 0.03, -0.2); // rail
  add(new THREE.BoxGeometry(0.008, 0.016, 0.01), dark, 0, 0.042, -0.34); // guidon
  // carcasse
  add(new THREE.BoxGeometry(0.046, 0.075, 0.16), steel, 0, 0, 0.0);
  // barillet + alvéoles
  add(new THREE.CylinderGeometry(0.036, 0.036, 0.075, 12).rotateX(Math.PI / 2), steel, 0, 0.004, -0.045);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    add(new THREE.CylinderGeometry(0.0085, 0.0085, 0.077, 8).rotateX(Math.PI / 2), dark, Math.cos(a) * 0.027, 0.004 + Math.sin(a) * 0.027, -0.045);
  }
  // chien, pontet, crosse
  add(new THREE.BoxGeometry(0.012, 0.03, 0.02), dark, 0, 0.05, 0.085, -0.5);
  const guard = add(new THREE.TorusGeometry(0.026, 0.004, 6, 12, Math.PI), steel, 0, -0.035, 0.015, 0, 0, Math.PI); guard.rotation.y = Math.PI / 2; guard.rotation.z = Math.PI;
  add(new THREE.BoxGeometry(0.042, 0.115, 0.055), grip, 0, -0.085, 0.085, -0.32);
  add(new THREE.BoxGeometry(0.044, 0.01, 0.058), brass, 0, -0.145, 0.105, -0.32);
  // torche tactique clipsée sous le canon
  add(new THREE.CylinderGeometry(0.019, 0.019, 0.11, 12).rotateX(Math.PI / 2), dark, 0, -0.04, -0.2);
  add(new THREE.CylinderGeometry(0.024, 0.019, 0.02, 12).rotateX(Math.PI / 2), brass, 0, -0.04, -0.262);
  const lensMat = M(new THREE.MeshBasicMaterial({ color: 0xfff0c0, fog: false }));
  add(new THREE.CircleGeometry(0.02, 12), lensMat, 0, -0.04, -0.2735);
  // jauge EMF : 5 LED sur le flanc gauche
  const led: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < 5; i++) {
    const m = M(new THREE.MeshBasicMaterial({ color: 0x0f2418, fog: false })); led.push(m);
    add(new THREE.BoxGeometry(0.004, 0.009, 0.011), m, -0.0245, 0.022, -0.04 + i * 0.016);
  }
  const ledOn = [0x39ff8a, 0x39ff8a, 0xd6ff3a, 0xffa530, 0xff3b2a];
  const ledOff = 0x0f2418;

  // flash de bouche
  const flashTex = glowTexture("255,210,140"); texs.push(flashTex);
  const flashMat = M(new THREE.SpriteMaterial({ map: flashTex, color: 0xffd9a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false }));
  const flash = new THREE.Sprite(flashMat); flash.position.set(0, 0.01, -0.39); flash.scale.setScalar(0.2); body.add(flash);

  // détecteur EMF tenu à gauche : 5 LED + écran numérique qui réagit à la tension
  const emf = new THREE.Group(); 
  const [ec, eg] = makeCanvas(128, 48);
  const emfTex = new THREE.CanvasTexture(ec); texs.push(emfTex);
  const emfBody = new THREE.Mesh(G(new THREE.BoxGeometry(0.1, 0.17, 0.035)), metal(0x2c2f2a)); emf.add(emfBody);
  const emfScreen = new THREE.Mesh(G(new THREE.PlaneGeometry(0.074, 0.028)), M(new THREE.MeshBasicMaterial({ map: emfTex, fog: false }))); emfScreen.position.set(0, 0.055, 0.0185); emf.add(emfScreen);
  const emfLeds: THREE.MeshBasicMaterial[] = [];
  for (let i = 0; i < 5; i++) { const m = M(new THREE.MeshBasicMaterial({ color: 0x0f2418, fog: false })); emfLeds.push(m); const l = new THREE.Mesh(G(new THREE.BoxGeometry(0.014, 0.01, 0.006)), m); l.position.set(-0.032 + i * 0.016, 0.01, 0.019); emf.add(l); }
  const ant = new THREE.Mesh(G(new THREE.CylinderGeometry(0.003, 0.003, 0.09, 5)), dark); ant.position.set(0.035, 0.125, 0); ant.rotation.z = -0.15; emf.add(ant);
  emf.position.set(-0.17, -0.19, -0.34); emf.rotation.set(0.35, 0.45, 0.12); emf.scale.setScalar(1.15);
  root.add(emf);
  let emfShown = -1, emfT = 0;
  const drawEmf = (lvl: number, txt: string): void => {
    eg.fillStyle = "#07160d"; eg.fillRect(0, 0, 128, 48); eg.fillStyle = lvl >= 4 ? "#ff5a44" : lvl >= 3 ? "#ffb040" : "#58e08e";
    eg.font = "700 30px monospace"; eg.textAlign = "center"; eg.textBaseline = "middle"; eg.fillText(txt, 64, 26); emfTex.needsUpdate = true;
  };
  drawEmf(1, "EMF 0.2");

  root.position.set(0.14, -0.12, -0.36);
  root.rotation.set(0.02, 0.06, 0);
  root.scale.setScalar(0.68);
  camera.add(root);

  let recoil = 0, flashT = 0, ledT = 99, emfSpike = 0;
  return {
    root,
    fire() {
      recoil = calm ? 0.4 : 1; flashT = 0.06; ledT = 0; emfSpike = 0.6;
      flash.scale.setScalar(0.16 + Math.random() * 0.1);
    },
    update(dt, t) {
      recoil = Math.max(0, recoil - dt * 7);
      const kick = recoil * recoil;
      body.position.set(0, kick * 0.012, kick * 0.07);
      body.rotation.x = kick * 0.22;
      if (!calm) { root.position.y = -0.12 + Math.sin(t * 1.6) * 0.0018; root.position.x = 0.14 + Math.sin(t * 0.9) * 0.0012; }
      flashT = Math.max(0, flashT - dt);
      flashMat.opacity = flashT > 0 ? Math.min(1, flashT / 0.04) : 0;
      ledT += dt;
      // EMF : niveau = tension + pic au tir ; tremblement quand ça monte
      emfSpike = Math.max(0, emfSpike - dt * 1.5); emfT -= dt;
      const lvl = Math.max(1, Math.min(5, 1 + Math.round(horrorState.tension * 3.6 + emfSpike * 3)));
      for (let i = 0; i < 5; i++) emfLeds[i]!.color.setHex(i < lvl ? ledOn[i]! : ledOff);
      if (emfT <= 0) { emfT = 0.25; const v = (0.2 + horrorState.tension * 4.3 + emfSpike * 2 + Math.random() * 0.2 * (1 + horrorState.tension * 3)); if (!calm || emfShown < 0) { drawEmf(lvl, "EMF " + v.toFixed(1)); emfShown = lvl; } }
      if (!calm) { const tr = horrorState.tension * 0.0035; emf.position.x = -0.17 + Math.sin(t * 31) * tr; emf.position.y = -0.19 + Math.cos(t * 27) * tr + Math.sin(t * 1.3) * 0.002; }
      for (let i = 0; i < 5; i++) {
        const lit = ledT < 0.12 + i * 0.07 && ledT > i * 0.03;
        led[i]!.color.setHex(lit ? ledOn[i]! : ledOff);
      }
    },
    dispose() {
      camera.remove(root);
      geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose()); texs.forEach((t) => t.dispose());
    },
  };
}
