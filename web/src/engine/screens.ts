import type { BankSummary } from "@mire/shared";
import type { Theme, ThemeId, ThemeLabels } from "../themes/types";
import { CHANGELOG, KIND_LABEL, formatDate, hasUnseen, markSeen, readSeen } from "../changelog";
import { h } from "./hud";
import { DEFAULT_MODE, MODE_IDS, MODES, type ModeId } from "./modes";

export interface MenuSettings { bank: string; topic: string | null; count: number; lives: number; mode: ModeId; essential: boolean }
export interface EndSummary { win: boolean; score: number; right: number; asked: number; bestStreak: number; review: string[]; essential: boolean }

const COUNTS = [10, 20, 30, 50];
const ALL = 0; // « toutes » : valeur sentinelle de l'option, résolue en nombre au moment de jouer

let uid = 0;
function field(label: string, control: HTMLElement): HTMLElement {
  const id = `f${++uid}`;
  control.id = id;
  const wrap = h("div", "field");
  wrap.append(h("label", "field__label", label, { for: id }), control);
  return wrap;
}

const VOLUME_KEY = "mire:volume";
const DEFAULT_VOLUME = 0.7;

function readVolume(): number {
  try {
    const v = Number(localStorage.getItem(VOLUME_KEY));
    if (localStorage.getItem(VOLUME_KEY) !== null && Number.isFinite(v)) return Math.max(0, Math.min(1, v));
  } catch { /* stockage bloqué : volume par défaut */ }
  return DEFAULT_VOLUME;
}

function readStored(): Partial<MenuSettings> {
  try { return JSON.parse(localStorage.getItem("mire:settings") ?? "{}") as Partial<MenuSettings>; } catch { return {}; }
}
function writeStored(s: MenuSettings) {
  try { localStorage.setItem("mire:settings", JSON.stringify(s)); } catch { /* stockage indisponible : on s'en passe */ }
}

/** Menu, pause, fin de partie. Les écrans sont des <section class="screen"> exclusifs (un seul visible à la fois). */
export class Screens {
  readonly menuEl = h("section", "screen", undefined, { id: "menu", "aria-labelledby": "menu-title" });
  readonly pauseEl = h("section", "screen", undefined, { id: "pause", "aria-labelledby": "pause-title" });
  readonly endEl = h("section", "screen", undefined, { id: "end", "aria-labelledby": "end-title" });
  readonly newsEl = h("section", "screen", undefined, { id: "news", "aria-labelledby": "news-title" });

  private logo = h("img", "menu__logo", undefined, { alt: "Mire", hidden: "" });
  private title = h("h1", "screen__title", undefined, { id: "menu-title" });
  private tagline = h("p", "screen__tagline");
  private themeGroup = h("div", "segmented", undefined, { role: "radiogroup", "aria-label": "Ambiance" });
  private modeGroup = h("div", "segmented segmented--stack", undefined, { role: "radiogroup", "aria-labelledby": "lbl-mode", "aria-describedby": "mode-desc" });
  private modeDesc = h("p", "screen__help", undefined, { id: "mode-desc" });
  private modeBtns = new Map<ModeId, HTMLButtonElement>();
  private mode: ModeId = DEFAULT_MODE;
  private levelField = h("div", "field");
  private levelGroup = h("div", "segmented", undefined, { role: "radiogroup", "aria-labelledby": "lbl-level", "aria-describedby": "level-desc" });
  private levelEssBtn = h("button", "segmented__item", "Essentiel", { type: "button", role: "radio", "aria-checked": "true" });
  private levelFullBtn = h("button", "segmented__item", "Complet", { type: "button", role: "radio", "aria-checked": "false" });
  private levelDesc = h("p", "screen__help", "Essentiel écarte les calculs, les numéros de port rares, la syntaxe fine, la lecture de règles et les questions propres aux outils du TP.", { id: "level-desc" });
  private essential = true;
  private volumeIn = h("input", "input", undefined, { type: "range", min: "0", max: "100", step: "5", "aria-label": "Volume" });
  private volumeOut = h("output", "field__value");
  volume = readVolume();
  private bankSel = h("select", "select");
  private topicSel = h("select", "select");
  private countSel = h("select", "select");
  private livesIn = h("input", "input", undefined, { type: "number", min: "1", max: "99", inputmode: "numeric" });
  private status = h("div", "screen__status", undefined, { role: "status", "aria-live": "polite" });
  private statusText = h("p", "screen__status-text");
  private retryBtn = h("button", "btn btn--primary", "Réessayer", { type: "button" });
  readonly playBtn = h("button", "btn btn--primary", "Jouer", { type: "button" });
  private pauseTitle = h("h2", "screen__title", undefined, { id: "pause-title" });
  readonly resumeBtn = h("button", "btn btn--primary", "Reprendre", { type: "button" });
  private pauseMenuBtn = h("button", "btn btn--ghost", "Quitter la partie", { type: "button" });
  private endTitle = h("h2", "screen__title", undefined, { id: "end-title" });
  private endScore = h("p", "end__score");
  private endInfo = h("p", "end__info");
  private endReview = h("div", "end__review");
  private replayBtn = h("button", "btn btn--primary", "Rejouer", { type: "button" });
  private endMenuBtn = h("button", "btn btn--ghost", "Menu", { type: "button" });
  private newsBtn = h("button", "btn btn--ghost news-btn", "Nouveautés", { type: "button" });
  private newsDot = h("span", "news-dot", undefined, { "aria-hidden": "true" });
  private newsSr = h("span", "sr-only", " (nouveau)");
  private newsCloseBtn = h("button", "btn btn--primary", "Retour", { type: "button" });
  private banks: BankSummary[] = [];
  private themeBtns = new Map<ThemeId, HTMLButtonElement>();
  private stored = readStored();

