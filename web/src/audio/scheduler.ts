/**
 * Planificateur à lookahead (technique « A Tale of Two Clocks ») : un timer JS grossier (setInterval) planifie
 * les événements un peu à l'avance sur l'horloge audio, seule horloge précise. Indépendant de WebAudio.
 */
export interface SchedulerOptions {
  /** Horloge audio (ctx.currentTime). Figée tant que le contexte est suspendu : le planificateur attend alors. */
  now: () => number;
  /** Combien de secondes planifier à l'avance. */
  lookahead: number;
  /** Période du timer JS (ms). */
  intervalMs: number;
  /**
   * Planifie un pas à `time`. `late` = le pas est déjà dépassé (onglet gelé) : mettre l'état à jour sans produire de son.
   * Renvoie la durée en secondes jusqu'au pas suivant (> 0).
   */
  step: (time: number, index: number, late: boolean) => number;
  /** Appelé à chaque tick avant la planification (automations continues). */
  onTick?: (now: number) => void;
  /** Mode manuel (rendu hors-ligne, tests) : aucun timer, l'appelant pilote advanceTo(). */
  manual?: boolean;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (h: unknown) => void;
}

export class LookaheadScheduler {
  nextTime = 0;
  index = 0;
  private timer: unknown = null;
  private running = false;
  constructor(private readonly o: SchedulerOptions) {}

  get isRunning(): boolean { return this.running; }

  /** Démarre : premier pas à `at` (défaut : maintenant). */
  start(at?: number): void {
    if (this.running) return;
    this.running = true;
    this.nextTime = at ?? this.o.now();
    this.index = 0;
    this.tick();
    const set = this.o.setTimer ?? ((fn, ms) => setInterval(fn, ms));
    if (this.running && !this.o.manual) this.timer = set(() => this.tick(), this.o.intervalMs);
  }

  stop(): void {
    this.running = false;
    if (this.timer !== null) { (this.o.clearTimer ?? ((h) => clearInterval(h as ReturnType<typeof setInterval>)))(this.timer); this.timer = null; }
  }

  tick(): void {
    if (!this.running) return;
    this.advanceTo(this.o.now());
  }

  /** Planifie tout ce qui tombe avant `now + lookahead`. Utilisable en mode manuel (rendu hors-ligne). */
  advanceTo(now: number): void {
    this.o.onTick?.(now);
    const horizon = now + this.o.lookahead;
    let guard = 0;
    while (this.running && this.nextTime < horizon && guard++ < 4096) {
      const late = this.nextTime < now - 0.05;
      const dur = this.o.step(this.nextTime, this.index++, late);
      this.nextTime += Number.isFinite(dur) && dur > 0.001 ? dur : 0.001;
    }
  }
}
