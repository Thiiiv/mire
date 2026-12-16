import type { QuestionType } from "@mire/shared";
import { splitFences, splitInline } from "./questionText";
import type { ThemeLabels } from "../themes/types";
import { parseMarkdownTable } from "./markdownTable";

/** Création DOM minimale. Tout texte passe par textContent : le contenu des questions vient de l'API. */
/** Texte avec `code en ligne` rendu en <code> (les backticks disparaissent). */
const inlineNodes = (t: string): Node[] => splitInline(t).map(p => (p.code ? h("code", "hud-code", p.text) : document.createTextNode(p.text)));

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text?: string, attrs: Record<string, string> = {}): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

export interface QuestionView {
  topic: string;
  index: number;
  total: number;
  type: QuestionType;
  text: string;
  instruction: string | null;
  tableMd: string | null;
  /** Remplace la consigne par défaut des questions à choix multiples (« tire pour cocher… ») : le mode Labyrinthe a ses propres règles. */
  multiHint?: string;
  level?: string;
}
export interface StatsView { score: number; streak: number; remaining: number; lives: number; maxLives: number; progress: number }
export interface FeedbackView { ok: boolean; title: string; detail: string; answers: string[]; explanation: string | null }

const TYPE_LABEL: Record<QuestionType, string> = { single: "QCM", multi: "Choix multiples", numeric: "Numérique" };
const MULTI_LABEL = "Plusieurs bonnes réponses";
const MULTI_HINT = "Tire sur chaque bonne réponse (re-tire pour décocher), puis VALIDER.";
const SCROLL_HINT = "Molette ou PgHaut / PgBas : faire défiler";

/** Pixels de défilement d'un événement molette (la molette en « lignes » vaut ~16 px). */
export const wheelPixels = (e: { deltaY: number; deltaMode: number }): number => (e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY);

/**
 * HUD en DOM natif. Les classes suivent le contrat d'habillage (ARCHITECTURE §5) : les thèmes les restylent librement.
 * Éléments ajoutés au contrat (documentés dans le README) : .hud-question__body/__toggle, .hud-error, .hud-pause, .hud-help.
 */
