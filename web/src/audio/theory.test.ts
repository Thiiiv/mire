import { describe, expect, it } from "vitest";
import {
  NURSERY_MINOR, Rng, SCALES, chordFromDegree, foldChord, melodyBar, mtof, mulberry32, nearestInSet,
  planProgression, scaleNote, swingStepDuration, MELODY_RHYTHMS,
} from "./theory";

describe("hauteurs", () => {
  it("mtof : La4 = 440, octave = x2", () => {
    expect(mtof(69)).toBeCloseTo(440, 6);
    expect(mtof(81) / mtof(69)).toBeCloseTo(2, 9);
  });
  it("scaleNote gère les degrés négatifs et au-delà de l'octave", () => {
    expect(scaleNote(60, SCALES.major, 0)).toBe(60);
    expect(scaleNote(60, SCALES.major, 7)).toBe(72);
    expect(scaleNote(60, SCALES.major, -1)).toBe(59);
    expect(scaleNote(60, SCALES.pentMajor, 5)).toBe(72);
    expect(scaleNote(60, SCALES.pentMajor, -1)).toBe(57);
  });
  it("triades diatoniques en do majeur", () => {
    expect(chordFromDegree(60, SCALES.major, 0)).toEqual([60, 64, 67]);
    expect(chordFromDegree(60, SCALES.major, 5)).toEqual([69, 72, 76]); // vi = la mineur
    expect(chordFromDegree(60, SCALES.major, 4, 4)).toEqual([67, 71, 74, 77]); // V7
  });
  it("foldChord range les notes dans une octave et les trie", () => {
    const f = foldChord([69, 72, 76], 55);
    expect(f.every((m) => m >= 55 && m < 67)).toBe(true);
    expect([...f].sort((a, b) => a - b)).toEqual(f);
  });
  it("nearestInSet", () => {
    expect(nearestInSet(70, [0])).toBe(72);
    expect(nearestInSet(65, [0, 4, 7])).toBe(64);
  });
});

describe("rythme", () => {
  it("swing : la paire de doubles-croches conserve sa durée totale", () => {
    const d = 0.13;
    expect(swingStepDuration(0, d, 0.12) + swingStepDuration(1, d, 0.12)).toBeCloseTo(2 * d, 9);
    expect(swingStepDuration(0, d, 0.12)).toBeGreaterThan(swingStepDuration(1, d, 0.12));
  });
  it("banque de rythmes : pas strictement croissants dans [0,16)", () => {
    for (const r of MELODY_RHYTHMS) {
      expect(r.every((s, i) => s >= 0 && s < 16 && (i === 0 || s > r[i - 1]!))).toBe(true);
    }
  });
});

describe("PRNG", () => {
  it("mulberry32 est déterministe et dans [0,1)", () => {
    const a = mulberry32(7), b = mulberry32(7);
    for (let i = 0; i < 100; i++) { const x = a(); expect(x).toBe(b()); expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThan(1); }
  });
  it("weighted respecte les poids nuls", () => {
    const r = new Rng(mulberry32(1));
    for (let i = 0; i < 200; i++) expect(r.weighted(["a", "b", "c"], [0, 1, 0])).toBe("b");
  });
});

describe("harmonie et mélodie cartoon", () => {
  it("section A : commence par I–vi–IV–V, 8 mesures, finit sur V", () => {
    const rng = new Rng(mulberry32(3));
    for (let i = 0; i < 50; i++) {
      const p = planProgression("A", rng);
      expect(p).toHaveLength(8);
      expect(p.slice(0, 4).map((c) => c.degree)).toEqual([0, 5, 3, 4]);
      expect(p[7]!.degree).toBe(4);
    }
  });
  it("section B : 8 mesures, degrés diatoniques, commence sur IV ou vi", () => {
    const rng = new Rng(mulberry32(4));
    for (let i = 0; i < 50; i++) {
      const p = planProgression("B", rng);
      expect(p).toHaveLength(8);
      expect(p.every((c) => c.degree >= 0 && c.degree <= 6)).toBe(true);
      expect([3, 5]).toContain(p[0]!.degree);
    }
  });
  it("melodyBar : notes pentatoniques, dans l'ambitus, une note par pas du rythme", () => {
    const rng = new Rng(mulberry32(5));
    const pent = new Set<number>(SCALES.pentMajor);
    let deg = 2;
    for (let bar = 0; bar < 200; bar++) {
      const rhythm = rng.pick(MELODY_RHYTHMS);
      const { notes, lastDeg } = melodyBar({ rng, tonic: 72, chordPcs: [0, 4, 7], rhythm, prevDeg: deg, targetDeg: 4, minDeg: -3, maxDeg: 8 });
      expect(notes.map((n) => n.step)).toEqual([...rhythm]);
      for (const n of notes) expect(pent.has((((n.midi - 72) % 12) + 12) % 12)).toBe(true);
      expect(lastDeg).toBeGreaterThanOrEqual(-3); expect(lastDeg).toBeLessThanOrEqual(8);
      deg = lastDeg;
    }
  });
  it("melodyBar avec resolve : finit sur la tonique", () => {
    const rng = new Rng(mulberry32(6));
    const { notes } = melodyBar({ rng, tonic: 72, chordPcs: [7, 11, 2], rhythm: MELODY_RHYTHMS[0]!, prevDeg: 3, targetDeg: 2, minDeg: -3, maxDeg: 8, resolve: true });
    expect(((notes[notes.length - 1]!.midi - 72) % 12 + 12) % 12).toBe(0);
  });
  it("génère des mélodies variées (non répétitives) sur 64 mesures", () => {
    const rng = new Rng(mulberry32(9));
    const seen = new Set<string>();
    let deg = 2;
    for (let bar = 0; bar < 64; bar++) {
      const r = melodyBar({ rng, tonic: 72, chordPcs: [0, 4, 7], rhythm: rng.pick(MELODY_RHYTHMS), prevDeg: deg, targetDeg: 3, minDeg: -3, maxDeg: 8 });
      seen.add(r.notes.map((n) => `${n.step}:${n.midi}`).join(","));
      deg = r.lastDeg;
    }
    expect(seen.size).toBeGreaterThan(40);
  });
});

describe("comptine horreur", () => {
  it("intervalles en demi-tons dans l'ambitus de la boîte à musique, durées positives", () => {
    expect(NURSERY_MINOR.length).toBeGreaterThan(20);
    for (const [semi, beats] of NURSERY_MINOR) { expect(semi).toBeGreaterThanOrEqual(-12); expect(semi).toBeLessThanOrEqual(12); expect(beats).toBeGreaterThan(0); }
  });
});