  onPlay: (s: MenuSettings) => void = () => {};
  onTheme: (id: ThemeId) => void = () => {};
  onVolume: (v: number) => void = () => {};
  onRetryBanks: () => void = () => {};
  onResume: () => void = () => {};
  onQuit: () => void = () => {};
  onReplay: () => void = () => {};
  onEndMenu: () => void = () => {};

  constructor(host: HTMLElement, themes: Theme[], activeTheme: ThemeId) {
    for (const t of themes) {
      const b = h("button", "segmented__item", t.name, { type: "button", role: "radio", "aria-checked": String(t.id === activeTheme), title: t.description });
      b.addEventListener("click", () => this.onTheme(t.id));
      this.themeBtns.set(t.id, b);
      this.themeGroup.append(b);
    }
    const storedMode = this.stored.mode;
    if (storedMode && MODE_IDS.includes(storedMode)) this.mode = storedMode;
    for (const id of MODE_IDS) {
      const b = h("button", "segmented__item", MODES[id].name, { type: "button", role: "radio", "aria-checked": String(id === this.mode) });
      b.addEventListener("click", () => this.setMode(id));
      this.modeBtns.set(id, b);
      this.modeGroup.append(b);
    }
    this.modeDesc.textContent = MODES[this.mode].description;
    this.essential = typeof this.stored.essential === "boolean" ? this.stored.essential : true;
    this.levelEssBtn.setAttribute("aria-checked", String(this.essential));
    this.levelFullBtn.setAttribute("aria-checked", String(!this.essential));
    this.levelEssBtn.addEventListener("click", () => this.setLevel(true));
    this.levelFullBtn.addEventListener("click", () => this.setLevel(false));
    this.levelGroup.append(this.levelEssBtn, this.levelFullBtn);
    this.levelField.append(h("span", "field__label", "Niveau", { id: "lbl-level" }), this.levelGroup, this.levelDesc);
    this.levelField.hidden = true;
    this.volumeIn.value = String(Math.round(this.volume * 100));
    this.volumeOut.textContent = `${this.volumeIn.value} %`;
    this.volumeIn.addEventListener("input", () => {
      this.volume = Number(this.volumeIn.value) / 100;
      this.volumeOut.textContent = `${this.volumeIn.value} %`;
      try { localStorage.setItem(VOLUME_KEY, String(this.volume)); } catch { /* idem */ }
      this.onVolume(this.volume);
    });
    this.bankSel.addEventListener("change", () => { this.refreshLevelControl(); this.fillTopics(); this.fillCounts(); });
    this.topicSel.addEventListener("change", () => this.fillCounts());
    this.livesIn.value = String(this.stored.lives ?? 5);

    this.status.append(this.statusText, this.retryBtn);
    this.status.hidden = true;
    this.retryBtn.hidden = true;
    this.retryBtn.addEventListener("click", () => this.onRetryBanks());
    this.playBtn.disabled = true;
    this.playBtn.addEventListener("click", () => this.onPlay(this.read()));

    const themeField = h("div", "field");
    themeField.append(h("span", "field__label", "Ambiance", { id: "lbl-theme" }), this.themeGroup);
    this.themeGroup.setAttribute("aria-labelledby", "lbl-theme");

    const modeField = h("div", "field");
    modeField.append(h("span", "field__label", "Mode de jeu", { id: "lbl-mode" }), this.modeGroup, this.modeDesc);
    const volField = field("Volume", this.volumeIn);
    volField.append(this.volumeOut);
    volField.classList.add("field--inline");

    // Trois zones : en-tête fixe, corps (seul à défiler si la fenêtre est basse) et pied fixe avec le bouton principal.
    const panel = h("div", "panel screen__panel menu-panel");
    const head = h("div", "menu__head"), body = h("div", "menu__body"), foot = h("div", "menu__foot");
    const colA = h("div", "menu__col"), colB = h("div", "menu__col");
    head.append(this.logo, this.title, this.tagline);
    colA.append(themeField, modeField);
    colB.append(field("Banque de questions", this.bankSel), this.levelField, field("Sujet", this.topicSel), field("Nombre de questions", this.countSel), field("Vies", this.livesIn), volField);
    body.append(
      colA, colB,
      h("p", "screen__help help-desktop", "Clic pour tirer, ZQSD / WASD / flèches pour bouger, E pour valider, Échap pour la pause."),
      h("p", "screen__help help-touch", "Joystick à gauche, glisse à droite pour viser, bouton TIR pour tirer."),
    );
    this.newsBtn.append(this.newsDot, this.newsSr);
    this.refreshNewsBadge();
    this.newsBtn.addEventListener("click", () => this.openNews());
    this.newsCloseBtn.addEventListener("click", () => this.closeNews());
    // Écouteur global : le focus peut être sur body après un clic. Screens vit autant que la page.
    window.addEventListener("keydown", e => {
      if (e.key === "Escape" && !this.newsEl.hidden) { e.preventDefault(); this.closeNews(); }
    });
    foot.append(this.status, this.playBtn, this.newsBtn);
    panel.append(head, body, foot);
    this.menuEl.append(panel);

    this.resumeBtn.addEventListener("click", () => this.onResume());
    this.pauseMenuBtn.addEventListener("click", () => this.onQuit());
    const pp = h("div", "panel screen__panel");
    pp.append(this.pauseTitle, this.resumeBtn, this.pauseMenuBtn);
    this.pauseEl.append(pp);

    this.replayBtn.addEventListener("click", () => this.onReplay());
    this.endMenuBtn.addEventListener("click", () => this.onEndMenu());
    const ep = h("div", "panel screen__panel");
    ep.append(this.endTitle, this.endScore, this.endInfo, this.endReview, this.replayBtn, this.endMenuBtn);
    this.endEl.append(ep);

    this.newsEl.append(this.buildNews());

    for (const s of [this.menuEl, this.pauseEl, this.endEl, this.newsEl]) { s.hidden = true; host.append(s); }
  }

