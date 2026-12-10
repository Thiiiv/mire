/** Banc d'essai du thème Horreur (hors périmètre moteur) : monde, tension, réponses, mode labyrinthe. Ouvrir /src/themes/horror/lab2.html?mode=world|maze */
import * as THREE from "three";
import { horror } from "./index";
import type { DoorState, TargetState } from "../types";

const q = new URLSearchParams(location.search);
const mode = q.get("mode") ?? "world", quality = (q.get("q") ?? "high") as "low" | "high", rm = q.get("rm") === "1";
const link = document.createElement("link"); link.rel = "stylesheet"; link.href = horror.fontsHref; document.head.append(link);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(innerWidth, innerHeight);
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 300); camera.rotation.order = "YXZ"; scene.add(camera);

interface Api { [k: string]: unknown }
const api: Api = { camera, renderer, scene };
(window as unknown as { __h: Api }).__h = api;
const clock = new THREE.Clock();
let yaw = 0, pitch = 0; const pos = new THREE.Vector3(0, 1.7, 9);
const keys: Record<string, boolean> = {};
addEventListener("keydown", (e) => (keys[e.code] = true)); addEventListener("keyup", (e) => (keys[e.code] = false));
let drag = false; addEventListener("pointerdown", () => (drag = true)); addEventListener("pointerup", () => (drag = false));
addEventListener("pointermove", (e) => { if (drag) { yaw -= e.movementX * 0.004; pitch = Math.max(-1.4, Math.min(1.4, pitch - e.movementY * 0.004)); } });
addEventListener("resize", () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
api.view = (x: number, z: number, y: number, p = 0, h = 1.7) => { pos.set(x, h, z); yaw = y; pitch = p; };

let tick: (dt: number, t: number) => void = () => undefined;
if (mode === "world") {
  const world = horror.buildWorld({ scene, camera, halfSize: 20, reducedMotion: rm, quality });
  const weapon = horror.createWeapon(camera);
  api.world = world; api.weapon = weapon; api.setTension = (t: number) => world.setTension?.(t); api.onAnswer = (c: boolean) => world.onAnswer?.(c);
  api.dispose = () => { weapon.dispose(); world.dispose(); };
  addEventListener("click", () => weapon.fire());
  tick = (dt, t) => { world.update(dt, t); weapon.update(dt, t); };
} else {
  const M = horror.maze, S = 512;
  const tx = (paint: (g: CanvasRenderingContext2D, s: number) => void, rx: number, ry: number): THREE.CanvasTexture => {
    const c = document.createElement("canvas"); c.width = c.height = S; paint(c.getContext("2d")!, S);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; return t;
  };
  scene.background = new THREE.Color(M.background); scene.fog = new THREE.Fog(M.fog.color, M.fog.near, M.fog.far);
  scene.add(new THREE.HemisphereLight(M.ambient.sky, M.ambient.ground, M.ambient.intensity));
  if (M.playerLight) { const l = new THREE.PointLight(M.playerLight.color, M.playerLight.intensity, M.playerLight.distance, 2); camera.add(l); }
  const W = 14, D = 12, Hh = 3.6;
  const room = new THREE.Group(); scene.add(room);
  const wall = new THREE.MeshStandardMaterial({ map: tx(M.paintWall, 3, 1) }), floor = new THREE.MeshStandardMaterial({ map: tx(M.paintFloor, 4, 3.4), roughness: 0.6 }), ceil = new THREE.MeshStandardMaterial({ map: tx(M.paintCeiling!, 4, 3.4) });
  const f = new THREE.Mesh(new THREE.PlaneGeometry(W, D), floor); f.rotation.x = -Math.PI / 2; room.add(f);
  const c = new THREE.Mesh(new THREE.PlaneGeometry(W, D), ceil); c.rotation.x = Math.PI / 2; c.position.y = Hh; room.add(c);
  for (const [x, z, ry, w] of [[0, -D / 2, 0, W], [0, D / 2, Math.PI, W], [-W / 2, 0, Math.PI / 2, D], [W / 2, 0, -Math.PI / 2, D]] as const) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, Hh), wall); m.position.set(x, Hh / 2, z); m.rotation.y = ry; room.add(m);
  }
  const states: DoorState[] = ["closed", "selected", "open-good", "open-bad", "dim"], tstates: TargetState[] = ["normal", "selected", "correct", "wrong", "dim"];
  states.forEach((st, i) => {
    const x = (i - 2) * 2.6, dw = 1.5, dh = 2.5;
    const dc = document.createElement("canvas"); dc.width = 256; dc.height = 426; M.paintDoor({ g: dc.getContext("2d")!, width: dc.width, height: dc.height, state: st });
    const dt = new THREE.CanvasTexture(dc); dt.colorSpace = THREE.SRGBColorSpace;
    const d = new THREE.Mesh(new THREE.PlaneGeometry(dw, dh), new THREE.MeshStandardMaterial({ map: dt, roughness: 0.8 })); d.position.set(x, dh / 2, -D / 2 + 0.03); room.add(d);
    const fm = new THREE.MeshStandardMaterial({ color: M.doorFrameColor, roughness: 1 });
    for (const dx of [-dw / 2 - 0.07, dw / 2 + 0.07]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, dh + 0.14, 0.12), fm); p.position.set(x + dx, dh / 2, -D / 2 + 0.05); room.add(p); }
    const p = new THREE.Mesh(new THREE.BoxGeometry(dw + 0.28, 0.14, 0.12), fm); p.position.set(x, dh + 0.07, -D / 2 + 0.05); room.add(p);
    const pc = document.createElement("canvas"); pc.width = 1024; pc.height = 512;
    const label = ["Loi de Poisson", "P(X = 2) vaut 0,2109 car loi binomiale B(4 ; 0,25)", "0,14", "Réponse fausse", "Écartée"][i]!;
    horror.paintTarget({ g: pc.getContext("2d")!, width: 1024, height: 512, label, letter: "ABCDE"[i]!, state: tstates[i]! });
    const pt = new THREE.CanvasTexture(pc); pt.colorSpace = THREE.SRGBColorSpace;
    const pm = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), new THREE.MeshBasicMaterial({ map: pt })); pm.position.set(x, dh + 0.7, -D / 2 + 0.05); room.add(pm);
  });
  M.decorateRoom?.(room, (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })(), { w: W, d: D, h: Hh });
  pos.set(0, 1.7, 4.5);
  api.dispose = () => undefined;
}
(function loop() {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  const f = (keys.KeyW || keys.KeyZ ? 1 : 0) - (keys.KeyS ? 1 : 0), r = (keys.KeyD ? 1 : 0) - (keys.KeyA || keys.KeyQ ? 1 : 0);
  pos.add(new THREE.Vector3(r, 0, -f).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiplyScalar(6 * dt));
  camera.position.copy(pos); camera.rotation.set(pitch, yaw, 0);
  tick(dt, t); renderer.render(scene, camera); requestAnimationFrame(loop);
})();