export class Hud {
  readonly root = h("div", "hud");
  private readonly question = h("section", "hud-question", undefined, { "aria-label": "Question" });
  private readonly meta = h("div", "hud-question__meta");
  private readonly toggle = h("button", "hud-btn hud-question__toggle", undefined, { type: "button", "aria-expanded": "true", "aria-label": "Replier la question" });
  /** Bandeau « choix multiples » hors de la zone défilante : visible même énoncé long ou question repliée. */
  private readonly multi = h("div", "hud-question__multi", undefined, { role: "note" });
  private readonly multiCount = h("span", "hud-question__multi-count");
  private readonly multiHint = h("span", "hud-question__multi-hint");
  private readonly scrollHint = h("p", "hud-question__scrollhint", SCROLL_HINT);
  private readonly body = h("div", "hud-question__body");
  private readonly qText = h("div", "hud-question__text"); // div : il contient des <pre> (blocs de code)
  private readonly qInstr = h("p", "hud-question__instruction");
  private readonly qTable = h("div", "hud-question__table");
  private readonly inspect = h("div", "hud-inspect");
  private readonly inspectLetter = h("span", "hud-inspect__letter");
  private readonly inspectText = h("span", "hud-inspect__text");
  private readonly feedback = h("div", "hud-feedback", undefined, { role: "status", "aria-live": "polite" });
  private readonly error = h("div", "hud-error", undefined, { role: "alert" });
  private readonly errorMsg = h("p", "hud-error__text");
  private readonly errorBtn = h("button", "btn btn--primary", "Réessayer", { type: "button" });
  private readonly lives = h("div", "hud-lives");
  private readonly progress = h("div", "hud-progress", undefined, { role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-label": "Progression" });
  private readonly fill = h("div", "hud-progress__fill");
  private readonly stats: Record<"score" | "streak" | "remaining", { box: HTMLElement; label: HTMLElement; value: HTMLElement }>;
  private readonly toastEl = h("div", "hud-toast", undefined, { role: "status", "aria-live": "polite" });
  private readonly cross = h("div", "crosshair", undefined, { "aria-hidden": "true" });
  private readonly flashEl = h("div", "flash", undefined, { "aria-hidden": "true" });
  private readonly help = h("p", "hud-help");
  private readonly timerEl = h("div", "hud-timer", undefined, { role: "progressbar", "aria-label": "Temps restant", "aria-valuemin": "0", "aria-valuemax": "100" });
  private readonly timerFill = h("div", "hud-timer__fill");
  private readonly timerLabel = h("span", "hud-timer__label");
  /** Fondu au noir entre deux salles (mode Labyrinthe) ; opacité pilotée par le moteur, jamais par CSS (déterministe). */
  private readonly fadeEl = h("div", "hud-fade", undefined, { "aria-hidden": "true" });
  readonly pauseBtn = h("button", "hud-btn hud-pause", "II", { type: "button", "aria-label": "Pause" });
  readonly nextBtn = h("button", "btn btn--primary hud-feedback__next", "Suivant", { type: "button" });
  private fbTitle = h("p", "hud-feedback__title");
  private fbDetail = h("p", "hud-feedback__detail");
  private fbAnswers = h("ul", "hud-feedback__answers");
  private fbExplain = h("p", "hud-feedback__explanation");
  private livesKey = "";
  private toastTimer = 0;
  private flashTimer = 0;
  private hitTimer = 0;
  onNext: () => void = () => {};
  onRetry: () => void = () => {};
  onPause: () => void = () => {};

  constructor(host: HTMLElement) {
    this.root.hidden = true;

    this.toggle.addEventListener("click", () => {
      const collapsed = this.question.classList.toggle("is-collapsed");
      this.toggle.setAttribute("aria-expanded", String(!collapsed));
      this.toggle.setAttribute("aria-label", collapsed ? "Déplier la question" : "Replier la question");
      this.toggle.textContent = collapsed ? "▾" : "▴";
    });
    this.toggle.textContent = "▴";
    this.body.append(this.qText, this.qInstr, this.qTable);
    this.timerEl.hidden = true;
    this.timerEl.append(this.timerFill, this.timerLabel);
    this.multi.hidden = true;
    this.multi.append(h("span", "hud-question__multi-label", MULTI_LABEL), this.multiCount, this.multiHint);
    this.scrollHint.hidden = true;
    this.question.append(h("div", "hud-question__head"), this.multi, this.body, this.scrollHint, this.timerEl);
    this.bindScroll();
    const head = this.question.firstElementChild as HTMLElement;
    head.append(this.meta, this.toggle);

    this.inspect.hidden = true;
    this.inspect.append(this.inspectLetter, this.inspectText);

    this.feedback.hidden = true;
    this.feedback.append(this.fbTitle, this.fbDetail, this.fbAnswers, this.fbExplain, this.nextBtn);
    this.nextBtn.addEventListener("click", () => this.onNext());

    this.error.hidden = true;
    this.error.append(this.errorMsg, this.errorBtn);
    this.errorBtn.addEventListener("click", () => this.onRetry());

    this.progress.append(this.fill);
    const mkStat = (kind: "score" | "streak" | "remaining") => {
      const box = h("div", "hud-stat", undefined, { "data-kind": kind });
      const label = h("span", "hud-stat__label"), value = h("span", "hud-stat__value", "0");
      box.append(label, value);
      return { box, label, value };
    };
    this.stats = { score: mkStat("score"), streak: mkStat("streak"), remaining: mkStat("remaining") };
    const statsRow = h("div", "hud-stats");
    statsRow.append(this.stats.score.box, this.stats.streak.box, this.stats.remaining.box);
    const bottom = h("div", "hud-bottom");
    bottom.append(this.lives, this.progress, statsRow, this.pauseBtn);

    this.toastEl.hidden = true;
    this.pauseBtn.addEventListener("click", () => this.onPause());

    // Le panneau « inspect » vit DANS le dock, au-dessus de la barre vies/progression : il ne peut donc jamais la chevaucher
    // (en flux normal, pas de position absolue calée sur une hauteur supposée).
    const dock = h("div", "hud-dock");
    dock.append(this.inspect, bottom);
    this.fadeEl.style.opacity = "0";
    this.root.append(this.cross, this.question, this.feedback, this.error, dock, this.toastEl, this.flashEl, this.fadeEl, this.help);
    host.append(this.root);
  }

  setLabels(l: ThemeLabels) {
    this.stats.score.label.textContent = l.score;
    this.stats.streak.label.textContent = l.streak;
    this.stats.remaining.label.textContent = l.remaining;
    this.lives.setAttribute("data-label", l.lives);
  }

  show() { this.root.hidden = false; }
  hide() { this.root.hidden = true; }

  setHelp(text: string) { this.help.textContent = text; }

  setQuestion(q: QuestionView) {
    // Séparateurs réels dans le DOM (et non seulement un `gap` CSS) : même si un thème écrase le conteneur en bloc
    // ou en inline, les puces restent lisibles (« GRAPHES · QUESTION 1/20 · QCM »).
    const sep = () => h("span", "hud-question__sep", "·", { "aria-hidden": "true" });
    this.meta.replaceChildren(
      h("span", "hud-question__topic", q.topic), sep(),
      h("span", "hud-question__count", `Question ${q.index + 1}/${q.total}`), sep(),
      h("span", "hud-question__type", TYPE_LABEL[q.type]),
      ...(q.level ? [sep(), h("span", "hud-question__level", q.level)] : []),
    );
    this.qText.replaceChildren(...splitFences(q.text).flatMap(p => (p.code ? [h("pre", "hud-question__code", p.text)] : inlineNodes(p.text))));
    this.qInstr.textContent = q.instruction ?? "";
    this.qInstr.hidden = !q.instruction;
    // Choix multiples : signal dédié (jamais pour une réponse unique) ; la consigne générique n'est plus dans le corps défilant.
    this.multi.hidden = q.type !== "multi";
    this.multiHint.textContent = q.multiHint ?? MULTI_HINT;
    this.setPicked(0);
    this.renderTable(q.tableMd);
    this.body.scrollTop = 0;
    this.body.scrollLeft = 0;
    this.qTable.scrollLeft = 0;
    this.updateScrollHint();
  }

  /** Consigne dynamique des choix multiples (labyrinthe : « Choisis N réponses… »). */
  setHint(text: string) { this.multiHint.textContent = text; }

  /** Compteur de réponses cochées du bandeau « choix multiples ». */
  setPicked(n: number) { this.multiCount.textContent = n === 0 ? "aucune cochée" : `${n} cochée${n > 1 ? "s" : ""}`; }

  /**
   * Défilement d'un énoncé long au clavier/souris. Sous verrou du pointeur la molette est délivrée au canvas (la zone
   * sous le curseur n'existe plus) : on la redirige vers le corps de la question. Les flèches restent au déplacement.
   */
  private bindScroll() {
    const body = this.body;
    const scrollable = () => !this.root.hidden && !this.question.classList.contains("is-collapsed");
    const onWheel = (e: WheelEvent) => {
      if (!scrollable() || (e.target instanceof Node && this.question.contains(e.target))) return; // sur le bandeau, le navigateur défile déjà
      if (e.shiftKey || e.deltaX) this.qTable.scrollLeft += e.shiftKey && !e.deltaX ? wheelPixels(e) : e.deltaX;
      else body.scrollTop += wheelPixels(e);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.code !== "PageUp" && e.code !== "PageDown") || !scrollable()) return;
      e.preventDefault();
      body.scrollBy({ top: (e.code === "PageUp" ? -1 : 1) * body.clientHeight * 0.85 });
    };
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("keydown", onKey);
    this.unbind = () => { window.removeEventListener("wheel", onWheel); window.removeEventListener("keydown", onKey); this.ro?.disconnect(); };
    // Indication « on peut défiler » : recalculée quand la taille du contenu ou de la fenêtre change (polices, rotation).
    if (typeof ResizeObserver !== "undefined") { const ro = this.ro = new ResizeObserver(() => this.updateScrollHint()); ro.observe(body); ro.observe(this.qText); ro.observe(this.qTable); }
  }