  private buildNews(): HTMLElement {
    const panel = h("div", "panel screen__panel news-panel");
    const list = h("div", "news__list", undefined, { role: "region", "aria-label": "Notes de version", tabindex: "0" });
    for (const r of CHANGELOG) {
      const rel = h("article", "news__release");
      const date = h("h3", "news__date");
      date.append(h("time", "", formatDate(r.date), { datetime: r.date }));
      const ul = h("ul", "news__changes");
      for (const c of r.changes) {
        const li = h("li", "news__change");
        li.append(h("span", "news__tag", KIND_LABEL[c.kind], { "data-kind": c.kind }), document.createTextNode(c.text));
        // Chemin relatif au document, comme le logo : marche sous /mire/ (GitHub Pages) et en local. 800×450 : voir Shot.
        if (c.shot) li.append(h("img", "news__shot", undefined, { src: `news/${c.shot.src}`, alt: c.shot.alt, width: "800", height: "450", loading: "lazy", decoding: "async" }));
        ul.append(li);
      }
      rel.append(date, h("p", "news__release-title", r.title), ul);
      list.append(rel);
    }
    panel.append(h("h2", "screen__title", "Nouveautés", { id: "news-title" }), list, this.newsCloseBtn);
    return panel;
  }

  private openNews() { markSeen(); this.refreshNewsBadge(); this.show("news"); }

