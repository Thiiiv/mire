import { isCoarsePointer } from "./scene";
import type { MoveInput } from "./player";

export interface InputCallbacks {
  /** Tir (clic en pointer lock, bouton TIR tactile). Le jeu décide ce que ça fait selon la phase. */
  fire(): void;
  /** Touche E / bouton VALIDER. */
  validate(): void;
  /** Espace / Entrée : passer à la question suivante pendant le feedback. */
  advance(): void;
  /** Le pointer lock vient d'être perdu (Échap, alt-tab…) : le jeu met en pause. */
  lockLost(): void;
  /** Clic sur le canvas hors pointer lock (desktop) : le jeu décide de reprendre. */
  canvasClick(): void;
}

const MOUSE_SENS = 0.0022;
const TOUCH_SENS = 0.0048;
const STICK_RADIUS = 52;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text) e.textContent = text;
  return e;
}

/**
 * Entrées desktop (pointer lock + clavier ZQSD/WASD/flèches) et tactiles (joystick, zone de visée, TIR, VALIDER).
 * Les contrôles tactiles n'utilisent JAMAIS le pointer lock (indisponible/instable sur mobile).
 */
export class Input {
  touch = isCoarsePointer();
  readonly touchRoot = el("div", "touch-controls");
  private readonly validateBtn = el("button", "touch-validate", "VALIDER");
  private readonly fireBtn = el("button", "touch-fire", "TIR");
  private readonly stickEl = el("div", "touch-stick");
  private readonly knob = el("div", "touch-stick__knob");
  private readonly lookEl = el("div", "touch-look");
  private keys = new Set<string>();
  private stick = { x: 0, y: 0 };
  private lookDX = 0;
  private lookDY = 0;
  private cleanups: Array<() => void> = [];
  private playing = false;

  constructor(private canvas: HTMLCanvasElement, host: HTMLElement, private cb: InputCallbacks) {
    this.buildTouchUi(host);
    this.bindDesktop();
    this.applyTouchClass();
    // Premier touchstart => appareil tactile même si (pointer: coarse) est faux (hybrides, émulation).
    this.on(window, "touchstart", () => { if (!this.touch) { this.touch = true; this.applyTouchClass(); this.syncVisibility(); } }, { passive: true, once: true });
  }

  private on<T extends EventTarget>(t: T, type: string, fn: (e: never) => void, opts?: AddEventListenerOptions) {
    t.addEventListener(type, fn as EventListener, opts);
    this.cleanups.push(() => t.removeEventListener(type, fn as EventListener, opts));
  }

  private applyTouchClass() { document.documentElement.classList.toggle("is-touch", this.touch); }

  get locked(): boolean { return document.pointerLockElement === this.canvas; }
  /** Le joueur peut-il se déplacer/viser ? (verrou souris, ou mode tactile). */
  get controlling(): boolean { return this.touch || this.locked; }

  requestLock() {
    if (this.touch || this.locked) return;
    // Peut rejeter si le navigateur refuse (pas de geste, ou quitté trop vite) : le jeu reste en pause, rien à faire.
    const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
    p?.catch?.(() => {});
  }
  exitLock() { if (this.locked) document.exitPointerLock(); }

  /** Afficher les contrôles tactiles seulement pendant une partie. */
  setPlaying(playing: boolean) { this.playing = playing; this.syncVisibility(); }
  setValidateVisible(v: boolean) { this.validateBtn.hidden = !v; }
  /** Bouton TIR tactile : masqué dans les modes sans arme (le joystick et la zone de visée restent). */
  setFireVisible(v: boolean) { this.fireBtn.hidden = !v; }
  private syncVisibility() { this.touchRoot.hidden = !(this.touch && this.playing); }

  /** Lecture des entrées de l'image courante ; consomme les deltas de visée. */
  /** Objet réutilisé à chaque image (zéro allocation) : l'appelant ne doit pas le conserver. */
  private readonly polled = { move: { forward: 0, strafe: 0, sprint: false, jump: false } as MoveInput, lookX: 0, lookY: 0 };

  poll(): { move: MoveInput; lookX: number; lookY: number } {
    const k = this.keys;
    const kf = (k.has("KeyW") || k.has("KeyZ") || k.has("ArrowUp") ? 1 : 0) - (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0);
    const ks = (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) - (k.has("KeyA") || k.has("KeyQ") || k.has("ArrowLeft") ? 1 : 0);
    const out = this.polled, mv = out.move;
    mv.forward = Math.max(-1, Math.min(1, kf + this.stick.y));
    mv.strafe = Math.max(-1, Math.min(1, ks + this.stick.x));
    mv.sprint = k.has("ShiftLeft") || k.has("ShiftRight") || Math.hypot(this.stick.x, this.stick.y) > 0.95;
    mv.jump = k.has("Space");
    out.lookX = this.lookDX; out.lookY = this.lookDY;
    this.lookDX = 0; this.lookDY = 0;
    return out;
  }

