import * as THREE from "three";
import { ARENA_BOUNDS } from "../player";
import { TargetSet, type Target } from "../targets";
import type { PickResult, Round, RoundHost, RoundInit } from "./types";

/** Round « Arène » : les panneaux-réponses flottent en arc devant le joueur (aussi utilisé par Contre-la-montre). */
export class ArenaRound implements Round {
  readonly autopilot = false;
  private targets: TargetSet;

  constructor(private host: RoundHost, init: RoundInit) {
    this.targets = new TargetSet({
      scene: host.stage.scene, theme: host.stage.theme, labels: init.labels, withValidate: init.multi,
      aspect: host.stage.camera.aspect, quality: host.stage.quality,
    });
  }

  placePlayer() {
    const p = this.host.player;
    p.walkable = [ARENA_BOUNDS]; p.colliders = []; p.radius = 0;
    p.reset();
  }

  private option(i: number): Target | undefined { return this.targets.targets.find(t => t.kind === "option" && t.index === i); }

  raycast(ray: THREE.Raycaster): PickResult | null {
    const hit = this.targets.pick(ray);
    return hit ? { kind: hit.target.kind, index: hit.target.index, point: hit.point } : null;
  }

  onHit(hit: PickResult) {
    const t = hit.kind === "validate" ? this.targets.targets.find(x => x.kind === "validate") : this.option(hit.index);
    if (t) t.hitT = 0.25;
  }

  setSelection(selected: ReadonlySet<number>) {
    for (const t of this.targets.targets) if (t.kind === "option") this.targets.setState(t, selected.has(t.index) ? "selected" : "normal");
    this.targets.setValidateEnabled(selected.size > 0);
  }

  showResult(chosen: ReadonlySet<number>, correct: ReadonlySet<number>) {
    for (const t of this.targets.targets) {
      if (t.kind !== "option") this.targets.setState(t, "dim");
      else this.targets.setState(t, correct.has(t.index) ? "correct" : chosen.has(t.index) ? "wrong" : "dim");
    }
  }

  update(dt: number) { this.targets.update(dt, !this.host.reduced()); }
  leave(done: () => void) { done(); }
  relayout(aspect: number) { this.targets.relayout(aspect); }
  repaint() { this.targets.repaintAll(); }
  setTension() { /* le monde du thème réagit déjà via WorldHandle.setTension */ }

  aimPoint(kind: "option" | "validate", index: number): THREE.Vector3 | null {
    const t = kind === "validate" ? this.targets.targets.find(x => x.kind === "validate") : this.option(index);
    return t ? t.mesh.position.clone() : null;
  }

  debugInfo() {
    return {
      kind: "arena",
      panels: this.targets.targets.map(t => ({ kind: t.kind, index: t.index, chars: [...t.label].length, canvas: [t.canvas.width, t.canvas.height], state: t.state })),
    };
  }

  /** Accès direct aux panneaux (hook de test : projection écran des coins). */
  get targetList(): readonly Target[] { return this.targets.targets; }

  dispose() { this.targets.dispose(); }
}
