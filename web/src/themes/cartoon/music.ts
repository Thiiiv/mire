/**
 * MUSIQUE — CARTOON PASTEL (style Fortnite, version solaire). 100 % procédurale.
 *
 * Intention : une chanson de lobby joyeuse qu'on peut écouter vingt minutes sans reconnaître de boucle.
 *  - Tempo 108-118 bpm (nouveau tempo tiré à chaque section de 8 mesures), léger swing (doubles-croches impaires
 *    raccourcies de 12 %), mesure à 4 temps découpée en 16 pas.
 *  - Harmonie : A = I–vi–IV–V puis variante (V7, ii7, iii…) ; B = IV–V–iii–vi et cousines. Sections A/B toutes les
 *    8 mesures, avec variations tirées à chaque passage. Toutes les 16 mesures, changement de tonalité (do, ré, mi, fa, sol, la).
 *  - Groove synthétisé : grosse caisse (sinus qui chute), clap triple, charleston swingué (ouvert de temps en temps),
 *    basse ronde (sinus + triangle, motifs en 3 variantes), « skank » de pizzicati sur les contretemps. La grosse caisse
 *    fait « pomper » basse/accords/mélodie (ducking), comme dans la pop moderne.
 *  - Mélodies : gamme pentatonique majeure (aucune fausse note possible), notes d'accord sur les temps forts, mouvement
 *    conjoint ailleurs, contour en arche sur 8 mesures, phrases question/réponse qui reprennent le rythme de la première
 *    mesure ; marimba / pizzicato en A, glockenspiel (avec écho) en B, arpèges de glockenspiel en contre-chant à partir
 *    de la 2e section.
 *  - Relances : roulement de claps + toms descendants à la fin de chaque groupe de 4 mesures (toujours avant un
 *    changement de section), cymbale sur le temps 1 des sections.
 *  - Introduction : 2 mesures sans mélodie (batterie + basse), les accords arrivent à la mesure 2.
 *
 * setTension(t) : tempo jusqu'à +10 %, charleston en doubles-croches dès 0,4, shaker dès 0,6, grosse caisse sur tous
 * les temps et relances toutes les 2 mesures dès 0,8 (« plus de percussions près de la fin »).
 */
import {
  FADE_OUT, Rack, VoicePool, noiseBuffer, noiseBurst, reverbIR, tone,
  type Bus, type Music, type MusicOptions,
} from "../../audio/kit";
import { LookaheadScheduler } from "../../audio/scheduler";
import {
  MELODY_RHYTHMS, Rng, SCALES, chordFromDegree, clamp, foldChord, melodyBar, mtof, mulberry32,
  planProgression, swingStepDuration, type Chord, type MelodyNote, type SectionName,
} from "../../audio/theory";

type Lead = "marimba" | "pluck" | "glock";
const KICKS: readonly (readonly number[])[] = [[0, 6, 8, 14], [0, 4, 8, 12], [0, 3, 8, 11]];
/** [pas, demi-tons au-dessus de la fondamentale, durée en pas] */
const BASS_PATTERNS: readonly (readonly (readonly [number, number, number])[])[] = [
  [[0, 0, 3], [3, 0, 1], [6, 12, 2], [8, 0, 3], [11, 7, 1], [14, 12, 2]],
  [[0, 0, 4], [6, 0, 2], [8, 7, 2], [10, 12, 2], [12, 7, 2]],
  [[0, 0, 2], [4, 7, 2], [8, 0, 2], [12, 7, 2], [14, 12, 2]],
];
const SKANKS: readonly (readonly number[])[] = [[2, 6, 10, 14], [6, 14], [3, 6, 11, 14]];
const KEYS = [0, 2, 4, 5, 7, 9];

export interface CartoonMusic extends Music {
  /** Tempo courant en bpm (labo/tests). */
  readonly bpm: number;
}

