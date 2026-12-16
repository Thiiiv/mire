import * as THREE from "three";
import type { CheckResult, QuestionDTO } from "@mire/shared";
import { ApiClientError, type ApiClient } from "../api/client";
import type { Sfx, Theme } from "../themes/types";
import { getAudio } from "./audio";
import { Effects } from "./effects";
import type { Hud } from "./hud";
import type { Input } from "./input";
import { ArenaRound } from "./modes/arenaRound";
import { MODES, type ModeDef, type Round, type RoundHost } from "./modes";
import { roomSeed } from "./modes/mazeGen";
import { wallImageAllowed } from "./modes/mazeTextures";
import { paintMode } from "../themes/paintMode";
import { createWalk, enterDoor, multiHint, type WalkState } from "./modes/mazeLogic";
import { EYE_Y } from "./layout";
import { ARENA_BOUNDS, Player, SPAWN_Z } from "./player";
import { prefersReducedMotion, type Stage } from "./scene";
import type { MenuSettings, Screens } from "./screens";
import { baseGain, walkGain } from "./scoring";
import { panFromCameraSpace } from "../themes/combo";
import { tensionFor } from "./tension";
import { questionTimeSeconds, timeBonus } from "./timing";

/**
 * Machine d'états : menu → loading → ask → (checking →) feedback → transition → ask … → end.
 * `error` = échec réseau d'un check ; `transition` = animation de sortie de la salle (labyrinthe).
 */
export type Phase = "menu" | "loading" | "ask" | "checking" | "feedback" | "transition" | "error" | "end";

const FIRE_COOLDOWN_MS = 140;
const MAX_REVIEW = 50;
const LETTERS = "ABCDEFGHIJKL";

export interface GameDeps { stage: Stage; screens: Screens; hud: Hud; input: Input; api: ApiClient }

interface PendingCheck { q: QuestionDTO; ids: number[]; timedOut: boolean }

/** Labyrinthe : état d'une question (règles pures dans modes/mazeLogic.ts). `truth` = bonnes réponses, connues par `check`. */
interface WalkSession { state: WalkState; truth: Set<number> | null; explanation: string | null; busy: boolean; pending: number | null }

/**
 * Orchestre une partie. Aucune connaissance d'un thème précis (tout passe par `stage.theme`) ni d'un mode précis
 * (tout passe par `Round`, cf. modes/types.ts). Les bonnes réponses ne sont connues QU'APRÈS l'appel `check`.
 */
export class Game {
  phase: Phase = "menu";
  paused = false;
  private readonly stage: Stage;
  private readonly screens: Screens;
  private readonly hud: Hud;
  private readonly input: Input;
  private readonly api: ApiClient;
  private readonly player = new Player();
  private readonly effects: Effects;
  private readonly ray = new THREE.Raycaster();
  private readonly host: RoundHost;
  private sfx: Sfx;
  private round: Round | null = null;
  private mode: ModeDef = MODES.arena;
  private reduced = prefersReducedMotion();
  private deck: QuestionDTO[] = [];
  private qi = 0;
  private selected = new Set<number>();
  private score = 0;
  private streak = 0;
  private bestStreak = 0;
  private lives = 0;
  private maxLives = 0;
  private right = 0;
  private asked = 0;
  private review: string[] = [];
  private lastSettings: MenuSettings | null = null;
  private pendingCheck: PendingCheck | null = null;
  private lastShot = 0;
  private idleYaw = 0;
  private gameSeed = 0;
  private volume = 0.7;
  private tension = 0;
  /** Contre-la-montre : durée allouée, temps restant, et temps restant au moment de la réponse (pour le bonus). */
  private timeTotal = 0;
  private timeLeft = 0;
  private submitLeft = 0;
  private walk: WalkSession | null = null;
  /** Hook de test : simule le pointer lock (non obtenable par automatisation). */
  debugControl = false;
  /** Hook de test : marche vers ce point (touches « avant » simulées) jusqu'au contact avec une porte. */
  private debugWalkTo: THREE.Vector3 | null = null;

  constructor(d: GameDeps) {
    ({ stage: this.stage, screens: this.screens, hud: this.hud, input: this.input, api: this.api } = d);
    this.effects = new Effects(this.stage.scene, this.stage.theme.particleColors, this.stage.theme.tracerColor, this.reduced);
    this.sfx = this.stage.theme.createSfx(getAudio);
    this.host = { stage: this.stage, player: this.player, hud: this.hud, reduced: () => this.reduced, contact: i => this.enterDoorContact(i) };
    this.applyLabels();

    this.stage.onFrame(dt => this.tick(dt));
    this.stage.onResize(aspect => this.round?.relayout(aspect));
    window.matchMedia?.("(prefers-reduced-motion: reduce)").addEventListener("change", () => { this.reduced = prefersReducedMotion(); });
    document.addEventListener("visibilitychange", () => { if (document.hidden) this.pause(); });
    document.addEventListener("pointerlockerror", () => { if (!this.debugControl && this.inRound() && !this.input.touch) this.pause(); });

    this.hud.onNext = () => this.next();
    this.hud.onRetry = () => this.retryCheck();
    this.hud.onPause = () => this.pause();
    this.screens.onPlay = s => void this.start(s);
    this.screens.onResume = () => this.resume();
    this.screens.onQuit = () => this.toMenu();
    this.screens.onReplay = () => this.lastSettings ? void this.start(this.lastSettings) : this.toMenu();
    this.screens.onEndMenu = () => this.toMenu();
  }

