import * as THREE from "three";
import type { Theme, WeaponHandle, WorldHandle } from "../themes/types";
import { fovForAspect } from "./layout";

/** Demi-côté de la salle jouable, passé aux thèmes (WorldCtx.halfSize). */
export const HALF_SIZE = 22;

export const isCoarsePointer = (): boolean => window.matchMedia?.("(pointer: coarse)").matches ?? false;
export const prefersReducedMotion = (): boolean => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

export type RenderMode = "full" | "menu" | "paused";

export interface Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly canvas: HTMLCanvasElement;
  readonly quality: "low" | "high";
  /** Ratio de pixels courant (résolution dynamique). */
  readonly pixelRatio: number;
  readonly theme: Theme;
  readonly weapon: WeaponHandle;
  /** Monde du thème (null tant qu'il est désactivé : mode Labyrinthe, qui construit le sien). */
  readonly world: WorldHandle | null;
  /**
   * Active/désactive le monde de l'arène du thème. Le désactiver le DISPOSE (ses lumières globales teinteraient le
   * labyrinthe et coûteraient des lumières inutiles) ; le réactiver le reconstruit.
   */
  setWorldEnabled(on: boolean): void;
  /** Remplace monde + arme par ceux du thème (dispose de l'ancien d'abord : aucune fuite entre deux thèmes). */
  setTheme(theme: Theme): void;
  /**
   * Cadence de rendu : « full » (jeu), « menu » (~30 images/s derrière un écran semi-opaque : menu, fin, chargement),
   * « paused » (scène figée : une seule image est rendue, puis plus rien jusqu'à la reprise).
   */
  setRenderMode(mode: RenderMode): void;
  /** Rappel appelé à chaque image avant le rendu (dt en secondes, plafonné). */
  onFrame(cb: (dt: number, elapsed: number) => void): void;
  /** Rappel après un redimensionnement (le jeu recalcule la disposition des panneaux). */
  onResize(cb: (aspect: number) => void): void;
  resize(): void;
  dispose(): void;
}

/** « low » sur mobile / écran tactile / petite fenêtre : moins de lumières, pas d'ombres, DPR plafonné à 1,5. */
export function detectQuality(): "low" | "high" {
  if (import.meta.env.DEV) { const q = new URLSearchParams(location.search).get("q"); if (q === "low" || q === "high") return q; } // banc de perf
  return isCoarsePointer() || Math.min(window.innerWidth, window.innerHeight) < 500 ? "low" : "high";
}

