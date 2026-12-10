/**
 * Boîte à outils audio partagée : bus maître, bruits, réverbération, voix, nettoyage.
 * Tout est procédural (WebAudio) : aucun fichier audio.
 */
import { clamp, dbToGain, lerp, Rng } from "./theory";

export const DEFAULT_VOLUME = 0.7;
/** La musique passe ~18 dB sous les effets. */
export const MUSIC_BUS_GAIN = dbToGain(-18);
/** Plafond de crête garanti par l'écrêteur final. */
export const PEAK_CEILING = 0.9;

export interface Bus {
  ctx: BaseAudioContext;
  /** Entrée des effets sonores (gain 1). */
  sfx: GainNode;
  /** Entrée de la musique/ambiance (−18 dB). */
  music: GainNode;
  setVolume(v: number): void;
}

const buses = new WeakMap<BaseAudioContext, Bus>();

/** Un bus par contexte : (sfx + musique) → volume → compresseur → limiteur → écrêteur 0,9 → sortie. */
export function getBus(ctx: BaseAudioContext, volume = DEFAULT_VOLUME): Bus {
  const hit = buses.get(ctx);
  if (hit) return hit;
  const sfx = ctx.createGain();
  const music = ctx.createGain(); music.gain.value = MUSIC_BUS_GAIN;
  const mix = ctx.createGain();
  const vol = ctx.createGain(); vol.gain.value = clamp(volume, 0, 1);
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.008; comp.release.value = 0.25;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -4; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.08;
  const clip = ctx.createWaveShaper();
  const curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) curve[i] = clamp((i / 2048 - 1), -PEAK_CEILING, PEAK_CEILING);
  clip.curve = curve; clip.oversample = "none";
  sfx.connect(mix); music.connect(mix); mix.connect(vol); vol.connect(comp); comp.connect(limiter); limiter.connect(clip); clip.connect(ctx.destination);
  const bus: Bus = {
    ctx, sfx, music,
    setVolume(v: number) { vol.gain.setTargetAtTime(clamp(Number.isFinite(v) ? v : DEFAULT_VOLUME, 0, 1), ctx.currentTime, 0.03); },
  };
  buses.set(ctx, bus);
  return bus;
}

export type NoiseColor = "white" | "pink" | "brown";

/** Bruit pré-calculé (normalisé à ~0,8 de crête), assez long pour qu'une boucle ne s'entende pas. */
export function noiseBuffer(ctx: BaseAudioContext, seconds: number, color: NoiseColor, rng: Rng): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0, peak = 1e-6;
    for (let i = 0; i < n; i++) {
      const w = rng.next() * 2 - 1;
      let v = w;
      if (color === "pink") { // filtre de Paul Kellet
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        v = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926;
      } else if (color === "brown") { last = (last + 0.02 * w) / 1.02; v = last * 3.5; }
      d[i] = v; peak = Math.max(peak, Math.abs(v));
    }
    const k = 0.8 / peak;
    for (let i = 0; i < n; i++) d[i] = d[i]! * k;
  }
  return buf;
}

/** Réponse impulsionnelle synthétique : bruit à décroissance exponentielle (−60 dB en `seconds`), de plus en plus sombre. */
export function reverbIR(ctx: BaseAudioContext, seconds: number, rng: Rng, o: { predelay?: number; bright?: number } = {}): AudioBuffer {
  const sr = ctx.sampleRate, n = Math.floor(sr * seconds), pre = Math.floor(sr * (o.predelay ?? 0.03));
  const bright = o.bright ?? 0.5;
  const buf = ctx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr;
      const env = Math.exp((-6.9 * t) / seconds);
      const k = lerp(0.15 + 0.8 * bright, 0.04, clamp(t / seconds, 0, 1));
      lp += ((rng.next() * 2 - 1) - lp) * k;
      d[i] = lp * env * (t < 0.02 ? t / 0.02 : 1);
    }
  }
  return buf;
}

export interface FilterSpec { type: BiquadFilterType; f: number; q?: number; to?: number }

function makeFilter(ctx: BaseAudioContext, spec: FilterSpec, t: number, dur: number): BiquadFilterNode {
  const fl = ctx.createBiquadFilter();
  fl.type = spec.type; fl.Q.value = spec.q ?? 0.7;
  fl.frequency.setValueAtTime(Math.max(20, spec.f), t);
  if (spec.to) fl.frequency.exponentialRampToValueAtTime(Math.max(20, spec.to), t + dur);
  return fl;
}

function release(src: AudioScheduledSourceNode, nodes: AudioNode[]): void {
  src.onended = () => { for (const n of nodes) { try { n.disconnect(); } catch { /* déjà détaché */ } } };
}

function tail(ctx: BaseAudioContext, g: GainNode, dest: AudioNode, pan: number | undefined, nodes: AudioNode[]): void {
  if (pan !== undefined && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); p.connect(dest); nodes.push(p);
  } else g.connect(dest);
}

