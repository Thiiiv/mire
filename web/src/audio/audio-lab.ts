/**
 * Labo audio : rend la musique et les effets de chaque thème avec OfflineAudioContext (aucun son émis) et mesure.
 * `?auto=1` lance la mesure au chargement ; résultats dans `window.__audioLab`. Section « live » pour écouter.
 */
import { createCartoonMusic } from "../themes/cartoon/music";
import { createCartoonSfx } from "../themes/cartoon/sfx";
import { createHorrorMusic, type HorrorEvent } from "../themes/horror/music";
import { createHorrorSfx } from "../themes/horror/sfx";
import type { Sfx } from "../themes/types";
import { analyze, type Analysis } from "./analysis";
import { getBus, type Music } from "./kit";

const SR = 44100;
const SECONDS = 60;
type ThemeKey = "horror" | "cartoon";
interface Scenario { name: string; tension: (t: number) => number }
const SCENARIOS: Scenario[] = [
  { name: "t=0", tension: () => 0 }, { name: "t=0.5", tension: () => 0.5 }, { name: "t=1", tension: () => 1 },
  { name: "rampe 0→1", tension: (t) => t / SECONDS },
];

export interface MusicResult { theme: ThemeKey; scenario: string; a: Analysis; eventsPerMin: number; kinds: Record<string, number>; renderMs: number; bpm?: number }
export interface EventResult { kind: HorrorEvent; a: Analysis; bedDb: number }
export interface SfxResult { theme: ThemeKey; name: string; a: Analysis; /** énergie gauche - droite (dB) */ lrDb: number }

function makeMusic(theme: ThemeKey, ac: OfflineAudioContext, seed: number): Music {
  const bus = getBus(ac);
  return theme === "horror" ? createHorrorMusic(ac, bus, { seed, manual: true }) : createCartoonMusic(ac, bus, { seed, manual: true });
}

export async function renderMusic(theme: ThemeKey, sc: Scenario, seed: number, seconds = SECONDS): Promise<MusicResult> {
  const ac = new OfflineAudioContext(2, SR * seconds, SR);
  const m = makeMusic(theme, ac, seed);
  const kinds: Record<string, number> = {};
  m.onEvent = (_t, k) => { kinds[k] = (kinds[k] ?? 0) + 1; };
  const t0 = performance.now();
  m.setTension(sc.tension(0), 0);
  m.start();
  m.advance(0);
  // Planification par tranches de 0,5 s via suspend() : comme en temps réel (lookahead), pas tout le morceau d'un coup
  // (sinon le coût de rendu devient quadratique : tous les nœuds futurs existent dès le départ).
  for (let at = 0.5; at < seconds; at += 0.5) {
    void ac.suspend(at).then(() => { m.setTension(sc.tension(at)); m.advance(ac.currentTime); return ac.resume(); });
  }
  const buf = await ac.startRendering();
  const a = analyze(buf.getChannelData(0), buf.getChannelData(1), SR);
  const total = Object.values(kinds).reduce((x, y) => x + y, 0);
  return { theme, scenario: sc.name, a, eventsPerMin: (total / seconds) * 60, kinds, renderMs: performance.now() - t0 };
}

const SFX_CASES: { name: string; play(s: Sfx): void }[] = [
  { name: "shoot", play: s => s.shoot() }, { name: "hit", play: s => s.hit() }, { name: "select", play: s => s.select() },
  { name: "wrong", play: s => s.wrong() }, { name: "ui", play: s => s.ui() }, { name: "step", play: s => s.step?.() },
  { name: "correct×1", play: s => s.correct(1) }, { name: "correct×3", play: s => s.correct(3) }, { name: "correct×5", play: s => s.correct(5) },
  { name: "hit pan -1", play: s => s.hit(-1) }, { name: "hit pan +1", play: s => s.hit(1) },
];
export async function renderSfx(theme: ThemeKey, c: (typeof SFX_CASES)[number]): Promise<SfxResult> {
  const ac = new OfflineAudioContext(2, SR * 3, SR);
  const sfx = (theme === "horror" ? createHorrorSfx : createCartoonSfx)(() => ac as unknown as AudioContext);
  c.play(sfx);
  const buf = await ac.startRendering();
  const e = (ch: number): number => buf.getChannelData(ch).reduce((x, v) => x + v * v, 0);
  return { theme, name: c.name, a: analyze(buf.getChannelData(0), buf.getChannelData(1), SR), lrDb: 10 * Math.log10((e(0) + 1e-12) / (e(1) + 1e-12)) };
}