export function createCartoonMusic(ctx: BaseAudioContext, bus: Bus, opts: MusicOptions = {}): CartoonMusic {
  const rng = new Rng(opts.seed !== undefined ? mulberry32(opts.seed) : Math.random);
  const rack = new Rack();
  const pool = new VoicePool(30);
  const t0 = ctx.currentTime;
  let stopped = false, target = 0, ts = 0, lastTick = t0;
  const emit = (time: number, kind: string): void => self.onEvent?.(time, kind);

  // ── chaîne : (batterie | pump[basse, accords, mélodie]) → compresseur → fondu → bus musique ─────────────────
  const out = rack.add(ctx.createGain());
  out.gain.setValueAtTime(0.0001, t0); out.gain.linearRampToValueAtTime(0.8, t0 + 0.3); out.connect(bus.music);
  const comp = rack.add(ctx.createDynamicsCompressor());
  comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.12; comp.connect(out);
  const drums = rack.add(ctx.createGain()); drums.gain.value = 1; drums.connect(comp);
  const pump = rack.add(ctx.createGain()); pump.connect(comp);
  const bassG = rack.add(ctx.createGain()); bassG.gain.value = 0.7; bassG.connect(pump);
  const chordG = rack.add(ctx.createGain()); chordG.gain.value = 0.9; chordG.connect(pump);
  const leadG = rack.add(ctx.createGain()); leadG.gain.value = 1.2; leadG.connect(pump);
  const conv = rack.add(ctx.createConvolver()); conv.buffer = reverbIR(ctx, 1.3, rng, { predelay: 0.012, bright: 0.8 });
  const wet = rack.add(ctx.createGain()); wet.gain.value = 0.28; conv.connect(wet); wet.connect(comp);
  const send = rack.add(ctx.createGain()); send.gain.value = 0.35; leadG.connect(send); chordG.connect(send); send.connect(conv);
  const white = noiseBuffer(ctx, 2, "white", rng);

  // ── état musical ────────────────────────────────────────────────────────────────────────────────────────
  let tonic = 60, section: SectionName = "A", chords: Chord[] = planProgression("A", rng);
  let baseBpm = rng.range(108, 118), bpmNow = baseBpm;
  let kick = KICKS[0]!, bassPat = BASS_PATTERNS[0]!, skank = SKANKS[0]!, lead: Lead = "marimba";
  let rhythm: readonly number[] = MELODY_RHYTHMS[0]!, firstRhythm = rhythm, melody: MelodyNote[] = [], deg = 2, chord: Chord = chords[0]!;
  const swing = 0.12;
  let arpDir = 1, arpShift = 0;
  let sixteenth = 60 / bpmNow / 4;

  const newBlock = (block: number): void => {
    section = block % 2 === 0 ? "A" : "B";
    chords = planProgression(section, rng);
    baseBpm = rng.range(108, 118);
    kick = rng.pick(KICKS); bassPat = rng.pick(BASS_PATTERNS); skank = rng.pick(SKANKS);
    lead = section === "A" ? rng.pick<Lead>(["marimba", "pluck"]) : rng.pick<Lead>(["glock", "marimba"]);
    if (block > 0 && block % 2 === 0) { const prev = tonic; do tonic = 60 + rng.pick(KEYS); while (tonic === prev); }
  };
  newBlock(0);

  const rootBass = (c: Chord): number => { let m = chordFromDegree(tonic, SCALES.major, c.degree, 3)[0]!; while (m > 47) m -= 12; while (m < 36) m += 12; return m; };

  const beginBar = (bar: number): void => {
    const bb = bar % 8;
    if (bb === 0 && bar > 0) newBlock(bar / 8);
    chord = chords[bb]!;
    // le groove respire : la grosse caisse et la basse changent de motif en cours de section
    if (bb > 0 && bb % 2 === 0 && rng.chance(0.5)) kick = rng.pick(KICKS);
    if (bb === 4 && rng.chance(0.5)) bassPat = rng.pick(BASS_PATTERNS);
    if (bb % 2 === 0 && rng.chance(0.45)) skank = rng.pick(SKANKS);
    arpDir = rng.chance(0.5) ? 1 : -1; arpShift = rng.int(3);
    bpmNow += (baseBpm - bpmNow) * 0.5;
    // rythme : question (bb pair) / réponse (bb impair) ; la reprise (bb=4) rappelle la 1re mesure
    if (bb === 0) { firstRhythm = rng.pick(MELODY_RHYTHMS); rhythm = firstRhythm; }
    else if (bb === 4) rhythm = rng.chance(0.65) ? firstRhythm : rng.pick(MELODY_RHYTHMS);
    else if (bb % 2 === 0) rhythm = rng.pick(MELODY_RHYTHMS);
    else if (rng.chance(0.4)) rhythm = rng.pick(MELODY_RHYTHMS);
    const arch = Math.sin((Math.PI * (bb + 0.5)) / 8);
    const targetDeg = Math.round((section === "A" ? 1 : 2) + arch * (section === "A" ? 4 : 5));
    const pcs = chordFromDegree(tonic, SCALES.major, chord.degree, chord.size).map((m) => m % 12);
    const m = melodyBar({ rng, tonic: tonic + 12, chordPcs: pcs, rhythm, prevDeg: deg, targetDeg, minDeg: -3, maxDeg: 8, resolve: bar % 16 === 15 });
    melody = bar < 2 || (bb === 7 && rng.chance(0.25)) ? [] : m.notes; // intro sans mélodie, respiration occasionnelle
    deg = m.lastDeg;
  };

  // ── voix ────────────────────────────────────────────────────────────────────────────────────────────────
  const kickDrum = (t: number, v: number): void => {
    tone(ctx, { f: 150, to: 46, t, atk: 0.002, dur: 0.2, vol: 0.8 * v, dest: drums });
    noiseBurst(ctx, { buf: white, t, atk: 0.001, dur: 0.012, vol: 0.18 * v, dest: drums, filter: { type: "highpass", f: 2500 } });
    pump.gain.cancelScheduledValues(t); pump.gain.setValueAtTime(1, t);
    pump.gain.linearRampToValueAtTime(0.55, t + 0.012); pump.gain.linearRampToValueAtTime(1, t + 0.17); // ducking
    emit(t, "kick");
  };
  const clap = (t: number, v: number): void => {
    for (let i = 0; i < 3; i++) noiseBurst(ctx, { buf: white, t: t + i * 0.011, atk: 0.001, dur: i === 2 ? 0.1 : 0.03, vol: 0.4 * v, dest: drums, filter: { type: "bandpass", f: 1600, q: 1.1 }, offset: rng.range(0, 1) });
    emit(t, "clap");
  };
  const hat = (t: number, v: number, open: boolean, pan = 0.25): void => {
    noiseBurst(ctx, { buf: white, t, atk: 0.001, dur: open ? 0.2 : 0.04, vol: (open ? 0.2 : 0.17) * v, dest: drums, filter: { type: "highpass", f: 7200, q: 0.6 }, pan, offset: rng.range(0, 1) });
    emit(t, "hat");
  };
  const shaker = (t: number, v: number): void => { noiseBurst(ctx, { buf: white, t, atk: 0.006, dur: 0.07, vol: 0.12 * v, dest: drums, filter: { type: "bandpass", f: 5200, q: 1.4 }, pan: -0.3 }); emit(t, "shaker"); };
  const tom = (t: number, f: number, v: number): void => { tone(ctx, { f, to: f * 0.55, t, atk: 0.003, dur: 0.22, vol: 0.55 * v, dest: drums, pan: f > 170 ? 0.3 : -0.3 }); emit(t, "tom"); };
  const crash = (t: number): void => { noiseBurst(ctx, { buf: white, t, atk: 0.003, dur: 1.3, vol: 0.2, dest: drums, filter: { type: "highpass", f: 5200 }, filter2: { type: "peaking", f: 8000, q: 0.5 } }); emit(t, "crash"); };

  const bassNote = (t: number, midi: number, dur: number, v: number): void => {
    const f = mtof(midi);
    tone(ctx, { f, t, atk: 0.008, dur, vol: 0.55 * v, dest: bassG, curve: "exp" });
    tone(ctx, { type: "triangle", f, t, atk: 0.008, dur: dur * 0.8, vol: 0.3 * v, dest: bassG, filter: { type: "lowpass", f: 600, to: 250 } });
    tone(ctx, { f: f * 2, t, atk: 0.004, dur: 0.09, vol: 0.18 * v, dest: bassG }); // « pluck » du début
    emit(t, "bass");
  };
  const pizz = (t: number, midi: number, v: number, pan: number, dest: AudioNode = chordG): void => {
    tone(ctx, { type: "triangle", f: mtof(midi), t, atk: 0.003, dur: 0.3, vol: 0.16 * v, dest, pan, filter: { type: "lowpass", f: 3200, to: 600 } });
  };
  const marimba = (t: number, midi: number, v: number, pan: number, len = 0.5): void => {
    const f = mtof(midi);
    tone(ctx, { f, t, atk: 0.002, dur: len, vol: 0.4 * v, dest: leadG, pan });
    tone(ctx, { f: f * 4, t, atk: 0.002, dur: 0.1, vol: 0.18 * v, dest: leadG, pan });
    tone(ctx, { f: f * 9.9, t, atk: 0.001, dur: 0.03, vol: 0.05 * v, dest: leadG, pan });
  };
  const glock = (t: number, midi: number, v: number, pan: number): void => {
    const f = mtof(midi + 12);
    tone(ctx, { f, t, atk: 0.002, dur: 1, vol: 0.2 * v, dest: leadG, pan });
    tone(ctx, { f: f * 2.756, t, atk: 0.002, dur: 0.4, vol: 0.07 * v, dest: leadG, pan });
    tone(ctx, { f: f * 5.404, t, atk: 0.002, dur: 0.15, vol: 0.03 * v, dest: leadG, pan });
  };
  const playLead = (t: number, midi: number, v: number): void => {
    if (!pool.acquire(t, t + 1)) return;
    if (lead === "marimba") marimba(t, midi, v, -0.15);
    else if (lead === "pluck") pizz(t, midi, v * 1.4, -0.1, leadG);
    else { glock(t, midi, v, -0.1); if (pool.acquire(t, t + 1)) glock(t + sixteenth * 3, midi, v * 0.35, 0.35); } // écho
    emit(t, "lead");
  };

  // ── un pas de double-croche ─────────────────────────────────────────────────────────────────────────────
  const playStep = (t: number, bar: number, s: number): void => {
    const bb = bar % 8, lastOf4 = bar % 4 === 3, lastOfBlock = bb === 7;
    const fillBar = lastOfBlock || (lastOf4 && (rng.chance(0.55) || ts > 0.8)) || (ts > 0.8 && bar % 2 === 1);
    const inFill = fillBar && s >= 10;

    // grosse caisse
    const kicks = ts > 0.8 ? [0, 4, 8, 12, ...kick.filter((k) => k % 4 !== 0)] : kick;
    if (kicks.includes(s) && !(inFill && s >= 14) && pool.acquire(t, t + 0.25, true)) kickDrum(t, s === 0 ? 1 : 0.85);
    // clap : temps 2 et 4 (+ doublure en tension) ; en relance, roulement
    if (!inFill || s < 12) { if ((s === 4 || s === 12) && pool.acquire(t, t + 0.15, true)) clap(t, 1); if (ts > 0.8 && (s === 7 || s === 15 && !inFill) && pool.acquire(t, t + 0.15)) clap(t, 0.5); }
    if (inFill && s >= 12 && pool.acquire(t, t + 0.15, true)) clap(t, 0.6 + 0.12 * (s - 12));
    if (inFill && (s === 10 || s === 11 || s === 13) && pool.acquire(t, t + 0.3)) tom(t, s === 10 ? 220 : s === 11 ? 170 : 130, 0.9);
    // charleston : croches swinguées, doubles-croches en tension, ouvert sur le « a » du temps 4
    if (s % 2 === 0) { if (!(rng.chance(0.1) && s % 4 !== 0) && pool.acquire(t, t + 0.05)) hat(t, (s % 4 === 0 ? 0.75 : 1) * rng.range(0.75, 1), false); }
    else if (ts > 0.4 && rng.chance(clamp((ts - 0.3) * 1.6, 0, 0.85)) && pool.acquire(t, t + 0.05)) hat(t, 0.45, false);
    if (s === 14 && !inFill && rng.chance(0.4) && pool.acquire(t, t + 0.2)) hat(t, 0.9, true);
    if (ts > 0.6 && s % 4 === 2 && pool.acquire(t, t + 0.1)) shaker(t, 0.6 + ts * 0.5);
    // cymbale d'entrée de section
    if (bb === 0 && s === 0 && bar > 0 && pool.acquire(t, t + 1.3, true)) crash(t);

    // basse
    for (const [step, semi, len] of bassPat) {
      if (step !== s) continue;
      const root = rootBass(chord), note = root + semi > 52 ? root + semi - 12 : root + semi;
      if (pool.acquire(t, t + len * sixteenth, true)) bassNote(t, note, Math.max(0.12, len * sixteenth * 0.95), s === 0 ? 1 : 0.85);
    }
    // accords en « skank » (pizzicato) à partir de la mesure 2
    if (bar >= 2 && skank.includes(s) && !(inFill && s >= 14)) {
      const notes = foldChord(chordFromDegree(tonic, SCALES.major, chord.degree, chord.size), 60);
      notes.forEach((m, i) => { if (pool.acquire(t, t + 0.3)) pizz(t, m, 0.7 - i * 0.05, i % 2 ? 0.3 : -0.3); });
      emit(t, "chord");
    }
    // mélodie
    for (const n of melody) if (n.step === s && !(inFill && s >= 14)) playLead(t, n.midi, n.accent ? 1 : 0.8);
    // contre-chant : arpège de glockenspiel (sections B, puis dès la 2e section)
    if (bar >= 8 && (section === "B" || bar >= 16) && s % 2 === 0 && !(inFill && s >= 12) && rng.chance(0.75)) {
      const arp = chordFromDegree(tonic, SCALES.major, chord.degree, 3).map((m) => 72 + ((m % 12 + 12) % 12));
      if (pool.acquire(t, t + 0.6)) { glock(t, arp[(((s / 2) * arpDir + arpShift + bar) % arp.length + arp.length) % arp.length]!, 0.38, 0.4); emit(t, "arp"); }
    }
  };

  const sched = new LookaheadScheduler({
    now: () => ctx.currentTime, lookahead: 0.6, intervalMs: 40, manual: opts.manual,
    step: (time, idx, late) => {
      const bar = Math.floor(idx / 16), s = idx % 16;
      if (s === 0) beginBar(bar);
      if (!late && !stopped) playStep(time, bar, s);
      const factor = 1 + 0.1 * ts;
      sixteenth = 60 / (bpmNow * factor) / 4;
      return swingStepDuration(s, sixteenth, swing);
    },
  });

  const apply = (now: number): void => {
    const dt = Math.max(0, now - lastTick); lastTick = now;
    ts += (target - ts) * (1 - Math.exp(-dt / 1.5));
    if (Math.abs(target - ts) < 0.0005) ts = target;
  };
  let timer: ReturnType<typeof setInterval> | null = null, started = false;

  const self: CartoonMusic = {
    get bpm() { return bpmNow * (1 + 0.1 * ts); },
    start() {
      if (stopped || started) return;
      started = true;
      if (ctx.state === "suspended" && "resume" in ctx) void (ctx as AudioContext).resume();
      sched.start(ctx.currentTime + 0.08);
      if (!opts.manual) timer = setInterval(() => apply(ctx.currentTime), 100);
    },
    stop() {
      if (stopped) return;
      stopped = true; sched.stop();
      if (timer) { clearInterval(timer); timer = null; }
      try {
        const t = ctx.currentTime;
        out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(Math.max(0.0001, out.gain.value), t); out.gain.linearRampToValueAtTime(0, t + FADE_OUT);
      } catch { /* contexte fermé */ }
      setTimeout(() => rack.dispose(), (FADE_OUT + 0.1) * 1000);
    },
    setTension(t, at) {
      target = clamp(Number.isFinite(t) ? t : 0, 0, 1);
      if (at !== undefined) { ts = target; lastTick = at; } // `at` : saute le lissage (état initial du labo)
    },
    advance(now) { apply(now); sched.advanceTo(now); },
  };
  return self;
}
