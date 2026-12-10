/**
 * MUSIQUE D'AMBIANCE — HORREUR (style Phasmophobia). 100 % procédurale, aucune boucle audio.
 *
 * Intention : une pièce vide, de nuit. On ne « joue » pas un morceau, on laisse vivre un lieu. Cinq couches :
 *  1. Lit permanent : drone de sous-sol (2 dents de scie désaccordées + triangle + quinte basse + sub), le « centre
 *     tonal » dérive tout seul toutes les 1 à 2,5 min (glissando très lent) ; vent (bruit rose filtré, rafales),
 *     ronflement électrique 50/100/150 Hz avec grésillements.
 *  2. Dissonance : des clusters lents (secondes mineures, triton, septième majeure) qui gonflent sur 6-10 s,
 *     tiennent, puis s'éteignent. Plus la tension monte, plus ils sont nombreux et durs.
 *  3. Événements aléatoires, jamais périodiques : craquements de bois, gouttes, coups sourds lointains, chuchotements
 *     (bruit à formants de voyelles, panoramique errant), rafales, grésillements. Tout part dans une grande réverbération.
 *     L'intervalle suit un tirage aléatoire (7,5 s calme → 2,2 s tendu) : aucun motif ne se répète.
 *  4. Boîte à musique : une comptine mineure (type « Frère Jacques ») jouée par fragments à des endroits tirés au
 *     hasard, désaccordée (dérive de ±45 cents), qui ralentit comme un mécanisme qui s'épuise, avec des lames mortes
 *     (certaines notes ne sonnent jamais), des notes avalées au hasard et parfois une note fausse. Elle s'interrompt
 *     souvent en pleine phrase.
 *  5. Cœur : absent quand tout va bien, il apparaît à tension ≥ 0,12 et passe de ~52 à ~130 bpm.
 * Silences : des « creux » (hush) étouffent le lit de 20 dB pendant 8-16 s ; aucun événement n'y est planifié.
 *
 * setTension(t) pilote : densité d'événements, nombre/dureté des clusters, désaccord des drones, tritons, cœur,
 * ouverture du filtre maître (2,2 → 7,5 kHz), quantité de réverbération, niveau du vent et du ronflement.
 * Règles : pas de jumpscare, aucun pic soudain (attaques ≥ 2 ms, plafond de niveau par voix, limiteur en bout de chaîne).
 */
import {
  FADE_OUT, Rack, VoicePool, noiseBuffer, noiseBurst, reverbIR, tone,
  type Bus, type Music, type MusicOptions,
} from "../../audio/kit";
import { LookaheadScheduler } from "../../audio/scheduler";
import { NURSERY_MINOR, Rng, clamp, lerp, mtof, mulberry32 } from "../../audio/theory";

/** Niveau de sortie de la musique (équilibre avec les effets : musique ≈ 18 dB sous eux). */
const OUT_LEVEL = 0.8;
const smooth = (x: number): number => { const c = clamp(x, 0, 1); return c * c * (3 - 2 * c); };

/** Voyelles chuchotées : 3 formants (Hz). */
const VOWELS: readonly (readonly [number, number, number])[] = [
  [800, 1200, 2600], [300, 2300, 3000], [330, 870, 2240], [500, 1000, 2800], [450, 1800, 2700],
];

export type HorrorEvent = "creak" | "drip" | "thud" | "whisper" | "gust" | "buzz" | "box" | "cluster" | "hush";

export interface HorrorMusic extends Music {
  /** Déclenche un événement précis à `time` (mesures du labo, tests manuels). */
  trigger(kind: HorrorEvent, time: number): void;
}