  private unbind = () => {};
  private ro?: ResizeObserver;
  private updateScrollHint() {
    const over = this.body.scrollHeight > this.body.clientHeight + 1 || this.qTable.scrollWidth > this.qTable.clientWidth + 1;
    this.question.classList.toggle("is-scrollable", over);
    this.scrollHint.hidden = !over;
  }

  /** Mode sans arme : pas de réticule (classe `is-unarmed`, cf. base.css). */
  setArmed(armed: boolean) { this.root.classList.toggle("is-unarmed", !armed); }

  private renderTable(md: string | null) {
    this.qTable.replaceChildren();
    this.qTable.hidden = !md;
    if (!md) return;
    const t = parseMarkdownTable(md);
    if (!t) { this.qTable.append(...splitFences(md).map(p => h("pre", p.code ? "hud-question__code" : "hud-question__raw", p.text))); return; } // pas un tableau : souvent un bloc de code ```
    const table = h("table");
    const thead = h("thead"), trh = h("tr");
    t.head.forEach(c => trh.append(h("th", "", c)));
    thead.append(trh);
    const tbody = h("tbody");
    t.rows.forEach(r => { const tr = h("tr"); r.forEach(c => tr.append(h("td", "", c))); tbody.append(tr); });
    table.append(thead, tbody);
    this.qTable.append(table);
  }

  setStats(s: StatsView) {
    this.stats.score.value.textContent = String(s.score);
    this.stats.streak.value.textContent = String(s.streak);
    this.stats.remaining.value.textContent = String(s.remaining);
    this.fill.parentElement!.style.setProperty("--progress", String(Math.max(0, Math.min(1, s.progress))));
    this.progress.setAttribute("aria-valuenow", String(Math.round(s.progress * 100)));
    const key = `${s.lives}/${s.maxLives}`;
    if (key === this.livesKey) return;
    this.livesKey = key;
    this.lives.replaceChildren();
    this.lives.setAttribute("role", "img");
    this.lives.setAttribute("aria-label", `${this.lives.getAttribute("data-label") ?? "Vies"} : ${Math.max(0, s.lives)} sur ${s.maxLives}`);
    if (s.maxLives > 10) {
      this.lives.append(h("span", "life", undefined, { "data-full": "true" }), h("span", "hud-lives__count", `× ${Math.max(0, s.lives)}`));
    } else {
      for (let i = 0; i < s.maxLives; i++) this.lives.append(h("span", "life", undefined, { "data-full": String(i < s.lives) }));
    }
  }

