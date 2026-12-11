// @vitest-environment jsdom
import * as THREE from "three";
import { afterEach, describe, expect, it } from "vitest";
import type { MazeFx } from "../types";
import { createHorrorMazeFx } from "./mazeFx";

const BASE = 70;
const made: MazeFx[] = [];
function make(reduced = false, flicker?: (t: number, tm: number) => number) {
  const torch = new THREE.PointLight(0xffffff, BASE), hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1.7);
  const fx = createHorrorMazeFx(
    { group: new THREE.Group(), camera: new THREE.PerspectiveCamera(), hemi, torch, ceilLight: null, high: true, reduced: () => reduced },
    { rng: () => 1, flicker },
  );
  made.push(fx);
  return { fx, torch, hemi };
}
/** Simule `s` secondes à 60 Hz ; renvoie le plus petit niveau de torche (en multiple de la base). */
function run(fx: MazeFx, torch: THREE.PointLight, s: number, t0 = 0) {
  let min = Infinity;
  for (let i = 1; i <= Math.round(s * 60); i++) { fx.update(1 / 60, t0 + i / 60); min = Math.min(min, torch.intensity / BASE); }
  return min;
}
const layers = () => document.querySelectorAll(".h-fx").length;

afterEach(() => { made.splice(0).forEach((f) => f.dispose()); });

describe("cycle de vie", () => {
  it("un seul .h-fx pendant la vie, zéro après ; --tension remise à 0", () => {
    const { fx } = make(); fx.setTension(0.8);
    expect(layers()).toBe(1);
    expect(document.documentElement.classList.contains("h-tense")).toBe(true);
    fx.dispose();
    expect(layers()).toBe(0);
    expect(document.documentElement.style.getPropertyValue("--tension")).toBe("0");
    expect(document.documentElement.classList.contains("h-tense")).toBe(false);
  });
  it("dix créations/disposes ne laissent aucun .h-fx", () => {
    for (let i = 0; i < 10; i++) make().fx.dispose();
    expect(layers()).toBe(0);
  });
  it("premier setTension sans rampe", () => {
    make().fx.setTension(0.8);
    expect(document.documentElement.style.getPropertyValue("--tension")).toBe("0.800");
  });
});

describe("réactions", () => {
  it("mauvaise réponse : blackout puis retour au vacillement normal ; coulures", () => {
    const { fx, torch } = make();
    fx.onAnswer(false, 0);
    expect(document.querySelectorAll(".h-fx__drip").length).toBeGreaterThan(0);
    run(fx, torch, 0.3 - 1 / 60);
    fx.update(1 / 60, 0.3);
    expect(torch.intensity).toBeLessThan(0.2 * BASE);
    run(fx, torch, 2.0, 0.3);
    expect(torch.intensity / BASE).toBeGreaterThanOrEqual(0.93); expect(torch.intensity / BASE).toBeLessThanOrEqual(0.99);
  });
  it("mouvement réduit : jamais sous 0,2, >= 0,44 à +0,3 s, constant sans événement", () => {
    const { fx, torch } = make(true);
    fx.onAnswer(false, 0);
    expect(run(fx, torch, 0.3)).toBeGreaterThanOrEqual(0.44);
    expect(run(fx, torch, 1.3, 0.3)).toBeGreaterThanOrEqual(0.2 - 1e-9);
    run(fx, torch, 3, 1.6);
    const v = torch.intensity; run(fx, torch, 5, 4.6);
    expect(torch.intensity).toBeCloseTo(v, 9);
  });
  it("éclat de la flamme selon la série", () => {
    for (const [streak, lo, hi] of [[1, 1.24, 1.25], [5, 1.36, 1.375]] as const) {
      const { fx, torch } = make(false, () => 1);
      fx.onAnswer(true, streak); fx.update(1 / 60, 0);
      expect(torch.intensity / BASE).toBeGreaterThanOrEqual(lo); expect(torch.intensity / BASE).toBeLessThanOrEqual(hi);
      run(fx, torch, 1.5, 0);
      expect(torch.intensity / BASE).toBeCloseTo(1, 2);
    }
  });
  it("tension 1 stable : torche >= 0,75 et ambiance >= 0,88 de la base", () => {
    const { fx, torch, hemi } = make(); fx.setTension(1);
    let hMin = Infinity, tMin = Infinity;
    // rng = 1 : premier creux à 7 s, hors de la fenêtre simulée
    for (let i = 1; i <= 300; i++) { fx.update(1 / 60, i / 60); hMin = Math.min(hMin, hemi.intensity / 1.7); tMin = Math.min(tMin, torch.intensity / BASE); }
    expect(tMin).toBeGreaterThanOrEqual(0.75); expect(hMin).toBeGreaterThanOrEqual(0.88);
  });
});