export function createHorrorMusic(ctx: BaseAudioContext, bus: Bus, opts: MusicOptions = {}): HorrorMusic {
  const rng = new Rng(opts.seed !== undefined ? mulberry32(opts.seed) : Math.random);
  const rack = new Rack();
  const pool = new VoicePool(40);
  const t0 = ctx.currentTime;
  let stopped = false;
  let target = 0; // tension demandée
  let ts = 0; // tension lissée (utilisée partout)
  let lastTick = t0;
  const self: HorrorMusic = {
    start: () => {}, stop: () => {}, setTension: () => {}, advance: () => {}, trigger: () => {},
  };
  const emit = (time: number, kind: string): void => self.onEvent?.(time, kind);

  // ── chaîne : couches → dry/reverb → filtre maître → sortie (fondu d'entrée 4 s) ─────────────────────────────
  const out = rack.add(ctx.createGain());
  out.gain.setValueAtTime(0.0001, t0); out.gain.linearRampToValueAtTime(OUT_LEVEL, t0 + 4); out.connect(bus.music);
  const master = rack.add(ctx.createBiquadFilter());
  master.type = "lowpass"; master.frequency.value = 2200; master.Q.value = 0.4; master.connect(out);
  const dry = rack.add(ctx.createGain()); dry.connect(master);
  const conv = rack.add(ctx.createConvolver());
  conv.buffer = reverbIR(ctx, 3.4, rng, { predelay: 0.045, bright: 0.35 });
  const wet = rack.add(ctx.createGain()); wet.gain.value = 0.5; conv.connect(wet); wet.connect(master);
  /** Entrée de couche : sort en direct + envoie `send` vers la réverbération. */
  const layer = (send: number, level = 1): GainNode => {
    const g = rack.add(ctx.createGain()); g.gain.value = level; g.connect(dry);
    if (send > 0) { const s = rack.add(ctx.createGain()); s.gain.value = send; g.connect(s); s.connect(conv); }
    return g;
  };

  const pink = noiseBuffer(ctx, 8, "pink", rng);
  const white = noiseBuffer(ctx, 3, "white", rng);

  // ── 1. lit permanent ────────────────────────────────────────────────────────────────────────────────────
  const ROOTS = [26, 27, 29, 31, 32, 33, 34];
  let rootMidi = rng.pick(ROOTS);
  const duck = rack.add(ctx.createGain()); // « creux » : étouffe le lit
  duck.connect(layer(0.25, 1));
  const droneLp = rack.add(ctx.createBiquadFilter());
  droneLp.type = "lowpass"; droneLp.frequency.value = 230; droneLp.Q.value = 2.2; droneLp.connect(duck);
  interface DroneVoice { osc: OscillatorNode; ratio: number; baseCents: number; gain: GainNode }
  const drones: DroneVoice[] = [];
  const addDrone = (type: OscillatorType, ratio: number, cents: number, level: number): DroneVoice => {
    const osc = rack.src(ctx.createOscillator()); osc.type = type; osc.frequency.value = mtof(rootMidi) * ratio; osc.detune.value = cents;
    const gain = rack.add(ctx.createGain()); gain.gain.value = level;
    osc.connect(gain); gain.connect(droneLp); osc.start(t0);
    const v = { osc, ratio, baseCents: cents, gain }; drones.push(v); return v;
  };
  addDrone("sawtooth", 1, -9, 0.06);
  addDrone("sawtooth", 1, 8, 0.06);
  addDrone("triangle", 2, 3, 0.06);
  addDrone("sine", 1.4983, -14, 0.05); // quinte un peu basse
  const tritone = addDrone("sine", 1.4142 * 2, 0, 0.0001);
  const second = addDrone("sine", 1.0595 * 2, 0, 0.0001);
  // respiration lente du filtre
  const lfo = rack.src(ctx.createOscillator()); lfo.frequency.value = 0.05;
  const lfoG = rack.add(ctx.createGain()); lfoG.gain.value = 55; lfo.connect(lfoG); lfoG.connect(droneLp.frequency); lfo.start(t0);
  // sous-basse
  const sub = rack.src(ctx.createOscillator()); sub.frequency.value = mtof(rootMidi);
  const subG = rack.add(ctx.createGain()); subG.gain.value = 0.1; sub.connect(subG); subG.connect(duck); sub.start(t0);
  const subLfo = rack.src(ctx.createOscillator()); subLfo.frequency.value = 0.037;
  const subLfoG = rack.add(ctx.createGain()); subLfoG.gain.value = 0.05; subLfo.connect(subLfoG); subLfoG.connect(subG.gain); subLfo.start(t0);

  // ronflement électrique 50 / 100 / 150 Hz
  const hum = rack.add(ctx.createGain()); hum.gain.value = 0.35; hum.connect(duck);
  const h50 = rack.src(ctx.createOscillator()); h50.frequency.value = 50;
  const h50g = rack.add(ctx.createGain()); h50g.gain.value = 0.05; h50.connect(h50g); h50g.connect(hum); h50.start(t0);
  const h100 = rack.src(ctx.createOscillator()); h100.type = "sawtooth"; h100.frequency.value = 100;
  const h100f = rack.add(ctx.createBiquadFilter()); h100f.type = "bandpass"; h100f.frequency.value = 220; h100f.Q.value = 3;
  const h100g = rack.add(ctx.createGain()); h100g.gain.value = 0.12; h100.connect(h100f); h100f.connect(h100g); h100g.connect(hum); h100.start(t0);
  const h150 = rack.src(ctx.createOscillator()); h150.frequency.value = 150;
  const h150g = rack.add(ctx.createGain()); h150g.gain.value = 0.025; h150.connect(h150g); h150g.connect(hum); h150.start(t0);

  // vent
  const windSrc = rack.src(ctx.createBufferSource()); windSrc.buffer = pink; windSrc.loop = true;
  const windBp = rack.add(ctx.createBiquadFilter()); windBp.type = "bandpass"; windBp.frequency.value = 420; windBp.Q.value = 0.9;
  const windG = rack.add(ctx.createGain()); windG.gain.value = 1.2;
  windSrc.connect(windBp); windBp.connect(windG); windG.connect(duck); windSrc.start(t0, rng.range(0, 6));
  for (const [fq, depth] of [[0.09, 0.6], [0.13, 0.4]] as const) {
    const l = rack.src(ctx.createOscillator()); l.frequency.value = fq;
    const lg = rack.add(ctx.createGain()); lg.gain.value = depth; l.connect(lg); lg.connect(windG.gain); l.start(t0);
  }
  const windFl = rack.src(ctx.createOscillator()); windFl.frequency.value = 0.07;
  const windFlG = rack.add(ctx.createGain()); windFlG.gain.value = 140; windFl.connect(windFlG); windFlG.connect(windBp.frequency); windFl.start(t0);

  // ── cœur ────────────────────────────────────────────────────────────────────────────────────────────────
  const heartLp = rack.add(ctx.createBiquadFilter()); heartLp.type = "lowpass"; heartLp.frequency.value = 220; heartLp.connect(layer(0.04, 1));
  const heartBus = rack.add(ctx.createGain()); heartBus.gain.value = 1; heartBus.connect(heartLp);

  // entrées des événements (niveau de réverbération propre à chacun)
  // niveaux calibrés par mesure (audio-lab, événements isolés) pour que chaque événement émerge du lit de ~0 à +6 dB
  const inCreak = layer(0.85, 16), inDrip = layer(1.1, 3.2), inThud = layer(0.8, 2), inWhisper = layer(0.9, 16), inBox = layer(0.7, 2.5), inBuzz = layer(0.3, 10), inCluster = layer(0.7, 4);

  // ── événements ──────────────────────────────────────────────────────────────────────────────────────────
  const randomPan = (): number => rng.range(-0.85, 0.85);

  const creak = (t: number): void => {
    const dur = rng.range(0.7, 2.8), f0 = rng.range(55, 140), drift = rng.range(0.75, 1.5);
    if (!pool.acquire(t, t + dur)) return;
    emit(t, "creak");
    const wob = rack.add(ctx.createGain());
    const curve = new Float32Array(14);
    for (let i = 0; i < curve.length; i++) curve[i] = rng.range(0.25, 1);
    wob.gain.setValueCurveAtTime(curve, t, dur);
    wob.connect(inCreak);
    tone(ctx, { type: "sawtooth", f: f0, to: f0 * drift, t, atk: dur * 0.3, dur, vol: 0.5, dest: wob, filter: { type: "bandpass", f: rng.range(300, 800), to: rng.range(450, 1100), q: 12 }, pan: randomPan() });
    noiseBurst(ctx, { buf: white, t, atk: dur * 0.3, dur, vol: 0.05, dest: wob, filter: { type: "bandpass", f: rng.range(900, 1700), q: 6 }, offset: rng.range(0, 1.5) });
  };

  const drip = (t: number): void => {
    if (!pool.acquire(t, t + 1.2)) return;
    emit(t, "drip");
    const f = rng.range(1300, 2600), pan = randomPan();
    const one = (at: number, v: number): void => {
      tone(ctx, { f, to: f * 1.28, t: at, atk: 0.002, dur: 0.13, vol: 0.5 * v, dest: inDrip, pan });
      tone(ctx, { f: f * 2.01, to: f * 2.4, t: at, atk: 0.002, dur: 0.06, vol: 0.16 * v, dest: inDrip, pan });
    };
    one(t, 1);
    if (rng.chance(0.35)) one(t + rng.range(0.3, 0.7), 0.5); // goutte qui retombe
  };

  const thud = (t: number): void => {
    const n = rng.weighted([1, 2, 3], [5, 3, 1]);
    let at = t;
    for (let i = 0; i < n; i++) {
      if (!pool.acquire(at, at + 0.8)) return;
      const v = rng.range(0.55, 0.9), pan = randomPan() * 0.6;
      tone(ctx, { f: rng.range(62, 85), to: 34, t: at, atk: 0.004, dur: 0.55, vol: 0.9 * v, dest: inThud, pan });
      noiseBurst(ctx, { buf: pink, t: at, atk: 0.003, dur: 0.2, vol: 0.45 * v, dest: inThud, filter: { type: "lowpass", f: 260, q: 0.7 }, pan, offset: rng.range(0, 6) });
      at += rng.range(0.28, 0.65);
    }
    emit(t, "thud");
  };

  const whisper = (t: number): void => {
    const syl = 3 + rng.int(5), dur = syl * rng.range(0.22, 0.36);
    if (!pool.acquire(t, t + dur + 0.3, false)) return;
    emit(t, "whisper");
    const src = ctx.createBufferSource(); src.buffer = white; src.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 380;
    const env = ctx.createGain(); env.gain.setValueAtTime(0.0001, t);
    const pan = ctx.createStereoPanner(); pan.pan.setValueAtTime(randomPan(), t); pan.pan.linearRampToValueAtTime(randomPan(), t + dur);
    const nodes: AudioNode[] = [src, hp, env, pan];
    src.connect(hp);
    const bps: BiquadFilterNode[] = [];
    for (const lvl of [1, 0.7, 0.4]) {
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 9;
      const g = ctx.createGain(); g.gain.value = lvl * 2.4;
      hp.connect(bp); bp.connect(g); g.connect(env); bps.push(bp); nodes.push(bp, g);
    }
    env.connect(pan); pan.connect(inWhisper);
    const sylDur = dur / syl;
    for (let i = 0; i < syl; i++) {
      const ts0 = t + i * sylDur, v = rng.pick(VOWELS);
      bps.forEach((bp, k) => { if (i === 0) bp.frequency.setValueAtTime(v[k]!, ts0); else bp.frequency.linearRampToValueAtTime(v[k]!, ts0 + 0.05); });
      env.gain.linearRampToValueAtTime(rng.range(0.06, 0.16), ts0 + sylDur * 0.25);
      env.gain.linearRampToValueAtTime(0.0001, ts0 + sylDur * 0.95);
    }
    for (const n of nodes) rack.add(n);
    src.onended = () => { for (const n of nodes) { try { n.disconnect(); } catch { /* ignore */ } } };
    src.start(t, rng.range(0, 1.5)); src.stop(t + dur + 0.1);
  };

  const gust = (t: number): void => {
    const rise = rng.range(3, 6), fall = rng.range(4, 8), peak = rng.range(3, 5);
    emit(t, "gust");
    windG.gain.setTargetAtTime(peak, t, rise / 3);
    windG.gain.setTargetAtTime(lerp(1, 1.5, ts), t + rise, fall / 3);
    windBp.Q.setTargetAtTime(rng.range(1.4, 3), t, rise / 3);
    windBp.Q.setTargetAtTime(0.9, t + rise, fall / 3);
    // sifflement fin dans la rafale
    if (rng.chance(0.6)) {
      const f = rng.range(520, 1100);
      noiseBurst(ctx, { buf: pink, t, atk: rise, dur: rise + fall, vol: 0.12, dest: inBuzz, filter: { type: "bandpass", f, to: f * rng.range(0.7, 1.4), q: 28 }, pan: randomPan(), offset: rng.range(0, 6) });
    }
  };

  const buzz = (t: number): void => {
    emit(t, "buzz");
    const n = 2 + rng.int(5);
    let at = t;
    for (let i = 0; i < n; i++) {
      const d = rng.range(0.02, 0.12);
      noiseBurst(ctx, { buf: white, t: at, atk: 0.002, dur: d, vol: rng.range(0.1, 0.28), dest: inBuzz, filter: { type: "highpass", f: rng.range(2500, 5500), q: 0.8 }, pan: randomPan() * 0.5, offset: rng.range(0, 2) });
      at += rng.range(0.03, 0.18);
    }
    // le ronflement s'emballe puis retombe
    const lvl = 0.35 + 0.5 * rng.next();
    hum.gain.setTargetAtTime(lvl * (1 + ts), t, 0.03);
    hum.gain.setTargetAtTime(0.35 * (1 + 1.2 * ts), at + 0.05, 0.4);
  };

  // clusters dissonants lents
  let lastCluster = -999;
  const CLUSTER_POOL = [0, 3, 6, 1, 11, 2];
  const cluster = (t: number): void => {
    lastCluster = t;
    const n = 2 + Math.round(3 * ts);
    const rise = rng.range(6, 10), hold = rng.range(6, 12), fall = rng.range(7, 10), total = rise + hold + fall;
    if (!pool.acquire(t, t + total, true)) return;
    emit(t, "cluster");
    const base = rootMidi + 24 + (rng.chance(0.4) ? 12 : 0);
    const shared = ctx.createGain();
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = lerp(700, 1500, ts);
    shared.connect(lp); lp.connect(inCluster);
    const nodes: AudioNode[] = [shared, lp];
    for (let i = 0; i < n; i++) {
      const off = CLUSTER_POOL[i]! + (rng.chance(0.3) ? 12 : 0);
      const o = ctx.createOscillator(); o.type = i % 2 ? "triangle" : "sine";
      const f = mtof(base + off);
      o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 2 ** (rng.range(-1, 1) / 12 * (0.3 + ts)), t + total);
      o.detune.value = rng.range(-12, 12);
      const g = ctx.createGain(); const peak = 0.075 / Math.sqrt(n);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + rise); g.gain.setValueAtTime(peak, t + rise + hold); g.gain.linearRampToValueAtTime(0.0001, t + total);
      const vib = ctx.createOscillator(); vib.frequency.value = rng.range(3, 5.5);
      const vg = ctx.createGain(); vg.gain.value = rng.range(1, 3.5); vib.connect(vg); vg.connect(o.detune);
      o.connect(g); g.connect(shared);
      nodes.push(o, g, vib, vg);
      o.start(t); o.stop(t + total + 0.1); vib.start(t); vib.stop(t + total + 0.1);
      if (i === 0) o.onended = () => { for (const nd of nodes) { try { nd.disconnect(); } catch { /* ignore */ } } };
    }
    for (const nd of nodes) rack.add(nd);
  };

  // boîte à musique
  const dead = new Set<number>(); // lames mortes (intervalles en demi-tons depuis la tonique)
  while (dead.size < 2) dead.add(rng.pick([2, 3, 5, 7, 8]));
  let boxCents = rng.range(-30, 30);
  let lastBox = -999;
  const boxNote = (t: number, midi: number, vel: number): void => {
    const f = mtof(midi), cents = boxCents + rng.range(-6, 6);
    const decay = clamp(2.8 - (midi - 72) * 0.06, 0.8, 2.8);
    tone(ctx, { f, t, atk: 0.002, dur: decay, vol: 0.34 * vel, dest: inBox, detune: cents });
    tone(ctx, { f: f * 2.756, t, atk: 0.002, dur: decay * 0.45, vol: 0.12 * vel, dest: inBox, detune: cents });
    tone(ctx, { f: f * 5.404, t, atk: 0.002, dur: decay * 0.2, vol: 0.05 * vel, dest: inBox, detune: cents });
  };
  /** Joue un fragment ; renvoie sa durée. */
  const box = (t: number): number => {
    lastBox = t;
    emit(t, "box");
    const tonic = 72 + ((rootMidi + (rng.chance(0.3) ? 1 : 0)) % 12);
    const len = 5 + rng.int(18), startIdx = rng.chance(0.4) ? 0 : rng.int(NURSERY_MINOR.length - 4);
    const pMiss = rng.range(0.06, 0.28);
    const beat0 = rng.range(0.4, 0.58);
    let at = t;
    boxCents = clamp(boxCents + rng.range(-12, 12), -45, 45);
    for (let i = 0; i < len && startIdx + i < NURSERY_MINOR.length; i++) {
      const [semi, beats] = NURSERY_MINOR[startIdx + i]!;
      const slow = 1 + 0.55 * (i / len); // le mécanisme ralentit
      const wrong = rng.chance(0.07) ? rng.pick([-1, 1]) : 0;
      const skip = dead.has(((semi % 12) + 12) % 12) || rng.chance(pMiss);
      if (!skip && pool.acquire(at, at + 3)) boxNote(at, tonic + semi + wrong, rng.range(0.55, 1) * (1 - 0.25 * i / len));
      at += beats * beat0 * slow;
    }
    return at - t;
  };

  const trigger = (kind: HorrorEvent, time: number): void => {
    switch (kind) {
      case "creak": creak(time); break;
      case "drip": drip(time); break;
      case "thud": thud(time); break;
      case "whisper": whisper(time); break;
      case "gust": gust(time); break;
      case "buzz": buzz(time); break;
      case "box": box(time); break;
      case "cluster": cluster(time); break;
      case "hush": hush(time, rng.range(8, 16)); break;
    }
  };

  let hushUntil = -1;
  function hush(t: number, len: number): void {
    emit(t, "hush");
    hushUntil = t + len;
    duck.gain.setTargetAtTime(0.1, t, 1);
    duck.gain.setTargetAtTime(1, t + len, 3);
  }

  // ── planificateur d'événements (intervalles aléatoires, jamais périodiques) ────────────────────────────────
  let nextRoot = t0 + rng.range(60, 150);
  let lastKind: HorrorEvent | null = null;
  const KINDS: readonly HorrorEvent[] = ["creak", "drip", "thud", "whisper", "gust", "buzz", "box", "cluster", "hush"];
  const events = new LookaheadScheduler({
    now: () => ctx.currentTime, lookahead: 2.5, intervalMs: 150, manual: opts.manual,
    step: (time, idx, late) => {
      if (late || stopped) return 1;
      if (idx === 0) return rng.range(2.5, 5); // entrée en matière
      if (time < hushUntil) return Math.max(0.5, hushUntil - time);
      if (time > nextRoot) { // le centre tonal dérive
        const prev = rootMidi;
        do rootMidi = rng.pick(ROOTS); while (rootMidi === prev);
        for (const d of drones) d.osc.frequency.setTargetAtTime(mtof(rootMidi) * d.ratio, time, 14);
        sub.frequency.setTargetAtTime(mtof(rootMidi), time, 14);
        nextRoot = time + rng.range(60, 150);
      }
      const w = [
        lerp(3, 2, ts), lerp(3, 1, ts), lerp(1.2, 2.5, ts), lerp(0.6, 3, ts), lerp(1, 1.5, ts), lerp(0.8, 3, ts),
        time - lastBox > lerp(45, 22, ts) ? lerp(0.9, 1.3, ts) : 0,
        time - lastCluster > lerp(24, 12, ts) ? lerp(0.7, 1.6, ts) : 0,
        ts < 0.6 ? lerp(0.5, 0.1, ts) : 0,
      ];
      if (lastKind) w[KINDS.indexOf(lastKind)] = (w[KINDS.indexOf(lastKind)] ?? 0) * 0.25;
      const kind = rng.weighted(KINDS, w);
      lastKind = kind;
      let extra = 0;
      if (kind === "box") extra = box(time);
      else if (kind === "hush") { hush(time, rng.range(8, 16)); return hushUntil - time; }
      else trigger(kind, time);
      return extra + lerp(7.5, 2.2, ts) * rng.range(0.5, 1.6);
    },
  });

  // ── cœur : « lub-dub » qui accélère avec la tension ────────────────────────────────────────────────────────
  const pulse = new LookaheadScheduler({
    now: () => ctx.currentTime, lookahead: 2.5, intervalMs: 150, manual: opts.manual,
    step: (time, _i, late) => {
      if (stopped) return 1;
      if (ts < 0.12) return 0.5;
      const period = lerp(1.15, 0.46, smooth((ts - 0.12) / 0.88)) * (1 + 0.03 * rng.gauss());
      if (late) return period;
      const v = lerp(0.35, 1, smooth(ts));
      if (pool.acquire(time, time + 0.4, true)) {
        emit(time, "heart");
        tone(ctx, { f: 64, to: 38, t: time, atk: 0.008, dur: 0.16, vol: 0.8 * v, dest: heartBus });
        noiseBurst(ctx, { buf: pink, t: time, atk: 0.005, dur: 0.07, vol: 0.4 * v, dest: heartBus, filter: { type: "lowpass", f: 140 }, offset: rng.range(0, 6) });
        const d = time + period * 0.27;
        tone(ctx, { f: 54, to: 34, t: d, atk: 0.008, dur: 0.18, vol: 0.55 * v, dest: heartBus });
        noiseBurst(ctx, { buf: pink, t: d, atk: 0.005, dur: 0.06, vol: 0.25 * v, dest: heartBus, filter: { type: "lowpass", f: 120 }, offset: rng.range(0, 6) });
      }
      return period;
    },
  });

  // ── pilotage continu (à chaque tick) ───────────────────────────────────────────────────────────────────────
  const apply = (now: number): void => {
    const dt = Math.max(0, now - lastTick); lastTick = now;
    ts += (target - ts) * (1 - Math.exp(-dt / 2));
    if (Math.abs(target - ts) < 0.0005) ts = target;
    const at = Math.max(now, ctx.currentTime);
    master.frequency.setTargetAtTime(lerp(2200, 7500, ts), at, 1.5);
    wet.gain.setTargetAtTime(lerp(0.5, 0.85, ts), at, 2);
    drones[0]!.osc.detune.setTargetAtTime(-9 - 22 * ts, at, 3);
    drones[1]!.osc.detune.setTargetAtTime(8 + 22 * ts, at, 3);
    tritone.gain.gain.setTargetAtTime(0.0001 + 0.05 * ts * ts, at, 4);
    second.gain.gain.setTargetAtTime(0.0001 + 0.035 * smooth(ts - 0.2), at, 4);
    droneLp.Q.setTargetAtTime(2.2 + 2 * ts, at, 3);
    if (now > hushUntil) hum.gain.setTargetAtTime(0.35 * (1 + 1.2 * ts), at, 2);
    if (now > hushUntil) windG.gain.setTargetAtTime(lerp(1, 1.5, ts), at, 3);
  };
  const advance = (now: number): void => { apply(now); if (!opts.bedOnly) { events.advanceTo(now); pulse.advanceTo(now); } };
  let timer: ReturnType<typeof setInterval> | null = null, started = false;

  self.start = () => {
    if (stopped || started) return;
    started = true;
    if (ctx.state === "suspended" && "resume" in ctx) void (ctx as AudioContext).resume();
    const now = ctx.currentTime;
    if (!opts.bedOnly) { events.start(now); pulse.start(now + 0.5); }
    if (!opts.manual) timer = setInterval(() => { if (!stopped) apply(ctx.currentTime); }, 250);
  };
  self.stop = () => {
    if (stopped) return;
    stopped = true;
    events.stop(); pulse.stop();
    if (timer) { clearInterval(timer); timer = null; }
    try {
      const t = ctx.currentTime;
      out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(Math.max(0.0001, out.gain.value), t); out.gain.linearRampToValueAtTime(0, t + FADE_OUT);
    } catch { /* contexte fermé */ }
    setTimeout(() => rack.dispose(), (FADE_OUT + 0.1) * 1000);
  };
  self.setTension = (t, at) => {
    target = clamp(Number.isFinite(t) ? t : 0, 0, 1);
    if (at !== undefined) { ts = target; lastTick = at; } // `at` : saute le lissage (état initial du labo)
  };
  self.advance = advance;
  self.trigger = trigger;
  return self;
}
