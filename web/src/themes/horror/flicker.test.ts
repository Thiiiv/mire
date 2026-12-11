import { describe, expect, it } from "vitest";
import { blackoutK, torchK, torchLevel } from "./flicker";

const samples = Array.from({ length: 1301 }, (_, i) => i / 1300);

describe("blackoutK", () => {
  it("points fixes", () => {
    expect(blackoutK(0, false)).toBe(1);
    expect(blackoutK(0.12, false)).toBeCloseTo(0.1, 9);
    expect(blackoutK(0.3, true)).toBeCloseTo(0.45, 9);
    expect(blackoutK(1, false)).toBeCloseTo(0.413, 3);
    expect(blackoutK(1.22, false)).toBeCloseTo(1, 9);
  });
  it("minimum 0,1 (normal) et 0,2 (réduit : le creux final subsiste)", () => {
    expect(Math.min(...samples.map((u) => blackoutK(u, false)))).toBeCloseTo(0.1, 6);
    expect(Math.min(...samples.map((u) => blackoutK(u, true)))).toBeCloseTo(0.2, 3);
  });
  it("trois renversements de sens exactement", () => {
    const v = samples.map((u) => blackoutK(u, false));
    const signs = v.slice(1).map((x, i) => x - v[i]!).filter((d) => Math.abs(d) >= 1e-9).map(Math.sign);
    expect(signs.filter((s, i) => i > 0 && s !== signs[i - 1]).length).toBe(3);
  });
});

describe("torchK / torchLevel", () => {
  const ts = Array.from({ length: 6001 }, (_, i) => i / 100);
  it("plage de torchK", () => {
    const a = ts.map((t) => torchK(t, 0)), b = ts.map((t) => torchK(t, 1));
    expect(Math.min(...a)).toBeGreaterThanOrEqual(0.933); expect(Math.max(...a)).toBeLessThanOrEqual(0.987);
    expect(Math.min(...b)).toBeGreaterThanOrEqual(0.863 - 1e-9); expect(Math.max(...b)).toBeLessThanOrEqual(1.057 + 1e-9);
  });
  it("niveaux", () => {
    expect(torchLevel(1, 0, 1, 1)).toBeCloseTo(1.25, 9);
    expect(torchLevel(1, 0, 1, 1.5)).toBeCloseTo(1.375, 9);
    expect(torchLevel(1, 1, 0, 1)).toBeCloseTo(0.9, 9);
    expect(torchLevel(0.863, 1, 0, 1)).toBeCloseTo(0.777, 3);
  });
});
