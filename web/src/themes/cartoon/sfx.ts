import type { Sfx } from "../types";
import { DEFAULT_VOLUME, getBus, noiseBuffer, noiseBurst, tone, type Bus, type Music } from "../../audio/kit";
import { Rng, clamp, mtof } from "../../audio/theory";
import { comboLevel } from "../combo";
import { createCartoonMusic } from "./music";

/**
 * Effets cartoon (WebAudio, aucun fichier) : pop de tir, ding en arpège, boing, tick. Timbres ronds et brillants,
 * niveaux bornés ; la musique vit dans ./music.ts. Tout passe par le bus maître (compresseur + limiteur, crête ≤ 0,9).
 */
interface Ctxt { ac: AudioContext; bus: Bus; noise: AudioBuffer; out: GainNode }

export function createCartoonSfx(getAudio: () => AudioContext): Sfx {
  let pendingVolume = DEFAULT_VOLUME;
  let volumeSet = false;
  let tension = 0;
  let ambience: Music | null = null;
  let cur: Ctxt | null = null;

  const prepare = (): Ctxt => {
    const ac = getAudio();
    if (ac.state === "suspended") void ac.resume();
    if (cur && cur.ac === ac) return cur;
    const bus = getBus(ac, pendingVolume);
    if (volumeSet) bus.setVolume(pendingVolume);
    return (cur = { ac, bus, noise: noiseBuffer(ac, 1, "white", new Rng()), out: bus.sfx });
  };
  /** `trim` : gain propre à l'effet (calibré par mesure dans le labo audio : crêtes finales ≈ 0,5-0,6). */
  const guard = (trim: number, fn: (c: Ctxt, t: number, arg?: number) => void) => (arg?: number): void => {
    try {
      const c = prepare();
      const out = c.ac.createGain(); out.gain.value = trim; out.connect(c.out);
      setTimeout(() => out.disconnect(), 4000);
      fn({ ...c, out }, c.ac.currentTime + 0.005, Number.isFinite(arg) ? arg : undefined);
    } catch { /* audio indisponible : silence */ }
  };
  /** Cloche douce : fondamentale + partiels inharmoniques (2,76x ; 5,4x) = « ding » chaleureux. */
  const bell = (c: Ctxt, f: number, t: number, vol: number, dur: number): void => {
    tone(c.ac, { f, t, atk: 0.003, dur, vol, dest: c.out });
    tone(c.ac, { f: f * 2.756, t, atk: 0.003, dur: dur * 0.4, vol: vol * 0.25, dest: c.out });
    tone(c.ac, { f: f * 5.404, t, atk: 0.003, dur: dur * 0.15, vol: vol * 0.1, dest: c.out });
  };

  return {
    shoot: guard(5.5, (c, t) => { // « pop » bulleux
      tone(c.ac, { f: 700, to: 170, t, atk: 0.002, dur: 0.12, vol: 0.5, dest: c.out });
      tone(c.ac, { f: 340, to: 900, t: t + 0.015, atk: 0.004, dur: 0.07, vol: 0.2, dest: c.out });
      tone(c.ac, { type: "triangle", f: 180, to: 80, t, atk: 0.002, dur: 0.1, vol: 0.3, dest: c.out });
      noiseBurst(c.ac, { buf: c.noise, t, atk: 0.001, dur: 0.03, vol: 0.18, dest: c.out, filter: { type: "bandpass", f: 2200, q: 1 } });
    }),
    hit: guard(6.3, (c, t, pan) => { // « bonk » boisé
      tone(c.ac, { f: 640, to: 190, t, atk: 0.002, dur: 0.12, vol: 0.4, dest: c.out, pan });
      tone(c.ac, { type: "triangle", f: 280, to: 140, t, atk: 0.002, dur: 0.09, vol: 0.25, dest: c.out, pan });
      noiseBurst(c.ac, { buf: c.noise, t, atk: 0.001, dur: 0.025, vol: 0.2, dest: c.out, pan, filter: { type: "bandpass", f: 3000, q: 1 } });
    }),
    select: guard(2.5, (c, t, pan) => {
      tone(c.ac, { f: 660, t, atk: 0.003, dur: 0.1, vol: 0.28, dest: c.out, pan });
      tone(c.ac, { f: 990, t: t + 0.07, atk: 0.003, dur: 0.15, vol: 0.28, dest: c.out, pan });
    }),
    correct: guard(1.4, (c, t, streak) => { // ding en arpège ascendant do-mi-sol-do-mi, la dernière note brille ; la série le transpose et l'allonge
      const L = comboLevel(streak ?? 0);
      const notes = [72, 76, 79, 84, 88].map(m => m + L);
      if (L >= 2) notes.push(91 + L);
      notes.forEach((m, i, a) => bell(c, mtof(m), t + i * 0.075, 0.25 * (1 + 0.03 * L), i === a.length - 1 ? 1.3 : 0.5));
    }),
    step: guard(9, (c, t) => { // « pop » étouffé
      tone(c.ac, { type: "triangle", f: 300, to: 140, t, atk: 0.003, dur: 0.06, vol: 0.12, dest: c.out });
      noiseBurst(c.ac, { buf: c.noise, t, atk: 0.001, dur: 0.02, vol: 0.05, dest: c.out, filter: { type: "bandpass", f: 1500, q: 1 } });
    }),
    wrong: guard(2.5, (c, t) => { // boing : sinus qui plonge avec un vibrato de ressort qui s'amortit
      const o = c.ac.createOscillator(), g = c.ac.createGain(), l = c.ac.createOscillator(), lg = c.ac.createGain();
      o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(110, t + 0.5);
      l.frequency.value = 13; lg.gain.setValueAtTime(40, t); lg.gain.exponentialRampToValueAtTime(1, t + 0.5);
      l.connect(lg); lg.connect(o.frequency);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.4, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      o.connect(g); g.connect(c.out);
      o.onended = () => { for (const n of [o, g, l, lg]) { try { n.disconnect(); } catch { /* ignore */ } } };
      o.start(t); o.stop(t + 0.6); l.start(t); l.stop(t + 0.6);
      tone(c.ac, { type: "triangle", f: 210, to: 70, t: t + 0.04, atk: 0.01, dur: 0.4, vol: 0.2, dest: c.out });
    }),
    ui: guard(6.0, (c, t) => {
      tone(c.ac, { f: 1250, to: 1500, t, atk: 0.001, dur: 0.04, vol: 0.2, dest: c.out });
      noiseBurst(c.ac, { buf: c.noise, t, atk: 0.001, dur: 0.012, vol: 0.08, dest: c.out, filter: { type: "highpass", f: 4000 } });
    }),
    startAmbience: () => {
      if (ambience) return;
      try {
        const c = prepare();
        const m = createCartoonMusic(c.ac, c.bus);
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
