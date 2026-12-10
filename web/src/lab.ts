/**
 * Banc d'essai de thème : monte le monde + l'arme + des panneaux d'exemple (textes courts, longs, très longs)
 * sans dépendre du moteur de jeu. Ouvrir http://localhost:5173/lab.html?theme=horror
 */
import * as THREE from "three";
import { THEMES, THEME_IDS, DEFAULT_THEME, type ThemeId } from "./themes";
import type { TargetState } from "./themes/types";

const params = new URLSearchParams(location.search);
const id = (params.get("theme") as ThemeId) || DEFAULT_THEME;
if (!THEMES[id]) throw new Error("thème inconnu");
const theme = THEMES[id];
document.documentElement.dataset.theme = id;
if (theme.fontsHref) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = theme.fontsHref; document.head.append(l); }

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight);
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, .05, 300); camera.rotation.order = "YXZ"; scene.add(camera);
const world = theme.buildWorld({ scene, camera, halfSize: 20, reducedMotion: false, quality: innerWidth < 800 ? "low" : "high" });
const weapon = theme.createWeapon(camera);

const SAMPLES = [
  "0,14",
  "Loi de Poisson",
  "P(X = 2) vaut 0,2109 car il s'agit d'une loi binomiale B(4 ; 0,25)",
  "La probabilité que H0 soit vraie sachant que l'on a rejeté l'hypothèse nulle au seuil de 5 % sur un échantillon de taille 36",
  "Une réponse volontairement absurde de très longue taille ".repeat(5) + "Supercalifragilisticexpialidocious_Pneumonoultramicroscopicsilicovolcanoconiosis",
];
const textures: THREE.CanvasTexture[] = [];
function paintAll(state: TargetState) {
  SAMPLES.forEach((label, i) => {
    const t = textures[i]!, c = t.image as HTMLCanvasElement;
    theme.paintTarget({ g: c.getContext("2d")!, width: c.width, height: c.height, label, letter: "ABCDE"[i]!, state });
    t.needsUpdate = true;
  });
}
SAMPLES.forEach((_, i) => {
  const c = document.createElement("canvas"); c.width = 1024; c.height = 512;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; textures.push(tex);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.2), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  const a = (i - 2) * .5; m.position.set(Math.sin(a) * 12, 3.3, -Math.cos(a) * 12); m.lookAt(0, 3.3, 0); scene.add(m);
});
paintAll("normal");
document.fonts?.load(`40px ${theme.canvasFont}`).then(() => paintAll("normal"));
addEventListener("keydown", e => {
  const s = (["normal", "selected", "correct", "wrong", "dim"] as TargetState[])[+e.key - 1]; if (s) paintAll(s);
  if (e.code === "KeyT") { const n = THEME_IDS[(THEME_IDS.indexOf(id) + 1) % THEME_IDS.length]!; location.search = "?theme=" + n; }
});

let yaw = 0, pitch = 0; const pos = new THREE.Vector3(0, 1.7, 9); const keys: Record<string, boolean> = {};
addEventListener("keydown", e => keys[e.code] = true); addEventListener("keyup", e => keys[e.code] = false);
let drag = false; addEventListener("pointerdown", () => drag = true); addEventListener("pointerup", () => drag = false);
addEventListener("pointermove", e => { if (!drag) return; yaw -= e.movementX * .004; pitch = Math.max(-1.4, Math.min(1.4, pitch - e.movementY * .004)); });
addEventListener("click", () => weapon.fire());
addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
const clock = new THREE.Clock();
(function loop() {
  const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime;
  const f = (keys.KeyW || keys.KeyZ ? 1 : 0) - (keys.KeyS ? 1 : 0), r = (keys.KeyD ? 1 : 0) - (keys.KeyA || keys.KeyQ ? 1 : 0), sp = keys.ShiftLeft ? 12 : 6;
  const d = new THREE.Vector3(r, 0, -f).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiplyScalar(sp * dt); pos.add(d);
  pos.x = Math.max(-19, Math.min(19, pos.x)); pos.z = Math.max(-19, Math.min(19, pos.z));
  camera.position.copy(pos); camera.rotation.set(pitch, yaw, 0);
  world.update(dt, t); weapon.update(dt, t); renderer.render(scene, camera); requestAnimationFrame(loop);
})();
