import "./styles/base.css";
import { api } from "./api/client";
import { Game } from "./engine/game";
import { Hud, h } from "./engine/hud";
import { Input, type InputCallbacks } from "./engine/input";
import { createStage, type Stage } from "./engine/scene";
import { Screens } from "./engine/screens";
import { DEFAULT_THEME, THEME_IDS, THEMES, type Theme, type ThemeId } from "./themes";

const THEME_KEY = "mire:theme";

function storedTheme(): ThemeId {
  try {
    const id = localStorage.getItem(THEME_KEY);
    if (id && (THEME_IDS as string[]).includes(id)) return id as ThemeId;
  } catch { /* stockage bloqué (navigation privée…) : thème par défaut */ }
  return DEFAULT_THEME;
}
function saveTheme(id: ThemeId) {
  try { localStorage.setItem(THEME_KEY, id); } catch { /* idem */ }
}

/** data-theme sur <html> + chargement des polices du thème. Résout quand la police des canvas est prête. */
let fontsLink: HTMLLinkElement | null = null;
function applyThemeDom(theme: Theme): Promise<void> {
  document.documentElement.dataset.theme = theme.id;
  fontsLink?.remove();
  fontsLink = null;
  if (!theme.fontsHref) return Promise.resolve();
  const link = h("link", "", undefined, { rel: "stylesheet", href: theme.fontsHref });
  fontsLink = link;
  document.head.append(link);
  // Les canvas ne se repeignent pas seuls : on attend la feuille puis la police avant de laisser le jeu repeindre.
  return new Promise<void>(resolve => {
    const done = () => { void document.fonts?.load(`40px ${theme.canvasFont}`).catch(() => {}).finally(resolve); };
    link.addEventListener("load", done, { once: true });
    link.addEventListener("error", () => resolve(), { once: true }); // hors ligne : police de repli, le jeu reste jouable
  });
}

function fatal(app: HTMLElement, message: string) {
  const s = h("section", "screen");
  const p = h("div", "panel screen__panel");
  p.append(h("h1", "screen__title", "Mire"), h("p", "", message));
  s.append(p);
  app.append(s);
}

function boot() {
  const app = document.getElementById("app")!;
  const themeId = storedTheme();
  const theme = THEMES[themeId];
  const fontsReady = applyThemeDom(theme);

  let stage: Stage;
  try {
    stage = createStage(app, theme);
  } catch {
    fatal(app, "Impossible d'initialiser l'affichage 3D (WebGL). Essayez un autre navigateur ou activez l'accélération matérielle.");
    return;
  }

  const callbacks = {} as InputCallbacks; // rempli après la création du jeu (dépendance circulaire Input ↔ Game)
  const hud = new Hud(app);
  const input = new Input(stage.canvas, app, callbacks);
  const screens = new Screens(app, THEME_IDS.map(id => THEMES[id]), themeId);
  const game = new Game({ stage, screens, hud, input, api });
  Object.assign(callbacks, game.inputCallbacks);
  game.setVolume(screens.volume); // volume mémorisé (localStorage) appliqué avant la première partie
  screens.onVolume = v => game.setVolume(v);

  void fontsReady.then(() => game.repaint());

  screens.onTheme = id => {
    if (id === stage.theme.id) return;
    saveTheme(id);
    const next = THEMES[id];
    const ready = applyThemeDom(next);
    game.applyTheme(next); // dispose du monde précédent puis buildWorld du nouveau
    screens.setActiveTheme(id);
    void ready.then(() => game.repaint());
  };

  async function loadBanks() {
    screens.setBusy(true);
    screens.setStatus({ text: "Chargement des banques de questions…" });
    try {
      screens.setBanks(await api.getBanks());
    } catch (e) {
      screens.setBanks([]);
      screens.setStatus({ text: e instanceof Error ? e.message : "Impossible de charger les banques.", retry: true });
    }
  }
  screens.onRetryBanks = () => void loadBanks();
  screens.show("menu");
  void loadBanks();

  // Hook de test : n'existe pas dans le build de production (import.meta.env.DEV est remplacé par false par Vite).
  if (import.meta.env.DEV) (window as unknown as { __arena: unknown }).__arena = game.debug();
}

boot();