  /** Callbacks branchés sur Input (voir main.ts). */
  readonly inputCallbacks = {
    fire: () => this.onFire(),
    validate: () => this.onValidateKey(),
    advance: () => { if (this.phase === "feedback" && !this.paused) this.next(); else if (this.phase === "error" && !this.paused) this.retryCheck(); },
    lockLost: () => { if (!this.debugControl && this.inRound() && !this.input.touch) this.pause(); },
    canvasClick: () => { if (this.paused) return; if (this.inRound()) this.input.requestLock(); },
  };

  private inRound(): boolean { return this.phase === "ask" || this.phase === "checking" || this.phase === "feedback" || this.phase === "transition" || this.phase === "error"; }
  private get controlling(): boolean { return this.debugControl || this.input.controlling; }
  private get question(): QuestionDTO | undefined { return this.deck[this.qi]; }

  // --- thèmes, volume, tension ------------------------------------------------------------------

  applyTheme(theme: Theme) {
    this.sfx.stopAmbience();
    this.stage.setTheme(theme);
    // Préchauffe le cache HTTP : l'image des murs est alors déjà là quand la première salle la demande (évite un saut canvas -> image).
    if (theme.maze.wallImage && wallImageAllowed(location.protocol)) new Image().src = theme.maze.wallImage;
    this.effects.setPalette(theme.particleColors, theme.tracerColor);
    this.sfx = theme.createSfx(getAudio);
    this.sfx.setVolume?.(this.volume);
    this.applyLabels();
    this.applyArmed(this.inRound() ? this.mode.armed : true); // la nouvelle arme du thème doit être masquée aussi en labyrinthe
    this.applyTension(this.inRound() ? this.tension : 0);
    if (this.inRound()) {
      if (!this.paused) this.sfx.startAmbience();
      this.rebuildRound();
    }
  }

  /** Arme visible, réticule et bouton TIR tactile : tout ou rien (le labyrinthe se joue sans arme). */
  private applyArmed(armed: boolean) {
    this.stage.weapon.root.visible = armed;
    this.hud.setArmed(armed);
    this.input.setFireVisible(armed);
  }

  private applyLabels() {
    const l = this.stage.theme.labels;
    this.hud.setLabels(l);
    this.screens.setLabels(l);
    this.screens.setLogo(this.stage.theme.logo);
  }

  /** Repeint les panneaux (police du thème chargée après coup). */
  repaint() { this.round?.repaint(); }

