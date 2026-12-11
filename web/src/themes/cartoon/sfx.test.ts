import { describe, expect, it } from "vitest";
import { mtof } from "../../audio/theory";
import { createCartoonSfx } from "./sfx";

/** Faux contexte enregistreur : on teste le câblage (panners, oscillateurs), pas le son. */
const stub = (): unknown => new Proxy(function () { /* stub */ }, {
  get: (_t, k) => (k === "then" ? undefined : k === "value" ? 0 : stub()),
  set: () => true,
  apply: () => stub(),
});
function rig() {
  const panners: { pan: { value: number } }[] = [];
  const oscs: { frequency: { setValueAtTime: (f: number) => void }; f0?: number }[] = [];
  const osc = () => { const o = { f0: undefined as number | undefined, frequency: { setValueAtTime: (f: number) => { o.f0 ??= f; }, exponentialRampToValueAtTime: () => undefined }, connect: () => undefined, disconnect: () => undefined, start: () => undefined, stop: () => undefined, onended: null }; oscs.push(o); return o; };
  const ac = new Proxy({ currentTime: 0, sampleRate: 8000, state: "running" } as Record<string, unknown>, {
    get: (t, k: string) => {
      if (k in t) return t[k];
      if (k === "createStereoPanner") return () => { const p = { pan: { value: 0 }, connect: () => undefined, disconnect: () => undefined }; panners.push(p); return p; };
      if (k === "createOscillator") return osc;
      if (k === "createBuffer") return (ch: number, n: number) => ({ getChannelData: () => new Float32Array(n), numberOfChannels: ch, length: n });
      if (k === "destination") return stub();
      return () => stub();
    },
  }) as unknown as AudioContext;
  return { sfx: createCartoonSfx(() => ac), panners, oscs };
}

describe("sfx Cartoon", () => {
  it("hit() sans pan : aucun createStereoPanner", () => {
    const r = rig(); r.sfx.hit(); expect(r.panners).toHaveLength(0);
  });
  it("hit(-1) : exactement 3 panners à -1", () => {
    const r = rig(); r.sfx.hit(-1);
    expect(r.panners.map(p => p.pan.value)).toEqual([-1, -1, -1]);
  });
  it("select(0.5) : 2 panners", () => {
    const r = rig(); r.sfx.select(0.5);
    expect(r.panners.map(p => p.pan.value)).toEqual([0.5, 0.5]);
  });
  it("hit(5) : pan borné à 1 ; hit(NaN) : aucun panner", () => {
    const a = rig(); a.sfx.hit(5); expect(a.panners.every(p => p.pan.value === 1)).toBe(true);
    const b = rig(); b.sfx.hit(NaN); expect(b.panners).toHaveLength(0);
  });
  it("correct : le nombre d'oscillateurs croît de la série 1 à 5 puis reste constant", () => {
    const n = (s: number) => { const r = rig(); r.sfx.correct(s); return r.oscs.length; };
    const c = [1, 2, 3, 4, 5].map(n);
    expect(c[0]).toBeLessThan(c[2]!); expect(c[2]).toBeLessThanOrEqual(c[4]!);
    expect(n(50)).toBe(c[4]); expect(n(500)).toBe(c[4]);
  });
  it("correct : série 3, la 1re note vaut mtof(72 + 2)", () => {
    const r = rig(); r.sfx.correct(3);
    expect(r.oscs[0]!.f0).toBeCloseTo(mtof(74));
  });
  it("step() ne lève pas et crée au plus 4 sources", () => {
    const r = rig(); expect(() => r.sfx.step?.()).not.toThrow();
    expect(r.oscs.length).toBeLessThanOrEqual(4);
  });
  it("sans AudioContext utilisable : guard avale l'erreur", () => {
    const s = createCartoonSfx(() => { throw new Error("pas d'audio"); });
    expect(() => { s.hit(0.3); s.select(); s.correct(3); s.step?.(); }).not.toThrow();
  });
});