export function createStage(container: HTMLElement, initial: Theme): Stage {
  const quality = detectQuality();
  const dpr = window.devicePixelRatio || 1;
  const prMax = Math.min(dpr, quality === "low" ? 1.5 : 2);
  // MSAA coûteux et peu utile à haute densité de pixels (>= 1,75 : les marches d'escalier sont sous le pixel de l'œil).
  const renderer = new THREE.WebGLRenderer({ antialias: quality === "high" && dpr < 1.75, powerPreference: "high-performance" });
  const canvas = renderer.domElement;
  canvas.className = "stage-canvas";
  container.prepend(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 300);
  camera.rotation.order = "YXZ";
  scene.add(camera);

  let theme = initial;
  let world: WorldHandle | null = null;
  let weapon!: WeaponHandle;
  let worldOn = true;
  let reduced = prefersReducedMotion();
  const frameCbs: Array<(dt: number, t: number) => void> = [];
  const resizeCbs: Array<(aspect: number) => void> = [];

  const mount = () => {
    world = worldOn ? theme.buildWorld({ scene, camera, halfSize: HALF_SIZE, reducedMotion: reduced, quality }) : null;
    weapon = theme.createWeapon(camera);
  };
  const unmount = () => {
    weapon.dispose();
    world?.dispose();
    world = null;
    // Filet de sécurité : un thème qui oublie de réinitialiser ne doit pas teinter le suivant.
    scene.background = null;
    scene.fog = null;
    scene.environment = null;
  };
  const tMount = performance.now();
  mount();
  if (import.meta.env.DEV) (window as unknown as { __perfBuild?: number }).__perfBuild = performance.now() - tMount;

  // Résolution dynamique : le ratio de pixels descend si la cadence mesurée est basse, remonte avec hystérésis.
  let pixelRatio = prMax;
  const prMin = Math.min(prMax, 0.75);
  const setLite = () => { document.documentElement.dataset.perf = quality === "low" || pixelRatio < prMax * 0.85 ? "lite" : "full"; };
  const burn = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get("burn") ?? 0) : 0;
  let renderMode: RenderMode = "menu";
  let dirty = true;

  function resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    dirty = true;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h, false); // le CSS (100dvh) dimensionne le canvas ; on n'écrase pas son style
    camera.aspect = w / h;
    camera.fov = fovForAspect(camera.aspect);
    camera.updateProjectionMatrix();
    resizeCbs.forEach(cb => cb(camera.aspect));
  }
  // orientationchange : innerWidth/innerHeight ne sont à jour qu'après la transition ; on re-mesure donc deux fois.
  const onOrient = () => { resize(); setTimeout(resize, 250); };
  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", onOrient);

  // Si l'utilisateur change sa préférence de mouvement en cours de route, on reconstruit le monde.
  const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const onMotion = () => { reduced = prefersReducedMotion(); unmount(); mount(); dirty = true; };
  mq?.addEventListener("change", onMotion);

  // performance.now plutôt que THREE.Clock (déprécié).
  const t0 = performance.now();
  let last = t0, raf = 0, alive = true;
  // Mesure de cadence (hors images cachées / reprises d'onglet : dt brut > 0,2 s ignoré).
  let accT = 0, accN = 0, slowWin = 0, fastWin = 0, upBlock = 0, justUp = 0, backoff = 20, warmup = 2;
  const adapt = (raw: number) => {
    if (renderMode !== "full" || raw > 0.2 || document.hidden) return;
    if (warmup > 0) { warmup -= raw; return; }
    accT += raw; accN++;
    if (accT < 1) return;
    const avg = accT / accN;
    accT = accN = 0; upBlock = Math.max(0, upBlock - 1); justUp = Math.max(0, justUp - 1);
    if (avg > 1 / 42) { // < 42 images/s pendant 2 s d'affilée : on baisse la résolution
      fastWin = 0;
      if (++slowWin >= 2 && pixelRatio > prMin) {
        slowWin = 0; pixelRatio = Math.max(prMin, +(pixelRatio * 0.85).toFixed(2)); if (justUp > 0) backoff = Math.min(240, backoff * 2); upBlock = backoff; setLite(); resize(); warmup = 1;
      }
    } else if (avg < 1 / 55) { // largement à la cadence : on remonte lentement, avec retrait exponentiel si ça rechute
      slowWin = 0;
      if (++fastWin >= 10 && upBlock === 0 && pixelRatio < prMax) { fastWin = 0; pixelRatio = Math.min(prMax, +(pixelRatio * 1.1).toFixed(2)); justUp = 15; setLite(); resize(); warmup = 1; }
    } else { slowWin = fastWin = 0; }
  };
  const loop = () => {
    if (!alive) return;
    raf = requestAnimationFrame(loop);
    const now = performance.now();
    if (renderMode === "menu" && now - last < 31) return; // ~30 images/s derrière le menu
    const raw = (now - last) / 1000;
    const dt = Math.min(raw, 0.05), t = (now - t0) / 1000;
    last = now;
    adapt(raw);
    const bw = import.meta.env.DEV ? ((window as unknown as { __burn?: number }).__burn ?? burn) : 0;
    if (bw) for (const e = performance.now() + bw; performance.now() < e;); // banc : simule un appareil lent (?burn=ms)
    for (const cb of frameCbs) cb(dt, t);
    if (renderMode === "paused" && !dirty) return; // scène figée : rien à redessiner
    if (renderMode !== "paused") { world?.update(dt, t); weapon.update(dt, t); }
    dirty = false;
    if (import.meta.env.DEV) {
      // Banc de perf (jamais dans le bundle de production) : coût JS d'une image = début de boucle → fin de renderer.render.
      const hook = (window as unknown as { __perf?: { frame: number[]; update: number[]; heap: number[] } }).__perf;
      if (hook) {
        const t1 = performance.now();
        renderer.render(scene, camera);
        const t2 = performance.now();
        hook.update.push(t1 - now); hook.frame.push(t2 - now);
        hook.heap.push((performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0);
        return;
      }
    }
    renderer.render(scene, camera);
  };
  setLite();
  resize();
  loop();

  return {
    renderer, scene, camera, canvas, quality,
    get theme() { return theme; },
    get weapon() { return weapon; },
    get world() { return world; },
    get pixelRatio() { return pixelRatio; },
    setWorldEnabled(on) {
      if (on === worldOn) return;
      worldOn = on; dirty = true;
      if (on) world = theme.buildWorld({ scene, camera, halfSize: HALF_SIZE, reducedMotion: reduced, quality });
      else {
        world?.dispose();
        world = null;
        scene.background = null; scene.fog = null; scene.environment = null;
      }
    },
    setTheme(next) { unmount(); theme = next; mount(); dirty = true; },
    setRenderMode(mode) { if (mode !== renderMode) { renderMode = mode; dirty = true; warmup = Math.max(warmup, 0.5); accT = accN = 0; last = performance.now(); } },
    onFrame: cb => { frameCbs.push(cb); },
    onResize: cb => { resizeCbs.push(cb); },
    resize,
    dispose() {
      alive = false;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("orientationchange", onOrient);
      mq?.removeEventListener("change", onMotion);
      unmount();
      renderer.dispose();
      canvas.remove();
    },
  };
}
