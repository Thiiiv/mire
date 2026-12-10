/** Théorie musicale pure (aucune dépendance WebAudio) : testable sous Node. */

export const mtof = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
export const clamp = (x: number, lo: number, hi: number): number => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const dbToGain = (db: number): number => 10 ** (db / 20);

/** PRNG déterministe (mulberry32) : mêmes graines = mêmes pièces, utile pour les tests et le labo de mesure. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Rng {
  constructor(private readonly src: () => number = Math.random) {}
  next(): number { return this.src(); }
  range(a: number, b: number): number { return a + (b - a) * this.src(); }
  int(n: number): number { return Math.floor(this.src() * n); }
  chance(p: number): boolean { return this.src() < p; }
  pick<T>(arr: readonly T[]): T { return arr[this.int(arr.length)]!; }
  /** Tirage pondéré : weights[i] = poids de items[i]. */
  weighted<T>(items: readonly T[], weights: readonly number[]): T {
    let total = 0;
    for (const w of weights) total += Math.max(0, w);
    if (total <= 0) return items[0]!;
    let r = this.src() * total;
    for (let i = 0; i < items.length; i++) {
      r -= Math.max(0, weights[i] ?? 0);
      if (r <= 0) return items[i]!;
    }
    return items[items.length - 1]!;
  }
  /** Gaussienne approchée (somme de 3 uniformes), écart-type ~0.5. */
  gauss(): number { return (this.src() + this.src() + this.src() - 1.5) / 1.5; }
}

export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  pentMajor: [0, 2, 4, 7, 9],
} as const;
export type ScaleName = keyof typeof SCALES;

/** Note MIDI du degré `degree` (peut être négatif ou dépasser l'octave) d'une gamme. */
export function scaleNote(root: number, scale: readonly number[], degree: number): number {
  const n = scale.length;
  const oct = Math.floor(degree / n);
  const idx = ((degree % n) + n) % n;
  return root + oct * 12 + scale[idx]!;
}

/** Accord par empilement de tierces sur un degré (3 = triade, 4 = septième). */
export function chordFromDegree(root: number, scale: readonly number[], degree: number, size = 3): number[] {
  const out: number[] = [];
  for (let i = 0; i < size; i++) out.push(scaleNote(root, scale, degree + i * 2));
  return out;
}

/** Ramène un accord dans [lo, lo+12) en conservant l'ordre des classes de hauteur : voicing compact. */
export function foldChord(chord: readonly number[], lo: number): number[] {
  return chord.map((m) => lo + (((m - lo) % 12) + 12) % 12).sort((a, b) => a - b);
}

/** Plus proche note de `target` parmi `pool` (en tenant compte de toutes les octaves). */
export function nearestInSet(target: number, pitchClasses: readonly number[]): number {
  let best = target, bd = Infinity;
  for (let oct = -1; oct <= 1; oct++) {
    for (const pc of pitchClasses) {
      const cand = Math.floor(target / 12) * 12 + (((pc % 12) + 12) % 12) + oct * 12;
      const d = Math.abs(cand - target);
      if (d < bd) { bd = d; best = cand; }
    }
  }
  return best;
}

/** Retard de croche swingué : les doubles-croches impaires (pas 1,3,5…) sont repoussées. Renvoie la durée du pas. */
export function swingStepDuration(stepIndex: number, sixteenth: number, swing: number): number {
  return stepIndex % 2 === 0 ? sixteenth * (1 + swing) : sixteenth * (1 - swing);
}

export interface Chord { degree: number; size: 3 | 4 }
export type SectionName = "A" | "B";

/**
 * 8 mesures d'accords (1 accord par mesure). A : I–vi–IV–V puis variations ; B : IV–V–iii–vi et cousins.
 * Degrés 0-based dans la gamme majeure (0 = I, 5 = vi, 3 = IV, 4 = V). Le dernier accord appelle la reprise.
 */
