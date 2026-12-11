import { describe, expect, it } from "vitest";
import { createHorrorSfx } from "./sfx";

/** Faux contexte enregistreur : tout nœud est un stub récursif ; on compte les créations et les pans. */
const stub = (): unknown => new Proxy(function () { /* stub */ }, {
  get: (_t, k) => (k === "then" ? undefined : k === "value" ? 0 : stub()),
  set: () => true,
  apply: () => stub(),
});
function fakeCtx() {
  const log = { panners: [] as { pan: { value: number } }[], oscs: 0, sources: 0, freqs: [] as number[], throws: false };
  const state: Record<string, unknown> = { currentTime: 0, sampleRate: 8000, state: "running" };
  const ac = new Proxy(state, {
    get: (t, k: string) => {
      if (k in t) return t[k];
      if (k === "createBuffer") return (ch: number, n: number) => ({ getChannelData: () => new Float32Array(n), numberOfChannels: ch, length: n });
      if (k === "destination") return stub();
      if (k === "createStereoPanner") return () => { const p = { pan: { value: 0 }, connect: () => undefined, disconnect: () => undefined }; log.panners.push(p); return p; };
      if (k === "createOscillator") return () => {
        log.oscs++; log.sources++;
        return { type: "", frequency: { setValueAtTime: (f: number) => { log.freqs.push(f); }, exponentialRampToValueAtTime: () => undefined }, detune: { value: 0 }, connect: () => undefined, disconnect: () => undefined, start: () => undefined, stop: () => undefined };
      };
      if (k === "createBufferSource") return () => {
        log.sources++;
        return { buffer: null, loop: false, playbackRate: { value: 1 }, connect: () => undefined, disconnect: () => undefined, start: () => undefined, stop: () => undefined };
      };
      return () => stub();
    },
  }) as unknown as AudioContext;
  return { ac, log };
}
const make = () => { const f = fakeCtx(); return { ...f, sfx: createHorrorSfx(() => f.ac) }; };

describe("Sfx Horreur", () => {
  it("hit() sans pan : aucun createStereoPanner", () => {
    const { sfx, log } = make(); sfx.hit();
    expect(log.panners).toHaveLength(0);
  });
  it("hit(-1) : exactement 3 createStereoPanner, tous avec pan.value = -1", () => {
    const { sfx, log } = make(); sfx.hit(-1);
    expect(log.panners).toHaveLength(3);
    expect(log.panners.every((p) => p.pan.value === -1)).toBe(true);
  });
  it("select(0.5) : 2 panners", () => {
    const { sfx, log } = make(); sfx.select(0.5);
    expect(log.panners).toHaveLength(2);
    expect(log.panners.every((p) => p.pan.value === 0.5)).toBe(true);
  });
  it("hit(5) : pan.value = 1 (borné)", () => {
    const { sfx, log } = make(); sfx.hit(5);
    expect(log.panners.every((p) => p.pan.value === 1)).toBe(true);
  });
  it("hit(NaN) : aucun panner", () => {
    const { sfx, log } = make(); sfx.hit(NaN);
    expect(log.panners).toHaveLength(0);
  });
  it("correct : le nombre d'oscillateurs croît du niveau 0 au niveau 4 et reste constant au-delà", () => {
    const n = (s: number): number => { const { sfx, log } = make(); sfx.correct(s); return log.oscs; };
    const [a, b, c, d, e] = [1, 2, 3, 4, 5].map(n) as [number, number, number, number, number];
    expect(a).toBeLessThan(b); expect(b).toBeLessThan(c); expect(c).toBeLessThan(d); expect(d).toBeLessThan(e);
    expect([50, 500].map(n)).toEqual([e, e]);
  });
  it("step() ne lève pas, crée au plus 4 sources ; deux appels consécutifs n'utilisent pas la même fréquence", () => {
    const { sfx, log } = make();
    expect(() => sfx.step?.()).not.toThrow();
    expect(log.sources).toBeLessThanOrEqual(4);
    const f1 = log.freqs[0]; sfx.step?.();
    expect(log.freqs[log.freqs.length - 1]).not.toBe(f1);
  });
  it("sans AudioContext utilisable : guard avale l'erreur", () => {
    const sfx = createHorrorSfx(() => { throw new Error("pas d'audio"); });
    expect(() => { sfx.hit(0.3); sfx.select(); sfx.correct(3); sfx.step?.(); sfx.wrong(); }).not.toThrow();
  });
});
