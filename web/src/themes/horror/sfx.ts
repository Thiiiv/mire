import type { Sfx } from "../types";
import { DEFAULT_VOLUME, getBus, noiseBuffer, noiseBurst, reverbIR, tone, type Bus, type Music } from "../../audio/kit";
import { Rng, clamp, mtof } from "../../audio/theory";
import { comboLevel } from "../combo";
import { createHorrorMusic } from "./music";

/**
 * Effets et ambiance horreur (WebAudio, aucun fichier). Jamais de jumpscare : attaques douces, niveaux bornés,
 * chaîne maître avec compresseur + limiteur (crête ≤ 0,9). La musique vit dans ./music.ts.
 */
interface Ctxt { ac: AudioContext; bus: Bus; noise: AudioBuffer; /** effets secs + petite salle */ out: GainNode; /** effets très réverbérés */ air: GainNode }

export function createHorrorSfx(getAudio: () => AudioContext): Sfx {
  let pendingVolume = DEFAULT_VOLUME;
  let volumeSet = false;
  let tension = 0;
  let ambience: Music | null = null;
  let cur: Ctxt | null = null;

  /** Prépare (une fois par contexte) le bruit, la petite salle et la réverbération des effets. */
  const prepare = (): Ctxt => {
    const ac = getAudio();
    if (ac.state === "suspended") void ac.resume();
    if (cur && cur.ac === ac) return cur;
    const bus = getBus(ac, pendingVolume);
    if (volumeSet) bus.setVolume(pendingVolume);
    const rng = new Rng();
    const conv = ac.createConvolver(); conv.buffer = reverbIR(ac, 2.4, rng, { predelay: 0.02, bright: 0.45 });
    const wet = ac.createGain(); wet.gain.value = 0.55; conv.connect(wet); wet.connect(bus.sfx);
    const mk = (send: number): GainNode => {
      const g = ac.createGain(); g.connect(bus.sfx);
      const s = ac.createGain(); s.gain.value = send; g.connect(s); s.connect(conv); return g;
    };
    return (cur = { ac, bus, noise: noiseBuffer(ac, 2, "white", rng), out: mk(0.3), air: mk(0.9) });
  };
  /** `trim` : gain propre à l'effet (calibré par mesure dans le labo audio : crêtes finales ≈ 0,5-0,6). */
  const guard = (trim: number, fn: (c: Ctxt, t: number, arg?: number) => void) => (arg?: number): void => {
    try {
      const c = prepare();
      const out = c.ac.createGain(), air = c.ac.createGain();
      out.gain.value = trim; air.gain.value = trim; out.connect(c.out); air.connect(c.air);
      setTimeout(() => { out.disconnect(); air.disconnect(); }, 4000);
      fn({ ...c, out, air }, c.ac.currentTime + 0.005, Number.isFinite(arg) ? arg : undefined);
    } catch { /* audio indisponible : silence */ }
  };

  return {
    shoot: guard(5.9, (c, t) => {
      noiseBurst(c.ac, { buf: c.noise, t, atk: 0.002, dur: 0.16, vol: 0.4, dest: c.out, filter: { type: "bandpass", f: 1800, to: 500, q: 0.6 } });
      noiseBurst(c.ac, { buf: c.noise, t, atk: 0.002, dur: 0.1, vol: 0.35, dest: c.out, filter: { type: "lowpass", f: 400, q: 0.7 } });
      tone(c.ac, { f: 130, to: 38, t, atk: 0.003, dur: 0.18, vol: 0.5, dest: c.out });
    }),
    hit: guard(5.9, (c, t, pan) => {
      noiseBurst(c.ac, { buf: c.noise, t, atk: 0.001, dur: 0.05, vol: 0.25, dest: c.out, pan, filter: { type: "highpass", f: 2500, q: 0.8 } });
      tone(c.ac, { type: "triangle", f: 220, to: 90, t, atk: 0.002, dur: 0.09, vol: 0.3, dest: c.out, pan });
      tone(c.ac, { f: 70, to: 40, t, atk: 0.003, dur: 0.22, vol: 0.4, dest: c.out, pan });
    }),
    select: guard(11.3, (c, t, pan) => { // toc sur du bois
      tone(c.ac, { type: "triangle", f: 190, to: 120, t, atk: 0.002, dur: 0.07, vol: 0.35, dest: c.out, pan });
      noiseBurst(c.ac, { buf: c.noise, t, atk: 0.001, dur: 0.05, vol: 0.14, dest: c.out, pan, filter: { type: "bandpass", f: 900, q: 2 } });
    }),
    correct: (streak?: number): void => guard(1.6, (c, t) => { // accord doux : fondamentale, quinte, sixte, neuvième (attaque lente, longue queue)
      const f0 = mtof(55), L = comboLevel(streak ?? 0);
      [[1, 0], [1.5, 0.05], [2, 0.1], [2.25, 0.16], [3, 0.22]].forEach(([r, d], i) =>
        tone(c.ac, { f: f0 * r!, t: t + d!, atk: 0.22, dur: 1.9 - i * 0.1 + 0.15 * L, vol: i === 0 ? 0.13 : 0.085, dest: c.air, detune: i * 2 - 4 }));
      // la série ajoute des harmoniques aiguës (niveau 1 à 4), volume décroissant
      [4, 5, 6, 8].slice(0, L).forEach((h, i) =>
        tone(c.ac, { f: f0 * h, t: t + 0.08 + 0.04 * i, atk: 0.22, dur: 1.5 + 0.15 * L, vol: 0.05 - 0.008 * i, dest: c.air }));
    })(),
    step: (() => { // pas du joueur : bruit sourd + thump, hauteur alternée de ±8 %
      let flip = 1;
      return guard(6.5, (c, t) => {
        const k = (flip = -flip) > 0 ? 1.08 : 0.92;
        noiseBurst(c.ac, { buf: c.noise, t, atk: 0.004, dur: 0.07, vol: 0.12, dest: c.out, filter: { type: "lowpass", f: 180 * k, q: 0.7 } });
        tone(c.ac, { f: 70 * k, to: 45 * k, t, atk: 0.004, dur: 0.09, vol: 0.2, dest: c.out });
      });
    })(),
    wrong: guard(2.7, (c, t) => { // cluster grave
      for (const [f, d] of [[55, 0], [58.3, 4], [77.8, -5]] as const)
        tone(c.ac, { type: "sawtooth", f, to: f * 0.7, t, atk: 0.14, dur: 1, vol: 0.075, dest: c.out, detune: d, filter: { type: "lowpass", f: 420, q: 1.2 } });
      tone(c.ac, { f: 48, to: 32, t, atk: 0.05, dur: 0.8, vol: 0.28, dest: c.out });
      noiseBurst(c.ac, { buf: c.noise, t, atk: 0.2, dur: 0.8, vol: 0.14, dest: c.air, filter: { type: "lowpass", f: 320, to: 120, q: 1 } });
    }),
    ui: guard(13.2, (c, t) => {
      tone(c.ac, { type: "triangle", f: 1500, t, atk: 0.001, dur: 0.03, vol: 0.06, dest: c.out });
      noiseBurst(c.ac, { buf: c.noise, t, atk: 0.001, dur: 0.03, vol: 0.06, dest: c.out, filter: { type: "highpass", f: 3000, q: 1 } });
    }),
    startAmbience: () => {
      if (ambience) return;
      try {
        const c = prepare();
        const m = createHorrorMusic(c.ac, c.bus);
        m.setTension(tension, c.ac.currentTime);
        m.start();
        ambience = m;
      } catch { /* audio indisponible */ }
    },
    stopAmbience: () => {
      const m = ambience; ambience = null;
      try { m?.stop(); } catch { /* ignore */ }
    },
    setTension: (t) => { tension = clamp(Number.isFinite(t) ? t : 0, 0, 1); ambience?.setTension(tension); },
    setVolume: (v) => {
      volumeSet = true;
      pendingVolume = clamp(Number.isFinite(v) ? v : DEFAULT_VOLUME, 0, 1);
      if (cur) cur.bus.setVolume(pendingVolume);
    },
  };
}