  /** Barre de temps du mode Contre-la-montre : `frac` 0..1 (restant), null = masquée. */
  private timerShown = { frac: NaN, secs: NaN, urgent: "" };
  setTimer(frac: number | null, seconds = 0) {
    this.timerEl.hidden = frac === null;
    if (frac === null) { this.timerShown.frac = NaN; return; }
    // Mises à jour DOM seulement quand le rendu visible change (0,3 % de barre, seconde entière) : pas de recalcul de style à chaque image.
    const f = Math.max(0, Math.min(1, frac)), ts = this.timerShown, secs = Math.max(0, Math.ceil(seconds));
    if (!(Math.abs(f - ts.frac) >= 0.003) && secs === ts.secs && f !== 0 && f !== 1) return;
    ts.frac = f;
    this.timerEl.style.setProperty("--timer", String(f));
    const urgent = String(f < 0.25);
    if (urgent !== ts.urgent) { ts.urgent = urgent; this.timerEl.dataset.urgent = urgent; }
    this.timerEl.setAttribute("aria-valuenow", String(Math.round(f * 100)));
    if (secs !== ts.secs) { ts.secs = secs; this.timerLabel.textContent = `${secs} s`; }
  }

  /** Opacité (0..1) du voile noir de transition. */
  private fadeShown = -1;
  setFade(alpha: number) {
    const a = Math.max(0, Math.min(1, alpha));
    if (a === this.fadeShown) return;
    this.fadeShown = a;
    this.fadeEl.style.opacity = String(a);
  }

  /** Texte COMPLET de la cible visée ; null = rien de visé. */
  setInspect(t: { letter: string; label: string } | null) {
    if (!t) { this.inspect.hidden = true; return; }
    if (this.inspectText.textContent !== t.label || this.inspectLetter.textContent !== t.letter) {
      this.inspectLetter.textContent = t.letter;
      this.inspectText.textContent = t.label;
      this.inspect.scrollTop = 0;
    }
    this.inspect.hidden = false;
  }

  showFeedback(f: FeedbackView) {
    this.feedback.dataset.result = f.ok ? "ok" : "ko";
    this.fbTitle.textContent = f.title;
    this.fbDetail.textContent = f.detail;
    this.fbDetail.hidden = !f.detail;
    this.fbAnswers.replaceChildren(...f.answers.map(a => h("li", "", a)));
    this.fbAnswers.setAttribute("aria-label", f.answers.length > 1 ? "Bonnes réponses" : "Bonne réponse");
    this.fbExplain.replaceChildren(...inlineNodes(f.explanation ?? ""));
    this.fbExplain.hidden = !f.explanation;
    this.feedback.hidden = false;
    this.feedback.scrollTop = 0;
  }
  hideFeedback() { this.feedback.hidden = true; delete this.feedback.dataset.result; }

  showError(message: string) { this.errorMsg.textContent = message; this.error.hidden = false; this.errorBtn.focus({ preventScroll: true }); }
  hideError() { this.error.hidden = true; }

  toast(message: string, ms = 1600) {
    // Démasquer AVANT d'écrire : un texte posé dans une live region en display:none n'est pas toujours annoncé.
    this.toastEl.hidden = false;
    this.toastEl.textContent = message;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => { this.toastEl.hidden = true; }, ms);
  }

  flash(result: "ok" | "ko") {
    // Réinitialisation puis reflow : permet de rejouer l'animation CSS si deux flashs s'enchaînent.
    this.flashEl.removeAttribute("data-result");
    void this.flashEl.offsetWidth;
    this.flashEl.dataset.result = result;
    clearTimeout(this.flashTimer);
    this.flashTimer = window.setTimeout(() => this.flashEl.removeAttribute("data-result"), 500);
  }

  hitMarker() {
    this.cross.dataset.hit = "true";
    clearTimeout(this.hitTimer);
    this.hitTimer = window.setTimeout(() => delete this.cross.dataset.hit, 140);
  }

  dispose() {
    this.unbind(); // écouteurs globaux (molette, PgHaut/PgBas)
    clearTimeout(this.toastTimer); clearTimeout(this.flashTimer); clearTimeout(this.hitTimer);
    this.root.remove();
  }
}