export function planProgression(section: SectionName, rng: Rng): Chord[] {
  const c = (degree: number, size: 3 | 4 = 3): Chord => ({ degree, size });
  if (section === "A") {
    const first = [c(0), c(5), c(3), c(4)];
    const second = rng.pick<Chord[]>([
      [c(0), c(5), c(3), c(4)],
      [c(0), c(5), c(1, 4), c(4, 4)],
      [c(0), c(2), c(3), c(4)],
      [c(0, 4), c(5), c(3), c(4, 4)],
    ]);
    return [...first, ...second];
  }
  const first = rng.pick<Chord[]>([
    [c(3), c(4), c(2), c(5)],
    [c(5), c(3), c(0), c(4)],
    [c(3), c(4), c(5), c(0)],
  ]);
  const second = rng.pick<Chord[]>([
    [c(3), c(4), c(0), c(0, 4)],
    [c(3), c(1), c(4, 4), c(0)],
    [c(5), c(3), c(4), c(4, 4)],
  ]);
  return [...first, ...second];
}

/** Banque de rythmes mélodiques (positions de double-croches dans une mesure de 16). */
export const MELODY_RHYTHMS: readonly (readonly number[])[] = [
  [0, 3, 6, 8, 10, 12],
  [0, 2, 4, 8, 11, 14],
  [0, 4, 6, 8, 12, 14],
  [0, 3, 8, 10, 12],
  [2, 4, 7, 10, 12, 14],
  [0, 6, 8, 11, 14],
  [0, 2, 3, 6, 8, 12],
];

export interface MelodyNote { step: number; midi: number; dur: number; accent: boolean }

/**
 * Une mesure de mélodie pentatonique : notes d'accord sur les temps forts, mouvement conjoint ailleurs,
 * biais vers une hauteur cible (contour en arche calculé par l'appelant). `prevDeg` = degré pentatonique précédent.
 */
export function melodyBar(opts: {
  rng: Rng; tonic: number; chordPcs: readonly number[]; rhythm: readonly number[];
  prevDeg: number; targetDeg: number; minDeg: number; maxDeg: number; resolve?: boolean;
}): { notes: MelodyNote[]; lastDeg: number } {
  const { rng, tonic, chordPcs, rhythm, targetDeg, minDeg, maxDeg } = opts;
  const pent = SCALES.pentMajor;
  const notes: MelodyNote[] = [];
  let deg = opts.prevDeg;
  rhythm.forEach((step, i) => {
    const strong = step % 4 === 0;
    if (strong && (i === 0 || rng.chance(0.55))) {
      // degré pentatonique dont la note est la plus proche d'un son d'accord, près du degré courant
      let best = deg, bd = Infinity;
      for (let d = deg - 3; d <= deg + 3; d++) {
        if (d < minDeg || d > maxDeg) continue;
        const m = scaleNote(tonic, pent, d);
        const isChord = chordPcs.some((pc) => (((m - pc) % 12) + 12) % 12 === 0);
        const dist = Math.abs(d - targetDeg) * 0.4 + Math.abs(d - deg) + (isChord ? 0 : 3);
        if (dist < bd) { bd = dist; best = d; }
      }
      deg = best;
    } else {
      const toward = Math.sign(targetDeg - deg) || (rng.chance(0.5) ? 1 : -1);
      const stepSize = rng.weighted([1, 2, 3, 0], [5, 3, 0.8, 1]);
      const dir = rng.chance(0.62) ? toward : -toward;
      deg = clamp(deg + dir * stepSize, minDeg, maxDeg);
    }
    const next = rhythm[i + 1] ?? 16;
    notes.push({ step, midi: scaleNote(tonic, pent, deg), dur: Math.max(1, next - step), accent: strong });
  });
  if (opts.resolve && notes.length) {
    // cadence : la dernière note retombe sur la tonique la plus proche
    const last = notes[notes.length - 1]!;
    last.midi = nearestInSet(last.midi, [tonic]);
    deg = Math.round((last.midi - tonic) / 12) * 5;
  }
  return { notes, lastDeg: deg };
}

/** Comptine minorée (type « Frère Jacques ») : [demi-tons depuis la tonique, durée en temps]. */
export const NURSERY_MINOR: readonly (readonly [number, number])[] = [
  [0, 1], [2, 1], [3, 1], [0, 1], [0, 1], [2, 1], [3, 1], [0, 1],
  [3, 1], [5, 1], [7, 2], [3, 1], [5, 1], [7, 2],
  [7, 0.5], [8, 0.5], [7, 0.5], [5, 0.5], [3, 1], [0, 1], [7, 0.5], [8, 0.5], [7, 0.5], [5, 0.5], [3, 1], [0, 1],
  [0, 1], [-5, 1], [0, 2], [0, 1], [-5, 1], [0, 2],
];