const HORROR_EVENTS: HorrorEvent[] = ["creak", "drip", "thud", "whisper", "gust", "buzz", "box", "cluster"];
/** Un événement horreur seul : (rendu avec événement) − (rendu du lit seul) = sa contribution exacte. */
export async function renderHorrorEvents(): Promise<EventResult[]> {
  const render = async (kind: HorrorEvent | null): Promise<AudioBuffer> => {
    const ac = new OfflineAudioContext(2, SR * 12, SR);
    const m = createHorrorMusic(ac, getBus(ac), { seed: 1, manual: true, bedOnly: true });
    m.setTension(0.5, 0); m.start(); m.advance(0);
    if (kind) m.trigger(kind, 4);
    return ac.startRendering();
  };
  const base = await render(null), out: EventResult[] = [];
  const baseA = analyze(base.getChannelData(0), base.getChannelData(1), SR);
  for (const kind of HORROR_EVENTS) {
    const ev = await render(kind);
    const diff = [0, 1].map((c) => { const d = new Float32Array(ev.length), a = ev.getChannelData(c), b = base.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = a[i]! - b[i]!; return d; });
    out.push({ kind, a: analyze(diff[0]!, diff[1], SR), bedDb: baseA.rmsDb });
  }
  return out;
}

const f = (x: number, d = 2): string => (Number.isFinite(x) ? x.toFixed(d) : String(x));
const pct = (x: number): string => `${(x * 100).toFixed(0)}%`;

function renderTables(music: MusicResult[], sfx: SfxResult[], events: EventResult[] = []): void {
  const mt = document.getElementById("music")!;
  mt.innerHTML = "<tr><th>thème / scénario</th><th>pic</th><th>RMS dBFS</th><th>RMS actif</th><th>NaN</th><th>clip</th><th>centroïde Hz</th><th>bandes &lt;200/200-800/0,8-3k/&gt;3k</th><th>évts/min</th><th>silence max s</th><th>creux max s</th><th>corr 8 s (max)</th><th>décalage s</th><th>corr médium</th><th>rendu ms</th></tr>" +
    music.map((r) => `<tr><td>${r.theme} ${r.scenario}</td><td class="${r.a.peak > 0.9 + 1e-6 ? "bad" : "ok"}">${f(r.a.peak, 3)}</td><td>${f(r.a.rmsDb, 1)}</td><td>${f(r.a.activeRmsDb, 1)}</td><td class="${r.a.nanCount ? "bad" : "ok"}">${r.a.nanCount}</td><td class="${r.a.clipped ? "bad" : "ok"}">${r.a.clipped}</td><td>${f(r.a.centroidHz, 0)}</td><td>${pct(r.a.bands.low)}/${pct(r.a.bands.lowMid)}/${pct(r.a.bands.mid)}/${pct(r.a.bands.high)}</td><td>${f(r.eventsPerMin, 0)}</td><td>${f(r.a.maxSilence)}</td><td>${f(r.a.maxQuiet)}</td><td>${f(r.a.corrMax)}</td><td>${f(r.a.corrLagSec, 1)}</td><td>${f(r.a.corrMid)} @${f(r.a.corrMidLagSec, 1)} s</td><td>${f(r.renderMs, 0)}</td></tr>`).join("");
  const st = document.getElementById("sfx")!;
  st.innerHTML = "<tr><th>effet</th><th>pic</th><th>RMS actif dBFS</th><th>NaN</th><th>centroïde Hz</th></tr>" +
    sfx.map((r) => `<tr><td>${r.theme} ${r.name}</td><td class="${r.a.peak > 0.9 + 1e-6 ? "bad" : "ok"}">${f(r.a.peak, 3)}</td><td>${f(r.a.activeRmsDb, 1)}</td><td>${r.a.nanCount}</td><td>${f(r.a.centroidHz, 0)}</td></tr>`).join("");
  const et = document.getElementById("events")!;
  et.innerHTML = "<tr><th>événement horreur (seul)</th><th>pic</th><th>RMS actif dBFS</th><th>lit seul RMS</th><th>centroïde Hz</th><th>NaN</th></tr>" +
    events.map((r) => `<tr><td>${r.kind}</td><td>${f(r.a.peak, 3)}</td><td>${f(r.a.activeRmsDb, 1)}</td><td>${f(r.bedDb, 1)}</td><td>${f(r.a.centroidHz, 0)}</td><td>${r.a.nanCount}</td></tr>`).join("");
}

