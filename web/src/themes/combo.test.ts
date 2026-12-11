import { describe, expect, it } from "vitest";
import { comboLevel, CONFETTI_MAX, confettiCount, flareGain, panFromCameraSpace } from "./combo";

describe("combo", () => {
  it("comboLevel : 0 pour 0, 1, NaN, -3 ; 1 pour 2 ; 4 pour 5 ; reste 4 pour 99", () => {
    for (const s of [0, 1, NaN, -3]) expect(comboLevel(s)).toBe(0);
    expect(comboLevel(2)).toBe(1);
    expect(comboLevel(5)).toBe(4);
    expect(comboLevel(99)).toBe(4);
  });
  it("confettiCount : high et low, plafonné par CONFETTI_MAX", () => {
    expect([1, 2, 3, 4, 5].map(s => confettiCount(s, false))).toEqual([40, 48, 56, 64, 72]);
    expect([1, 2, 3, 4, 5].map(s => confettiCount(s, true))).toEqual([24, 28, 32, 36, 40]);
    expect(confettiCount(1000, false)).toBe(confettiCount(5, false));
    expect(confettiCount(1000, true)).toBe(confettiCount(5, true));
    expect(confettiCount(1, false)).toBe(40);
    expect(confettiCount(1, true)).toBe(24);
    for (const s of [0, 1, 5, 1000]) {
      expect(confettiCount(s, false)).toBeLessThanOrEqual(CONFETTI_MAX.high);
      expect(confettiCount(s, true)).toBeLessThanOrEqual(CONFETTI_MAX.low);
    }
  });
  it("flareGain : 1 pour série 1, 1,5 pour série 5 et au-delà, jamais > 1,5", () => {
    expect(flareGain(1)).toBe(1);
    expect(flareGain(5)).toBe(1.5);
    expect(flareGain(1000)).toBe(1.5);
  });
  it("panFromCameraSpace : devant, côtés, derrière, NaN", () => {
    expect(panFromCameraSpace(0, -5)).toBe(0);
    expect(panFromCameraSpace(5, 0)).toBeCloseTo(0.85);
    expect(panFromCameraSpace(-5, 0)).toBeCloseTo(-0.85);
    expect(panFromCameraSpace(3, -3)).toBeCloseTo(0.425);
    expect(panFromCameraSpace(0, 5)).toBe(0);
    expect(panFromCameraSpace(1, 5)).toBeCloseTo(0.85, 1);
    expect(panFromCameraSpace(NaN, NaN)).toBe(0);
  });
});