export interface ToneOpts {
  type?: OscillatorType; f: number; to?: number; t: number; atk?: number; dur: number; vol: number; dest: AudioNode;
  detune?: number; pan?: number; filter?: FilterSpec;
  /** Courbe de décroissance : "exp" (défaut) ou "lin". */
  curve?: "exp" | "lin";
}

/** Une note à enveloppe attaque/décroissance. Les nœuds sont détachés à la fin. */
export function tone(ctx: BaseAudioContext, o: ToneOpts): OscillatorNode {
  const { t, dur } = o, atk = Math.min(o.atk ?? 0.005, dur * 0.8);
  const osc = ctx.createOscillator(); osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(o.f, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  if (o.detune) osc.detune.value = o.detune;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(o.vol, t + atk);
  if (o.curve === "lin") g.gain.linearRampToValueAtTime(0.0001, t + dur); else g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const nodes: AudioNode[] = [osc, g];
  let head: AudioNode = osc;
  if (o.filter) { const fl = makeFilter(ctx, o.filter, t, dur); head.connect(fl); head = fl; nodes.push(fl); }
  head.connect(g);
  tail(ctx, g, o.dest, o.pan, nodes);
  release(osc, nodes);
  osc.start(t); osc.stop(t + dur + 0.05);
  return osc;
}

export interface NoiseOpts {
  buf: AudioBuffer; t: number; atk?: number; dur: number; vol: number; dest: AudioNode;
  filter?: FilterSpec; filter2?: FilterSpec; pan?: number; offset?: number; rate?: number;
}

/** Souffle de bruit filtré avec enveloppe. */
export function noiseBurst(ctx: BaseAudioContext, o: NoiseOpts): AudioBufferSourceNode {
  const { t, dur } = o, atk = Math.min(o.atk ?? 0.005, dur * 0.8);
  const s = ctx.createBufferSource(); s.buffer = o.buf; s.loop = true;
  if (o.rate) s.playbackRate.value = o.rate;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.vol, t + atk); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const nodes: AudioNode[] = [s, g];
  let head: AudioNode = s;
  for (const spec of [o.filter, o.filter2]) if (spec) { const fl = makeFilter(ctx, spec, t, dur); head.connect(fl); head = fl; nodes.push(fl); }
  head.connect(g);
  tail(ctx, g, o.dest, o.pan, nodes);
  release(s, nodes);
  s.start(t, o.offset ?? 0); s.stop(t + dur + 0.05);
  return s;
}

/**
 * Limite le nombre de voix simultanées. `acquire` refuse (sauf voix essentielle) quand le plafond est atteint :
 * on laisse tomber les notes accessoires plutôt que de saturer le CPU.
 */
export class VoicePool {
  private ends: number[] = [];
  constructor(private readonly max: number, private readonly essentialExtra = 8) {}
  acquire(start: number, end: number, essential = false): boolean {
    this.ends = this.ends.filter((e) => e > start);
    if (this.ends.length >= this.max + (essential ? this.essentialExtra : 0)) return false;
    this.ends.push(end);
    return true;
  }
  get active(): number { return this.ends.length; }
}

/** Registre des nœuds persistants (drones, bruits en boucle…) pour un nettoyage complet. */
export class Rack {
  private nodes: AudioNode[] = [];
  private sources: AudioScheduledSourceNode[] = [];
  add<T extends AudioNode>(n: T): T { this.nodes.push(n); return n; }
  src<T extends AudioScheduledSourceNode>(s: T): T { this.sources.push(s); this.nodes.push(s); return s; }
  dispose(): void {
    for (const s of this.sources) { try { s.stop(); } catch { /* jamais démarré ou déjà arrêté */ } }
    for (const n of this.nodes) { try { n.disconnect(); } catch { /* déjà détaché */ } }
    this.nodes = []; this.sources = [];
  }
}

/** Contrat commun des musiques (ambiance procédurale). */
export interface Music {
  /** Démarre le planificateur (temps réel). */
  start(): void;
  /** Fondu de 0,4 s puis nettoyage complet (nœuds + timers). */
  stop(): void;
  setTension(t: number, at?: number): void;
  /** Pilotage manuel (rendu hors-ligne) : planifie jusqu'à `now + lookahead`. */
  advance(now: number): void;
  /** Observateur d'événements sonores (labo de mesure). */
  onEvent?: (time: number, kind: string) => void;
}

export interface MusicOptions {
  /** Graine du PRNG (défaut : aléatoire à chaque lancement, donc pas deux parties identiques). */
  seed?: number;
  /** true : pas de timer, l'appelant appelle advance() (rendu hors-ligne). */
  manual?: boolean;
  /** Horreur : lit permanent seul (sans événements ni cœur) ; sert aux mesures isolées d'un événement. */
  bedOnly?: boolean;
}

export const FADE_OUT = 0.4;