declare global { interface Window { __audioLab?: { music: MusicResult[]; sfx: SfxResult[]; events: EventResult[]; done: boolean }; runAudioLab?: () => Promise<void>; runAudioLong?: (theme?: ThemeKey, seconds?: number) => Promise<MusicResult>; lab?: unknown } }

async function runAll(): Promise<void> {
  const status = document.getElementById("status")!;
  const music: MusicResult[] = [], sfx: SfxResult[] = [], events: EventResult[] = [];
  window.__audioLab = { music, sfx, events, done: false };
  try {
    for (const theme of ["horror", "cartoon"] as const) {
      for (const sc of SCENARIOS) {
        status.textContent = `rendu ${theme} ${sc.name}…`;
        music.push(await renderMusic(theme, sc, 12345));
        renderTables(music, sfx);
      }
    }
    for (const theme of ["horror", "cartoon"] as const) for (const c of SFX_CASES) sfx.push(await renderSfx(theme, c));
    events.push(...(await renderHorrorEvents()));
    renderTables(music, sfx, events);
    status.textContent = "terminé";
  } catch (e) {
    status.textContent = `erreur : ${String(e)}`;
    (window.__audioLab as { error?: string }).error = String(e instanceof Error ? e.stack : e);
  }
  window.__audioLab.done = true;
}
window.runAudioLab = runAll;
/** Rendu long (4 min, tension 0,2) : vérifie creux (hush), non-répétition sur de longues durées. */
window.runAudioLong = async (theme: ThemeKey = "horror", seconds = 240): Promise<MusicResult> => renderMusic(theme, { name: `t=0.2 (${seconds} s)`, tension: () => 0.2 }, 777, seconds);
document.getElementById("run")!.addEventListener("click", () => { void runAll(); });

// ── écoute en direct (geste utilisateur requis) ──────────────────────────────────────────────────────────────
let live: AudioContext | null = null;
const getLive = (): AudioContext => (live ??= new AudioContext());
const liveRow = document.getElementById("live")!;
for (const theme of ["horror", "cartoon"] as const) {
  const sfx: Sfx = (theme === "horror" ? createHorrorSfx : createCartoonSfx)(getLive);
  const box = document.createElement("div"); box.className = "row";
  box.append(Object.assign(document.createElement("b"), { textContent: theme }));
  const btn = (label: string, fn: () => void): void => { const b = document.createElement("button"); b.textContent = label; b.onclick = fn; box.append(b); };
  btn("ambiance ▶", () => sfx.startAmbience()); btn("ambiance ■", () => sfx.stopAmbience());
  for (const c of SFX_CASES) btn(c.name, () => c.play(sfx));
  const tension = document.createElement("input"); tension.type = "range"; tension.min = "0"; tension.max = "1"; tension.step = "0.01"; tension.value = "0";
  tension.oninput = () => sfx.setTension?.(Number(tension.value));
  const vol = document.createElement("input"); vol.type = "range"; vol.min = "0"; vol.max = "1"; vol.step = "0.01"; vol.value = "0.7";
  vol.oninput = () => sfx.setVolume?.(Number(vol.value));
  box.append("tension", tension, "volume", vol);
  liveRow.append(box);
}
if (new URLSearchParams(location.search).get("auto") === "1") void runAll();