  releaseAll() { this.keys.clear(); this.stick = { x: 0, y: 0 }; this.knob.style.transform = ""; }

  private bindDesktop() {
    this.on(window, "keydown", (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
      this.keys.add(e.code);
      if (!this.playing) return;
      if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
      if (e.repeat) return;
      if (e.code === "KeyE") this.cb.validate();
      if (e.code === "Space" || e.code === "Enter") this.cb.advance();
    });
    this.on(window, "keyup", (e: KeyboardEvent) => { this.keys.delete(e.code); });
    this.on(window, "blur", () => this.releaseAll());
    this.on(document, "mousemove", (e: MouseEvent) => {
      if (!this.locked) return;
      this.lookDX += e.movementX * MOUSE_SENS;
      this.lookDY += e.movementY * MOUSE_SENS;
    });
    this.on(document, "mousedown", (e: MouseEvent) => { if (this.locked && e.button === 0) this.cb.fire(); });
    this.on(this.canvas, "click", () => { if (!this.touch && !this.locked && this.playing) this.cb.canvasClick(); });
    this.on(document, "pointerlockchange", () => { if (!this.locked) { this.releaseAll(); this.cb.lockLost(); } });
  }

  private buildTouchUi(host: HTMLElement) {
    this.touchRoot.hidden = true;
    this.validateBtn.hidden = true;
    this.validateBtn.type = this.fireBtn.type = "button";
    this.validateBtn.setAttribute("aria-label", "Valider la sélection");
    this.fireBtn.setAttribute("aria-label", "Tirer");
    this.stickEl.append(this.knob);
    this.touchRoot.append(this.lookEl, this.stickEl, this.fireBtn, this.validateBtn);
    host.append(this.touchRoot);

    // Joystick : on suit le doigt qui l'a touché (pointerId) et on borne le manche à un cercle.
    let stickId: number | null = null, ox = 0, oy = 0;
    const setStick = (e: PointerEvent) => {
      let dx = e.clientX - ox, dy = e.clientY - oy;
      const len = Math.hypot(dx, dy);
      if (len > STICK_RADIUS) { dx = (dx / len) * STICK_RADIUS; dy = (dy / len) * STICK_RADIUS; }
      this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.stick = { x: dx / STICK_RADIUS, y: -dy / STICK_RADIUS };
    };
    this.on(this.stickEl, "pointerdown", (e: PointerEvent) => {
      if (stickId !== null) return;
      e.preventDefault();
      stickId = e.pointerId;
      this.stickEl.setPointerCapture(e.pointerId);
      const r = this.stickEl.getBoundingClientRect();
      ox = r.left + r.width / 2; oy = r.top + r.height / 2;
      setStick(e);
    });
    this.on(this.stickEl, "pointermove", (e: PointerEvent) => { if (e.pointerId === stickId) setStick(e); });
    const endStick = (e: PointerEvent) => {
      if (e.pointerId !== stickId) return;
      stickId = null; this.stick = { x: 0, y: 0 }; this.knob.style.transform = "";
    };
    this.on(this.stickEl, "pointerup", endStick);
    this.on(this.stickEl, "pointercancel", endStick);

    // Zone de visée : glisser = tourner la tête.
    let lookId: number | null = null, lx = 0, ly = 0;
    this.on(this.lookEl, "pointerdown", (e: PointerEvent) => {
      if (lookId !== null) return;
      e.preventDefault();
      lookId = e.pointerId; lx = e.clientX; ly = e.clientY;
      this.lookEl.setPointerCapture(e.pointerId);
    });
    this.on(this.lookEl, "pointermove", (e: PointerEvent) => {
      if (e.pointerId !== lookId) return;
      // Même convention que la souris : glisser à droite/bas => regarder à droite/bas (le jeu inverse le signe pour player.look).
      this.lookDX += (e.clientX - lx) * TOUCH_SENS;
      this.lookDY += (e.clientY - ly) * TOUCH_SENS;
      lx = e.clientX; ly = e.clientY;
    });
    const endLook = (e: PointerEvent) => { if (e.pointerId === lookId) lookId = null; };
    this.on(this.lookEl, "pointerup", endLook);
    this.on(this.lookEl, "pointercancel", endLook);

    // pointerdown (pas click) : réaction immédiate, sans le délai de 300 ms.
    this.on(this.fireBtn, "pointerdown", (e: PointerEvent) => { e.preventDefault(); this.cb.fire(); });
    this.on(this.validateBtn, "pointerdown", (e: PointerEvent) => { e.preventDefault(); this.cb.validate(); });
  }

  dispose() {
    this.cleanups.forEach(f => f());
    this.cleanups = [];
    this.touchRoot.remove();
    this.exitLock();
  }
}