  private closeNews() { this.show("menu"); this.newsBtn.focus({ preventScroll: true }); } // focus rendu au bouton d'origine

  /** Le point « nouveau » (et son équivalent lecteur d'écran) n'apparaît que si la dernière version n'a pas été vue. */
  refreshNewsBadge() {
    const fresh = hasUnseen(readSeen());
    this.newsDot.hidden = !fresh;
    this.newsSr.hidden = !fresh;
  }

  /** Le logo remplace visuellement le titre, qui reste lu par les lecteurs d'écran. */
  setLogo(src?: string) {
    this.logo.hidden = !src;
    if (src) this.logo.src = src;
    this.title.classList.toggle("sr-only", !!src);
  }

  setLabels(l: ThemeLabels) {
    this.title.textContent = l.title;
    this.tagline.textContent = l.tagline;
    this.playBtn.textContent = l.play;
    this.pauseTitle.textContent = l.pause;
    this.resumeBtn.textContent = l.resume;
    this.replayBtn.textContent = l.retry;
    this.endMenuBtn.textContent = l.backToMenu;
  }

  private setMode(id: ModeId) {
    this.mode = id;
    this.modeBtns.forEach((b, k) => b.setAttribute("aria-checked", String(k === id)));
    this.modeDesc.textContent = MODES[id].description;
    // Mémorisé dès le choix (pas seulement au clic sur « Jouer »).
    this.stored = { ...this.stored, mode: id };
    writeStored(this.stored as MenuSettings);
  }

  private setLevel(essential: boolean) {
    this.essential = essential;
    this.levelEssBtn.setAttribute("aria-checked", String(essential));
    this.levelFullBtn.setAttribute("aria-checked", String(!essential));
    this.stored = { ...this.stored, essential };
    writeStored(this.stored as MenuSettings);
    this.fillTopics(true);
    this.fillCounts();
  }

  private levelVisible(): boolean {
    const b = this.currentBank();
    return !!b && b.topics.some(t => t.essential < t.count);
  }

  private isEssentialActive(): boolean {
    return this.essential && this.levelVisible();
  }

  private refreshLevelControl() {
    const visible = this.levelVisible();
    this.levelField.hidden = !visible;
    if (visible) {
      const essTotal = (this.currentBank()?.topics ?? []).reduce((n, t) => n + t.essential, 0);
      this.levelEssBtn.textContent = `Essentiel (${essTotal})`;
    }
  }

  setActiveTheme(id: ThemeId) { this.themeBtns.forEach((b, k) => b.setAttribute("aria-checked", String(k === id))); }

  /** Un seul écran visible : null masque tout. Le focus passe au bouton principal (navigation clavier / lecteur d'écran). */
  show(which: "menu" | "pause" | "end" | "news" | null) {
    this.menuEl.hidden = which !== "menu";
    this.pauseEl.hidden = which !== "pause";
    this.endEl.hidden = which !== "end";
    this.newsEl.hidden = which !== "news";
    const focus = which === "menu" ? (this.playBtn.disabled ? this.bankSel : this.playBtn) : which === "pause" ? this.resumeBtn : which === "end" ? this.replayBtn : which === "news" ? this.newsCloseBtn : null;
    focus?.focus({ preventScroll: true });
  }

  /** État de chargement/erreur du menu. Avec `retry`, affiche « Réessayer ». */
  setStatus(s: { text: string; retry?: boolean } | null) {
    this.status.hidden = !s;
    this.statusText.textContent = s?.text ?? "";
    this.retryBtn.hidden = !s?.retry;
    this.status.dataset.kind = s?.retry ? "error" : "loading";
    if (s?.retry) this.retryBtn.focus({ preventScroll: true });
  }

