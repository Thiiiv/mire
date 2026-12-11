import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createAmbient, pollenStep, wrap } from "./ambient";
import { Kit } from "./kit";

const box = { min: [-10, 0, -10] as [number, number, number], max: [10, 8, 10] as [number, number, number] };

describe("wrap", () => {
  it("wrap(5,0,4) = 1 ; wrap(-1,0,4) = 3 ; wrap(4,0,4) = 0 ; valeurs déjà dans [min,max) inchangées", () => {
    expect(wrap(5, 0, 4)).toBe(1); expect(wrap(-1, 0, 4)).toBe(3); expect(wrap(4, 0, 4)).toBe(0);
    expect(wrap(0, 0, 4)).toBe(0); expect(wrap(3.5, 0, 4)).toBe(3.5);
  });
});

describe("pollenStep", () => {
  const init = () => ({ p: Float32Array.from([9.9, 7.9, -9.9, 0, 0, 0]), v: Float32Array.from([2, 1, -2, -1, 0.5, 1]) });
  it("toutes les positions restent dans la boîte après 600 pas de 1/60 s", () => {
    const { p, v } = init();
    for (let i = 0; i < 600; i++) pollenStep(p, v, 1 / 60, box, i / 60);
    for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) {
      expect(p[i + k]!).toBeGreaterThanOrEqual(box.min[k]!); expect(p[i + k]!).toBeLessThanOrEqual(box.max[k]!);
    }
  });
  it("dt = 0 : positions inchangées", () => {
    const { p, v } = init(), before = Array.from(p);
    pollenStep(p, v, 0, box, 3); expect(Array.from(p)).toEqual(before);
  });
});

describe("createAmbient", () => {
  // jsdom n'a pas de canvas 2D : contexte factice suffisant pour dessiner les textures.
  beforeAll(() => {
    const ctx = new Proxy({}, { get: (_t, k) => (k === "createRadialGradient" || k === "createLinearGradient" ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
  });
  const make = (low: boolean, reduced = false) => {
    const sky = new THREE.Group(), scene = new THREE.Scene(), kit = new Kit();
    return { sky, scene, a: createAmbient({ sky, scene, kit, low, reduced: () => reduced }) };
  };
  it("low : aucun rayon ; high : +2", () => {
    expect(make(true).sky.children.length).toBe(0);
    expect(make(false).sky.children.length).toBe(2);
  });
  it("reduced : update ne modifie pas les positions", () => {
    const { scene, a } = make(false, true), pts = scene.children[0] as THREE.Points;
    const before = Array.from(pts.geometry.attributes.position!.array as Float32Array);
    a.update(0.5, 2); expect(Array.from(pts.geometry.attributes.position!.array as Float32Array)).toEqual(before);
  });
  it("sans mouvement réduit : update déplace les grains", () => {
    const { scene, a } = make(false), pts = scene.children[0] as THREE.Points;
    const before = Array.from(pts.geometry.attributes.position!.array as Float32Array);
    a.update(0.5, 2); expect(Array.from(pts.geometry.attributes.position!.array as Float32Array)).not.toEqual(before);
  });
  it("dispose retire tous les enfants ajoutés, deuxième appel sans erreur", () => {
    const { sky, scene, a } = make(false);
    a.dispose(); expect(sky.children.length).toBe(0); expect(scene.children.length).toBe(0);
    expect(() => a.dispose()).not.toThrow();
  });
});
