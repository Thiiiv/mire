import { describe, expect, it } from "vitest";
import { moveCircle } from "./collision";
import { tensionFor } from "./tension";
import { questionTimeSeconds, timeBonus } from "./timing";

describe("questionTimeSeconds", () => {
  it("20 s + 0,1 s par caractère", () => {
    expect(questionTimeSeconds(0)).toBe(20);
    expect(questionTimeSeconds(100)).toBeCloseTo(30, 10);
    expect(questionTimeSeconds(250)).toBeCloseTo(45, 10);
  });
  it("plafonne à 45 s", () => {
    expect(questionTimeSeconds(251)).toBe(45);
    expect(questionTimeSeconds(5000)).toBe(45);
  });
  it("entrées aberrantes : jamais NaN ni < 20", () => {
    expect(questionTimeSeconds(-5)).toBe(20);
    expect(questionTimeSeconds(Number.NaN)).toBe(20);
  });
});

describe("timeBonus", () => {
  it("proportionnel au temps restant", () => {
    expect(timeBonus(30, 30)).toBe(100);
    expect(timeBonus(15, 30)).toBe(50);
    expect(timeBonus(0, 30)).toBe(0);
  });
  it("borné et sans division par zéro", () => {
    expect(timeBonus(40, 30)).toBe(100);
    expect(timeBonus(-3, 30)).toBe(0);
    expect(timeBonus(5, 0)).toBe(0);
  });
});

describe("tensionFor", () => {
  it("1 vie restante = 1, vies pleines = 0", () => {
    expect(tensionFor(5, 5)).toBe(0);
    expect(tensionFor(1, 5)).toBe(1);
    expect(tensionFor(3, 5)).toBeCloseTo(0.5, 10);
  });
  it("vies max = 1 : toujours 1", () => {
    expect(tensionFor(1, 1)).toBe(1);
    expect(tensionFor(0, 1)).toBe(1);
  });
  it("borné [0,1] (0 vie, valeurs hors plage)", () => {
    expect(tensionFor(0, 5)).toBe(1);
    expect(tensionFor(9, 5)).toBe(0);
  });
  it("monotone : moins de vies = plus de tension", () => {
    const ts = [5, 4, 3, 2, 1].map(l => tensionFor(l, 5));
    for (let i = 1; i < ts.length; i++) expect(ts[i]!).toBeGreaterThan(ts[i - 1]!);
  });
});

describe("moveCircle", () => {
  const bounds = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };
  it("borne le centre", () => {
    expect(moveCircle(9, 0, 5, 0, 0.4, bounds, [])).toEqual({ x: 10, z: 0 });
  });
  it("glisse le long d'une boîte au lieu de s'y coller", () => {
    const box = { minX: -1, maxX: 1, minZ: -1, maxZ: 1 };
    const r = moveCircle(-2, 0, 1, 0.5, 0.4, bounds, [box]);
    expect(r.x).toBe(-2); // bloqué en X
    expect(r.z).toBeCloseTo(0.5, 10); // libre en Z
  });
  it("ne piège pas un cercle déjà dans la boîte", () => {
    const box = { minX: -1, maxX: 1, minZ: -1, maxZ: 1 };
    const r = moveCircle(0, 0, 3, 0, 0.4, bounds, [box]);
    expect(r.x).toBe(3);
  });
});