  /** Volume maître 0..1 (curseur du menu). */
  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    this.sfx.setVolume?.(this.volume);
  }

  /** Tension (cf. tension.ts) vers le monde du thème, les sons et le round courant. */
  private applyTension(t = tensionFor(this.lives, this.maxLives)) {
    this.tension = t;
    this.stage.world?.setTension?.(t);
    this.sfx.setTension?.(t);
    this.round?.setTension(t);
  }

  /** Réaction du décor à un verdict : monde de l'arène ET décor du round (Labyrinthe : le monde du thème est désactivé). */
  private react(correct: boolean) { this.stage.world?.onAnswer?.(correct, this.streak); this.round?.onAnswer?.(correct, this.streak); }

  /** Pan stéréo d'un point monde, calculé dans le repère de la caméra (une cible derrière la caméra ne doit pas être « devant »). */
  private panOf(p: THREE.Vector3): number { const l = this.stage.camera.worldToLocal(p.clone()); return panFromCameraSpace(l.x, l.z); }

  // --- cycle de partie ------------------------------------------------------------------------

  async start(s: MenuSettings) {
    this.lastSettings = s;
    this.phase = "loading";
    this.screens.show("menu");
    this.screens.setBusy(true);
    this.screens.setStatus({ text: "Chargement des questions…" });
    try {
      const deck = await this.api.getQuestions(s.bank, { topic: s.topic ?? undefined, limit: s.count, level: s.essential ? "essentiel" : undefined });
      if (this.phase !== "loading") return; // l'utilisateur est parti entre-temps
      if (!deck.length) throw new ApiClientError("Aucune question trouvée pour ce choix.", "notfound");
      this.begin(deck, s);
    } catch (e) {
      if (this.phase !== "loading") return;
      this.phase = "menu";
      this.screens.setBusy(false);
      this.screens.setStatus({ text: e instanceof ApiClientError ? e.message : "Une erreur est survenue. Réessayez.", retry: true });
      // « Réessayer » relance la même demande (et non le chargement des banques) tant que les banques sont déjà là.
      this.screens.onRetryBanks = () => { this.screens.setStatus(null); void this.start(s); };
    }
  }

  private begin(deck: QuestionDTO[], s: MenuSettings) {
    this.deck = deck;
    this.qi = 0; this.score = 0; this.streak = 0; this.bestStreak = 0; this.right = 0; this.asked = 0; this.review = [];
    this.maxLives = s.lives; this.lives = s.lives;
    this.mode = MODES[s.mode] ?? MODES.arena;
    this.gameSeed = (Math.random() * 0xffffffff) >>> 0;
    this.paused = false;
    this.screens.setBusy(false);
    this.screens.setStatus(null);
    this.screens.show(null);
    this.hud.show();
    this.input.setPlaying(true);
    this.stage.setRenderMode("full");
    this.stage.setWorldEnabled(!this.mode.ownWorld);
    this.applyArmed(this.mode.armed);
    this.sfx.setVolume?.(this.volume);
    this.applyTension();
    this.sfx.startAmbience(); // dans la foulée du clic « Jouer » (geste utilisateur) : l'AudioContext peut démarrer
    this.input.requestLock(); // idem : sinon le navigateur peut refuser (pause affichée par pointerlockerror)
    this.showQuestion();
  }

  private showQuestion() {
    const q = this.question;
    if (!q) return this.end(true);
    this.phase = "ask";
    this.selected.clear();
    this.debugWalkTo = null;
    this.hud.hideFeedback();
    this.hud.hideError();
    this.hud.setInspect(null);
    const walk = this.mode.walk;
    this.walk = walk ? { state: createWalk(q.type === "multi" ? "multi" : "single", q.choices.length), truth: null, explanation: null, busy: false, pending: null } : null;
    paintMode.multi = q.type === "multi";
    this.hud.setQuestion({ topic: q.topic, index: this.qi, total: this.deck.length, type: q.type, text: q.text, instruction: q.instruction, tableMd: q.tableMd, multiHint: walk ? multiHint(null, 0) : undefined, level: this.lastSettings?.essential ? "Essentiel" : undefined });
    this.hud.setHelp(walk ? (q.type === "multi" ? "Entre dans une porte pour la retenir" : "Avance dans une porte pour répondre") : q.type === "multi" ? "E : valider la sélection" : "");
    this.input.setValidateVisible(!walk && q.type === "multi");
    this.buildRound();
    if (walk) void this.loadTruth(q);
    this.round!.placePlayer();
    this.startTimer(q);
    this.renderStats();
  }

  /** Dispose l'ancien round AVANT d'en créer un : le nouveau règle fond/brouillard de la scène, l'ancien les remettrait à zéro. */
  private buildRound() {
    this.round?.dispose();
    this.round = null;
    this.ik.qi = -1;
    const q = this.question;
    if (!q) return;
    this.round = this.mode.createRound(this.host, { labels: q.choices.map(c => c.label), multi: q.type === "multi", seed: roomSeed(this.gameSeed, this.qi) });
    this.round.setTension(this.tension);
  }

  /** Reconstruit le round en cours (changement de thème) en rétablissant les états visuels. */
  private rebuildRound() {
    this.buildRound();
    if (!this.round) return;
    this.round.placePlayer();
    this.round.setSelection?.(this.selected);
  }

  private renderStats() {
    const remaining = Math.max(0, this.deck.length - this.qi - (this.phase === "feedback" || this.phase === "transition" ? 1 : 0));
    const done = this.qi + (this.phase === "feedback" || this.phase === "transition" ? 1 : 0);
    this.hud.setStats({ score: this.score, streak: this.streak, remaining, lives: this.lives, maxLives: this.maxLives, progress: done / Math.max(1, this.deck.length) });
  }

  // --- minuteur (Contre-la-montre) -------------------------------------------------------------

  private startTimer(q: QuestionDTO) {
    if (!this.mode.timed) { this.hud.setTimer(null); return; }
    this.timeTotal = questionTimeSeconds([...q.text].length);
    this.timeLeft = this.timeTotal;
    this.hud.setTimer(1, this.timeLeft);
  }

  private updateTimer(dt: number) {
    if (!this.mode.timed || this.phase !== "ask") return;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    this.hud.setTimer(this.timeLeft / this.timeTotal, this.timeLeft);
    if (this.timeLeft <= 0) this.timeout();
  }

  /**
   * Temps écoulé = réponse fausse sans choix. L'API refuse un tableau vide : on appelle `check` avec le PREMIER choix
   * uniquement pour récupérer `correctChoiceIds` (révélation), puis `correct` est forcé à false côté client.
   */
  private timeout() {
    const q = this.question;
    if (!q || this.phase !== "ask") return;
    this.selected.clear();
    this.round?.setSelection?.(this.selected);
    this.hud.toast("Temps écoulé !");
    this.pendingCheck = { q, ids: [q.choices[0]!.id], timedOut: true };
    void this.runCheck();
  }

  // --- tir ------------------------------------------------------------------------------------

  private onFire() {
    if (this.paused || !this.mode.armed) return;
    if (this.phase === "feedback") return this.next();
    if (this.phase === "ask" && this.controlling) this.shoot();
  }

  private onValidateKey() {
    if (this.paused || !this.mode.armed || this.phase !== "ask" || this.question?.type !== "multi") return;
    this.validate();
  }

  private validate() {
    if (!this.selected.size) { this.hud.toast("Sélectionne au moins une réponse."); return; }
    void this.submit();
  }

  /** Tir hitscan depuis le centre de l'écran : rayon caméra → cible la plus proche du round. */
  private shoot(force = false) {
    if (!this.mode.armed) return;
    const now = performance.now();
    if (!force && now - this.lastShot < FIRE_COOLDOWN_MS) return;
    this.lastShot = now;
    this.sfx.shoot();
    this.stage.weapon.fire();
    this.player.applyTo(this.stage.camera, this.reduced);
    this.stage.camera.updateMatrixWorld(true);
    this.ray.setFromCamera(new THREE.Vector2(0, 0), this.stage.camera);
    const from = new THREE.Vector3();
    this.stage.weapon.root.getWorldPosition(from);
    const hit = this.round?.raycast(this.ray) ?? null;
    if (!hit) { this.effects.tracer(from, this.ray.ray.at(40, new THREE.Vector3())); return; }
    this.effects.tracer(from, hit.point);
    this.effects.burst(hit.point);
    this.hud.hitMarker();
    const pan = this.panOf(hit.point);
    this.sfx.hit(pan);
    this.round?.onHit?.(hit);
    if (hit.kind === "validate") this.validate();
    else this.pick(hit.index, "shot", pan);
  }

  /**
   * Le joueur désigne le choix `index` : par un tir (`shot`) ou en touchant physiquement une porte (`touch`).
   * Simple : réponse immédiate. Multiple : un tir coche/décoche ; un contact ne fait que cocher (sinon rester collé à
   * la porte la décocherait en boucle).
   */
  private pick(index: number, via: "shot" | "touch", pan?: number) {
    const q = this.question;
    if (!q || this.phase !== "ask" || !this.round) return;
    if (q.type === "multi") {
      if (this.selected.has(index)) { if (via === "touch") return; this.selected.delete(index); }
      else this.selected.add(index);
      this.round.setSelection?.(this.selected);
      this.hud.setPicked(this.selected.size);
      this.sfx.select(pan);
    } else {
      this.selected = new Set([index]);
      this.round.setSelection?.(this.selected);
      void this.submit();
    }
  }

  // --- vérification (API) ---------------------------------------------------------------------

  private async submit() {
    const q = this.question;
    if (!q || this.phase !== "ask") return;
    this.submitLeft = this.timeLeft;
    this.pendingCheck = { q, ids: [...this.selected].map(i => q.choices[i]!.id), timedOut: false };
    await this.runCheck();
  }

  private async runCheck() {
    const p = this.pendingCheck;
    if (!p) return;
    this.phase = "checking";
    this.hud.hideError();
    try {
      const res = await this.api.checkAnswer(p.q.id, p.ids);
      if (this.phase !== "checking" || this.question !== p.q) return; // partie quittée pendant l'attente
      this.pendingCheck = null;
      this.applyResult(p.q, res, p.timedOut);
    } catch (e) {
      if (this.phase !== "checking") return;
      // On NE perd PAS la partie : la sélection est conservée, « Réessayer » renvoie la même requête.
      this.phase = "error";
      this.input.exitLock(); // le bouton doit être cliquable
      this.hud.showError(e instanceof ApiClientError ? e.message : "Une erreur est survenue. Réessayez.");
    }
  }

  private retryCheck() {
    if (this.phase !== "error") return;
    this.input.requestLock(); // dans le geste de clic sur « Réessayer »
    if (this.walk && this.walk.pending !== null) {
      const i = this.walk.pending;
      this.walk.pending = null;
      this.phase = "ask";
      this.hud.hideError();
      void this.enterDoorAt(i);
      return;
    }
    void this.runCheck();
  }

  private applyResult(q: QuestionDTO, res: CheckResult, timedOut: boolean) {
    const l = this.stage.theme.labels;
    const right = new Set(res.correctChoiceIds);
    // Temps écoulé : la réponse envoyée n'était qu'un prétexte pour obtenir la correction, elle ne compte jamais.
    const correct = res.correct && !timedOut;
    this.phase = "feedback";
    this.asked++;
    const correctIdx = new Set(q.choices.flatMap((c, i) => right.has(c.id) ? [i] : []));
    this.round?.showResult?.(timedOut ? new Set() : this.selected, correctIdx);
    let detail = "";
    let title: string;
    if (correct) {
      this.streak++; this.right++; this.bestStreak = Math.max(this.bestStreak, this.streak);
      const gain = baseGain(this.streak);
      const bonus = this.mode.timed ? timeBonus(this.submitLeft, this.timeTotal) : 0;
      this.score += gain + bonus;
      title = `${l.correct} +${gain + bonus}`;
      const parts = [this.streak > 1 ? `Série ×${this.streak}` : "", bonus ? `Bonus temps +${bonus}` : ""].filter(Boolean);
      detail = parts.join(" · ");
      this.sfx.correct(this.streak);
    } else {
      this.streak = 0; this.lives--;
      if (this.review.length < MAX_REVIEW) this.review.push(q.text);
      title = `${timedOut ? "Temps écoulé" : l.wrong} · −1 vie`;
      this.sfx.wrong();
      this.applyTension();
    }
    this.react(correct);
    this.hud.flash(correct ? "ok" : "ko");
    this.hud.setInspect(null);
    this.hud.showFeedback({
      ok: correct, title, detail,
      answers: q.choices.filter(c => right.has(c.id)).map(c => c.label), // texte INTÉGRAL (pas tronqué comme sur le panneau)
      explanation: res.explanation,
    });
    this.input.setValidateVisible(false);
    this.renderStats();
  }

  // --- labyrinthe : verdicts des portes ----------------------------------------------------------

  /** Récupère les bonnes réponses (jamais affichées telles quelles) : sert aux verdicts et au « Choisis N réponses ». */
  private async fetchTruth(q: QuestionDTO): Promise<Set<number>> {
    const w = this.walk!;
    if (w.truth) return w.truth;
    const res = await this.api.checkAnswer(q.id, [q.choices[0]!.id]);
    const ids = new Set(res.correctChoiceIds);
    w.truth = new Set(q.choices.flatMap((c, i) => ids.has(c.id) ? [i] : []));
    w.explanation = res.explanation;
    return w.truth;
  }

  private async loadTruth(q: QuestionDTO) {
    try {
      await this.fetchTruth(q);
      if (this.question === q && q.type === "multi") this.updateMultiHint();
    } catch { /* silencieux : la première porte touchée relancera l'appel et affichera l'erreur au besoin */ }
  }

  private updateMultiHint() {
    const w = this.walk;
    if (w) { this.hud.setHint(multiHint(w.truth?.size ?? null, w.state.selected.size)); this.hud.setPicked(w.state.selected.size); }
  }

  /** Le joueur touche la porte `index` (cf. RoundHost.contact) : appelé à chaque image, ignoré tant qu'un verdict est en cours. */
  private enterDoorContact(index: number) {
    const w = this.walk;
    if (!w || w.busy || this.phase !== "ask") return;
    void this.enterDoorAt(index);
  }

  private async enterDoorAt(index: number) {
    const q = this.question, w = this.walk, round = this.round;
    if (!q || !w || !round || this.phase !== "ask" || w.busy) return;
    w.busy = true;
    let truth: Set<number>;
    try {
      truth = await this.fetchTruth(q);
    } catch (e) {
      w.busy = false;
      if (this.phase !== "ask" || this.question !== q) return;
      // La partie n'est pas perdue : « Réessayer » rejoue la même entrée de porte.
      w.pending = index;
      this.phase = "error";
      this.input.exitLock();
      this.hud.showError(e instanceof ApiClientError ? e.message : "Une erreur est survenue. Réessayez.");
      return;
    }
    w.busy = false;
    if (this.phase !== "ask" || this.question !== q || this.round !== round) return;

    const v = enterDoor(w.state, index, truth);
    switch (v.kind) {
      case "ignored": return;
      case "toggled":
        // Réponse retenue (ou décochée) : alcôve, puis la porte reprend l'état « selected » / « closed » au retour du joueur.
        round.openDoor?.(index, "alcove", v.selected ? "selected" : "closed", v.selected);
        const p = round.aimPoint("option", index);
        this.sfx.select(p ? this.panOf(p) : undefined);
        this.updateMultiHint();
        return;
      case "dead-end":
        // La mauvaise porte devient un cul-de-sac. Single : bloquée au retour. Multi : « Prochaine question » reste utilisable.
        round.openDoor?.(v.index, "dead", v.reason === "wrong-door" ? "dim" : "closed");
        this.deadEnd(q, v.reason);
        return;
      case "solved":
        round.openDoor?.(v.exit, "exit", "open-good");
        round.solve?.(v.exit);
        this.completeWalk(q);
        return;
    }
  }

  /** Cul-de-sac : −1 vie (une seule fois par entrée), série à zéro ; game over si plus aucune vie. */
  private deadEnd(q: QuestionDTO, reason: "wrong-door" | "bad-selection") {
    const w = this.walk!;
    if (w.state.deadEnds === 1 && this.review.length < MAX_REVIEW) this.review.push(q.text); // « à revoir » : une fois par question
    this.streak = 0;
    this.lives--;
    this.sfx.wrong();
    this.hud.flash("ko");
    this.applyTension();
    this.react(false);
    this.renderStats();
    if (this.lives <= 0) return this.failWalk(q);
    this.hud.toast(reason === "bad-selection" ? "Sélection fausse : cul-de-sac, −1 vie" : "Cul-de-sac : −1 vie", 2800);
  }

  /** Bonne porte / sélection exacte : explication, score réduit par cul-de-sac déjà rencontré, puis « Suivant ». */
  private completeWalk(q: QuestionDTO) {
    const w = this.walk!, l = this.stage.theme.labels;
    const failures = w.state.deadEnds;
    this.phase = "feedback";
    this.asked++;
    this.streak++;
    if (failures === 0) this.right++;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    const gain = walkGain(this.streak, failures);
    this.score += gain;
    const parts = [this.streak > 1 ? `Série ×${this.streak}` : "", failures ? `${failures} cul${failures > 1 ? "s" : ""}-de-sac` : ""].filter(Boolean);
    this.sfx.correct(this.streak);
    this.react(true);
    this.hud.flash("ok");
    this.hud.setInspect(null);
    this.hud.showFeedback({ ok: true, title: `${l.correct} +${gain}`, detail: parts.join(" · "), answers: [...w.truth!].map(i => q.choices[i]!.label), explanation: w.explanation });
    this.renderStats();
  }

  /** Dernière vie perdue dans un cul-de-sac : on affiche la correction, « Suivant » mène à l'écran de fin. */
  private failWalk(q: QuestionDTO) {
    const w = this.walk!, l = this.stage.theme.labels;
    this.phase = "feedback";
    this.asked++;
    this.hud.setInspect(null);
    this.hud.showFeedback({ ok: false, title: `${l.wrong} · −1 vie`, detail: "Cul-de-sac : plus de vie", answers: [...(w.truth ?? [])].map(i => q.choices[i]!.label), explanation: w.explanation });
    this.renderStats();
  }

  private next() {
    if (this.phase !== "feedback" || !this.round) return;
    this.hud.hideFeedback();
    if (this.lives <= 0) return this.end(false);
    this.phase = "transition";
    this.round.leave(() => this.advance());
  }

  private advance() {
    if (this.phase !== "transition") return;
    this.qi++;
    if (this.qi >= this.deck.length) return this.end(true);
    this.showQuestion();
  }

  /** Quitte le décor de partie : round libéré, monde du thème rétabli, tension remise à zéro (le menu est calme). */
  private leaveWorld() {
    this.round?.dispose();
    this.round = null;
    this.hud.setFade(0);
    this.hud.setTimer(null);
    this.debugWalkTo = null;
    this.walk = null;
    this.player.walkable = [ARENA_BOUNDS]; this.player.colliders = []; this.player.radius = 0;
    this.stage.setWorldEnabled(true);
    this.applyArmed(true);
    this.applyTension(0);
  }

  private end(win: boolean) {
    this.phase = "end";
    this.leaveWorld();
    this.stage.setRenderMode("menu");
    this.input.exitLock();
    this.input.setPlaying(false);
    this.sfx.stopAmbience();
    this.hud.hide();
    this.screens.showEnd(this.stage.theme.labels, { win, score: this.score, right: this.right, asked: this.asked, bestStreak: this.bestStreak, review: this.review, essential: !!this.lastSettings?.essential });
  }

  toMenu() {
    this.phase = "menu";
    this.paused = false;
    this.pendingCheck = null;
    this.leaveWorld();
    this.stage.setRenderMode("menu");
    this.input.exitLock();
    this.input.setPlaying(false);
    this.sfx.stopAmbience();
    this.hud.hide();
    this.hud.hideError();
    this.screens.setBusy(false);
    this.screens.show("menu");
  }

  // --- pause ----------------------------------------------------------------------------------

  pause() {
    if (this.paused || !this.inRound()) return;
    this.paused = true;
    this.input.releaseAll();
    this.input.exitLock();
    this.sfx.stopAmbience(); // pas d'ambiance sous l'écran de pause
    this.stage.setRenderMode("paused"); // scène figée sous l'écran de pause : plus aucun rendu tant qu'on ne reprend pas
    this.screens.showPause(this.stage.theme.labels.pause);
  }

  private resume() {
    this.paused = false;
    this.stage.setRenderMode("full");
    this.screens.show(null);
    this.sfx.startAmbience(); // clic sur « Reprendre » : geste utilisateur
    if (this.phase !== "error") this.input.requestLock(); // en erreur, le bouton « Réessayer » doit rester cliquable
  }

  // --- boucle ---------------------------------------------------------------------------------

  private tick(dt: number) {
    this.effects.update(dt);
    const round = this.round;
    if (this.inRound() && round && !this.paused) {
      const inp = this.input.poll();
      if (!round.autopilot) {
        const active = this.controlling;
        if (active) this.player.look(-inp.lookX, -inp.lookY);
        let move = inp.move;
        if (this.debugWalkTo && this.phase === "ask") {
          move = { ...inp.move };
          this.player.aimAt(this.debugWalkTo.x, this.debugWalkTo.y, this.debugWalkTo.z);
          this.player.pitch = 0;
          move.forward = 1;
          if (Math.hypot(this.debugWalkTo.x - this.player.x, this.debugWalkTo.z - this.player.z) < 0.35) this.debugWalkTo = null;
        }
        this.player.update(dt, move, active);
        if (this.player.takeSteps() > 0 && active) this.sfx.step?.();
      }
      this.player.applyTo(this.stage.camera, this.reduced);
      round.update(dt, this.phase === "ask");
      this.updateInspect();
      this.updateTimer(dt);
    } else if (this.inRound() && round) {
      // Pause : la scène est figée telle quelle (ne pas repositionner le joueur : en labyrinthe il est dans une salle).
      this.player.applyTo(this.stage.camera, true);
    } else {
      // Menu / fin : caméra posée au point d'apparition de l'arène, lent balayage (immobile si mouvement réduit).
      if (!this.reduced) this.idleYaw += dt * 0.08;
      this.player.reset();
      this.player.yaw = this.reduced ? 0 : Math.sin(this.idleYaw) * 0.9;
      this.player.applyTo(this.stage.camera, true);
      if (this.hud.root.hidden === false) this.hud.setInspect(null);
    }
  }

  /** Panneau HUD « inspect » : texte complet de la cible visée par le réticule. */
  private readonly centre = new THREE.Vector2(0, 0);
  /** Dernière vue pour laquelle le panneau « inspect » a été calculé (champs numériques : pas d'allocation par image). */
  private ik = { qi: -1, x: NaN, y: NaN, z: NaN, yaw: NaN, pitch: NaN, aspect: NaN };
  private updateInspect() {
    const q = this.question;
    if (!this.round || !q || this.phase !== "ask") { this.ik.qi = -1; return; }
    // Le résultat ne change que si la vue ou la position bougent : sinon pas de lancer de rayon.
    const p = this.player, k = this.ik, aspect = this.stage.camera.aspect;
    if (k.qi === this.qi && k.x === p.x && k.y === p.y && k.z === p.z && k.yaw === p.yaw && k.pitch === p.pitch && k.aspect === aspect) return;
    k.qi = this.qi; k.x = p.x; k.y = p.y; k.z = p.z; k.yaw = p.yaw; k.pitch = p.pitch; k.aspect = aspect;
    this.stage.camera.updateMatrixWorld(true);
    this.ray.setFromCamera(this.centre, this.stage.camera);
    const t = this.round.raycast(this.ray);
    const choice = t && t.kind === "option" ? q.choices[t.index] : undefined;
    this.hud.setInspect(choice ? { letter: LETTERS[t!.index] ?? String(t!.index + 1), label: choice.label } : null);
  }

  // --- hook de test (DEV uniquement, cf. main.ts) ----------------------------------------------

  debug() {
    const aim = (kind: "option" | "validate", i: number) => {
      const p = this.round?.aimPoint(kind, i);
      if (p) this.player.aimAt(p.x, p.y, p.z);
      return !!p;
    };
    const proj = (t: { mesh: THREE.Mesh<THREE.PlaneGeometry> }) => {
      const v = new THREE.Vector3(), cam = this.stage.camera;
      const w = t.mesh.geometry.parameters.width / 2, hh = t.mesh.geometry.parameters.height / 2;
      const xs: number[] = [], ys: number[] = [], ndc: number[] = [];
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        v.set(sx * w, sy * hh, 0).applyMatrix4(t.mesh.matrixWorld).project(cam);
        ndc.push(v.x);
        xs.push((v.x + 1) / 2 * innerWidth); ys.push((1 - v.y) / 2 * innerHeight);
      }
      return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys), ndcMaxAbsX: Math.max(...ndc.map(Math.abs)) };
    };
    return {
      phase: () => this.phase,
      react: (correct: boolean, streak = 1) => { this.streak = streak; this.react(correct); if (correct) this.sfx.correct(streak); else this.sfx.wrong(); },
      setTension: (t: number) => this.applyTension(t),
      step: () => this.sfx.step?.(),
      pan: (hit: boolean, p: number) => { if (hit) this.sfx.hit(p); else this.sfx.select(p); },
      pixelRatio: () => this.stage.pixelRatio,
      paused: () => this.paused,
      mode: () => this.mode.id,
      /** Simule un pointer lock (l'automatisation ne peut pas l'obtenir). */
      unlock: () => { this.debugControl = true; if (this.paused) this.resume(); },
      deck: () => this.deck.map((q, i) => ({ i, id: q.id, type: q.type, choices: q.choices.map(c => [...c.label].length), ids: q.choices.map(c => c.id), textLen: q.text.length, table: !!q.tableMd })),
      /** Saute à la question i (sans transition). */
      goto: (i: number) => { this.qi = i; this.showQuestion(); return this.phase; },
      /** Vise le centre du panneau / de la porte i, puis tire par le vrai chemin (raycast). */
      shootAt: (i: number) => {
        if (!aim("option", i)) return "no-target";
        this.shoot(true);
        return this.phase;
      },
      shootValidate: () => {
        if (!aim("validate", -1)) return "no-validate";
        this.shoot(true);
        return this.phase;
      },
      lookAtPanel: (i: number) => aim("option", i),
      /** Marche vers la porte i (clavier « avant » simulé) : le contact avec le seuil répond. */
      walkToDoor: (i: number) => {
        const p = this.round?.aimPoint("option", i);
        if (!p) return false;
        this.debugWalkTo = p.clone();
        return true;
      },
      /** Marche vers le point (x, z) de la salle (labyrinthe : par exemple pour revenir d'un cul-de-sac). */
      walkTo: (x: number, z: number) => { this.debugWalkTo = new THREE.Vector3(x, 0, z); return true; },
      walkState: () => this.walk ? { deadEnds: this.walk.state.deadEnds, selected: [...this.walk.state.selected], blocked: [...this.walk.state.blocked], solved: this.walk.state.solved, truth: this.walk.truth ? [...this.walk.truth] : null, busy: this.walk.busy } : null,
      armed: () => ({ weaponVisible: this.stage.weapon.root.visible, crosshairHidden: getComputedStyle(this.hud.root.querySelector(".crosshair")!).display === "none", fireBtnHidden: (document.querySelector(".touch-fire") as HTMLElement | null)?.hidden ?? null }),
      /** Touche E. */
      validateKey: () => this.onValidateKey(),
      next: () => this.next(),
      /** Place le joueur (tests de collision / de contact). */
      teleport: (x: number, z: number, yaw = 0, pitch = 0) => { this.player.x = x; this.player.z = z; this.player.yaw = yaw; this.player.pitch = pitch; },
      player: () => ({ x: +this.player.x.toFixed(2), z: +this.player.z.toFixed(2), yaw: +this.player.yaw.toFixed(2) }),
      panelRects: () => (this.round instanceof ArenaRound ? this.round.targetList : []).map(t => ({ kind: t.kind, index: t.index, chars: [...t.label].length, canvas: [t.canvas.width, t.canvas.height], ...proj(t) })),
      round: () => this.round?.debugInfo() ?? null,
      /** Pose monde de chaque panneau : position, haut du panneau (y max des coins) et écart (rad) entre sa normale et la direction des yeux. */
      panelPoses: () => (this.round instanceof ArenaRound ? this.round.targetList : []).map(t => {
        const g = t.mesh.geometry.parameters, e = new THREE.Vector3(0, EYE_Y, SPAWN_Z), pos = new THREE.Vector3().setFromMatrixPosition(t.mesh.matrixWorld);
        const n = new THREE.Vector3(0, 0, 1).transformDirection(t.mesh.matrixWorld), toEye = e.clone().sub(pos).normalize();
        const topY = Math.max(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => new THREE.Vector3(sx! * g.width / 2, sy! * g.height / 2, 0).applyMatrix4(t.mesh.matrixWorld).y));
        return { kind: t.kind, index: t.index, y: pos.y, topY, tilt: n.angleTo(toEye), pos: pos.toArray(), n: n.toArray() };
      }),
      stats: () => ({ score: this.score, streak: this.streak, lives: this.lives, maxLives: this.maxLives, qi: this.qi, tension: this.tension }),
      timer: () => ({ total: this.timeTotal, left: +this.timeLeft.toFixed(2) }),
      setTimeLeft: (s: number) => { this.timeLeft = s; },
      /** Mémoire GPU (fuites entre salles) : geometries / textures / programmes. */
      gpu: () => ({ geometries: this.stage.renderer.info.memory.geometries, textures: this.stage.renderer.info.memory.textures, programs: this.stage.renderer.info.programs?.length ?? 0 }),
      sceneChildren: () => this.stage.scene.children.length,
      /** Banc de perf / comparaison visuelle : rend une image et retourne la grille moyenne de luminance (n × n) du canvas. */
      snapshot: async (n = 8) => {
        const { renderer, scene, camera, canvas } = this.stage;
        renderer.render(scene, camera);
        const img = new Image(); img.src = canvas.toDataURL("image/png"); await img.decode();
        const c = document.createElement("canvas"); c.width = n; c.height = n;
        const g = c.getContext("2d")!; g.drawImage(img, 0, 0, n, n);
        const d = g.getImageData(0, 0, n, n).data, out: number[] = [];
        for (let i = 0; i < n * n; i++) out.push(Math.round(0.2126 * d[i * 4]! + 0.7152 * d[i * 4 + 1]! + 0.0722 * d[i * 4 + 2]!));
        return out;
      },
      /** Banc de perf : compteurs du rendu courant + estimation de la mémoire de textures. */
      perfInfo: () => {
        const info = this.stage.renderer.info, seen = new Set<THREE.Texture>();
        let lights = 0, meshes = 0, visibleMeshes = 0;
        const groups: Record<string, number> = {};
        this.stage.scene.traverse(o => {
          const dm = o as THREE.Mesh;
          if ((dm.isMesh || (o as THREE.Points).isPoints || (o as THREE.Sprite).isSprite || (o as THREE.Line).isLine) && o.visible) {
            const ms = Array.isArray(dm.material) ? dm.material : [dm.material];
            for (const m of ms) { const k = `${o.type}${(o as THREE.InstancedMesh).isInstancedMesh ? "(inst)" : ""}|${m?.type}${m?.transparent ? "|T" : ""}`; groups[k] = (groups[k] ?? 0) + 1; }
          }
          if ((o as THREE.Light).isLight) lights++;
          const m = o as THREE.Mesh;
          if (m.isMesh) { meshes++; if (m.visible) visibleMeshes++; }
          const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
          for (const mat of mats) for (const v of Object.values(mat)) if (v instanceof THREE.Texture) seen.add(v);
        });
        let texBytes = 0;
        for (const t of seen) { const im = t.image as { width?: number; height?: number } | undefined; if (im?.width && im?.height) texBytes += im.width * im.height * 4 * (t.generateMipmaps ? 1.33 : 1); }
        return {
          calls: info.render.calls, triangles: info.render.triangles, geometries: info.memory.geometries, textures: info.memory.textures,
          programs: info.programs?.length ?? 0, lights, meshes, visibleMeshes, texMB: +(texBytes / 1048576).toFixed(1),
          groups, pixelRatio: this.stage.renderer.getPixelRatio(), size: [this.stage.canvas.width, this.stage.canvas.height],
        };
      },
    };
  }
}