  setBusy(busy: boolean) { this.playBtn.disabled = busy || this.banks.length === 0; }

  setBanks(banks: BankSummary[]) {
    this.banks = banks;
    this.bankSel.replaceChildren(...banks.map(b => h("option", "", `${b.name} (${b.questionCount})`, { value: b.slug })));
    if (this.stored.bank && banks.some(b => b.slug === this.stored.bank)) this.bankSel.value = this.stored.bank;
    this.refreshLevelControl();
    this.fillTopics();
    this.fillCounts();
    this.playBtn.disabled = banks.length === 0;
    this.setStatus(banks.length ? null : { text: "Aucune banque de questions n'est disponible pour le moment.", retry: true });
  }

  private currentBank(): BankSummary | undefined { return this.banks.find(b => b.slug === this.bankSel.value); }

  private fillTopics(keepCurrent = false) {
    const b = this.currentBank();
    const ess = this.isEssentialActive();
    const prev = keepCurrent ? this.topicSel.value : (this.stored.topic ?? "");
    const topics = (b?.topics ?? []).filter(t => !ess || t.essential > 0);
    this.topicSel.replaceChildren(
      h("option", "", "Tous les sujets", { value: "" }),
      ...topics.map(t => h("option", "", `${t.name} (${ess ? t.essential : t.count})`, { value: t.name })),
    );
    this.topicSel.value = prev && topics.some(t => t.name === prev) ? prev : "";
  }

  private availableCount(b: BankSummary | undefined, topic: string, fallback: number): number {
    if (!b) return fallback;
    const ess = this.isEssentialActive();
    if (topic) {
      const t = b.topics.find(x => x.name === topic);
      return t ? (ess ? t.essential : t.count) : fallback;
    }
    return ess ? b.topics.reduce((n, t) => n + t.essential, 0) : b.questionCount;
  }

  private fillCounts() {
    const available = this.availableCount(this.currentBank(), this.topicSel.value, 0);
    const opts = COUNTS.filter(c => c < available).map(c => h("option", "", String(c), { value: String(c) }));
    opts.push(h("option", "", `Toutes (${Math.min(available, 200)})`, { value: String(ALL) }));
    const prev = this.countSel.value || String(this.stored.count ?? 20);
    this.countSel.replaceChildren(...opts);
    this.countSel.value = opts.some(o => o.value === prev) ? prev : (opts.find(o => o.value === "20") ?? opts[opts.length - 1]!).value;
  }

  private read(): MenuSettings {
    const topic = this.topicSel.value || null;
    const available = this.availableCount(this.currentBank(), topic ?? "", 20);
    const raw = Number(this.countSel.value);
    const count = raw === ALL ? Math.min(available, 200) : raw;
    const lives = Math.max(1, Math.min(99, Math.round(Number(this.livesIn.value) || 5)));
    this.livesIn.value = String(lives);
    const s: MenuSettings = { bank: this.bankSel.value, topic, count, lives, mode: this.mode, essential: this.isEssentialActive() };
    this.stored = { ...s, count: raw, essential: this.essential };
    writeStored(this.stored as MenuSettings);
    return s;
  }

  showPause(label: string) { this.pauseTitle.textContent = label; this.show("pause"); }

  showEnd(l: ThemeLabels, r: EndSummary) {
    this.endEl.dataset.result = r.win ? "win" : "lose";
    this.endTitle.textContent = r.win ? l.win : l.lose;
    this.endScore.textContent = `${l.score} : ${r.score}`;
    this.endInfo.textContent = `${r.right} bonne${r.right > 1 ? "s" : ""} réponse${r.right > 1 ? "s" : ""} sur ${r.asked} question${r.asked > 1 ? "s" : ""} · meilleure série : ${r.bestStreak}${r.essential ? " · niveau Essentiel" : ""}`;
    this.endReview.replaceChildren();
    if (r.review.length) {
      const ul = h("ul", "end__review-list");
      ul.append(...r.review.map(t => h("li", "", t)));
      this.endReview.append(h("h3", "end__review-title", "À revoir"), ul);
    } else {
      this.endReview.append(h("p", "end__review-title", "Sans-faute !"));
    }
    this.show("end");
  }
}
