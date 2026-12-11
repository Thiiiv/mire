import { describe, expect, it } from "vitest";
import { scatterGrains } from "./grains";
import { mulberry } from "./textures";

const box = { min: [-1, 0, 2] as [number, number, number], max: [1, 4, 3] as [number, number, number] };

describe("scatterGrains", () => {
  it("longueur 3*n, toutes les coordonnées dans la boîte (bornes incluses)", () => {
    const a = scatterGrains(mulberry(1), 50, box);
    expect(a.length).toBe(150);
    for (let i = 0; i < 50; i++) for (let k = 0; k < 3; k++) {
      expect(a[i * 3 + k]!).toBeGreaterThanOrEqual(box.min[k]!);
      expect(a[i * 3 + k]!).toBeLessThanOrEqual(box.max[k]!);
    }
  });
  it("avec un rng à graine fixe : déterministe", () => {
    expect(scatterGrains(mulberry(7), 20, box)).toEqual(scatterGrains(mulberry(7), 20, box));
  });
  it("n = 0 : tableau vide", () => {
    expect(scatterGrains(mulberry(1), 0, box).length).toBe(0);
  });
});
