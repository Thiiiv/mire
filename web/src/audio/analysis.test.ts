import { describe, expect, it } from "vitest";
import { analyze, fft, pearson } from "./analysis";
import { Rng, mulberry32 } from "./theory";

const SR = 44100;
const sine = (f: number, sec: number, amp = 0.5): Float32Array => Float32Array.from({ length: SR * sec }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / SR));

describe("fft / pearson", () => {
  it("fft d'un sinus : pic au bon bin", () => {
    const N = 1024, re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = Math.sin((2 * Math.PI * 64 * i) / N);
    fft(re, im);
    let best = 0;
    for (let k = 1; k < N / 2; k++) if (Math.hypot(re[k]!, im[k]!) > Math.hypot(re[best]!, im[best]!)) best = k;
    expect(best).toBe(64);
  });
  it("pearson : identique = 1, opposé = -1, constant = 0", () => {
    expect(pearson([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1, 9);
    expect(pearson([1, 2, 3, 4], [4, 3, 2, 1])).toBeCloseTo(-1, 9);
    expect(pearson([1, 1, 1], [1, 2, 3])).toBe(0);
  });
});

describe("analyze", () => {
  it("sinus 440 Hz : crête, RMS, centroïde, bande, pas de NaN/clip", () => {
    const a = analyze(sine(440, 5), undefined, SR);
    expect(a.peak).toBeCloseTo(0.5, 2);
    expect(a.rms).toBeCloseTo(0.5 / Math.SQRT2, 2);
    expect(a.centroidHz).toBeGreaterThan(400); expect(a.centroidHz).toBeLessThan(480);
    expect(a.bands.lowMid).toBeGreaterThan(0.95);
    expect(a.nanCount).toBe(0); expect(a.clipped).toBe(0);
  });
  it("détecte NaN et écrêtage", () => {
    const x = sine(100, 1); x[10] = NaN; x[20] = 1; x[21] = -1.2;
    const a = analyze(x, undefined, SR);
    expect(a.nanCount).toBe(1); expect(a.clipped).toBe(2);
  });
  it("silence maximal : 3 s de zéros au milieu", () => {
    const x = new Float32Array(SR * 10); x.set(sine(300, 3), 0); x.set(sine(300, 4), SR * 6);
    const a = analyze(x, undefined, SR);
    expect(a.maxSilence).toBeGreaterThan(2.8); expect(a.maxSilence).toBeLessThan(3.2);
  });
  it("attaques : 4 clics par seconde ≈ 240/min", () => {
    const x = new Float32Array(SR * 8);
    for (let k = 0; k < 32; k++) for (let i = 0; i < 400; i++) x[Math.floor(k * 0.25 * SR) + 2000 + i] = 0.6 * Math.sin(i * 0.3) * (1 - i / 400);
    const a = analyze(x, undefined, SR);
    expect(a.onsetsPerMin).toBeGreaterThan(200); expect(a.onsetsPerMin).toBeLessThan(280);
  });
  it("corrélation : une boucle de 10 s est détectée (> 0,9), un bruit à enveloppe aléatoire ne l'est pas", () => {
    const rng = new Rng(mulberry32(11));
    // boucle : mêmes 10 s répétées (bruit coloré par blocs, niveaux par bande aléatoires)
    const loop = new Float32Array(SR * 10);
    for (let b = 0; b < 100; b++) { const amp = 0.05 + 0.4 * rng.next(), f = 100 + 3000 * rng.next(); for (let i = 0; i < 4410; i++) loop[b * 4410 + i] = amp * Math.sin((2 * Math.PI * f * i) / SR); }
    const rep = new Float32Array(SR * 40); for (let k = 0; k < 4; k++) rep.set(loop, k * loop.length);
    expect(analyze(rep, undefined, SR).corrMax).toBeGreaterThan(0.9);
    const rnd = new Float32Array(SR * 40);
    for (let b = 0; b < 400; b++) { const amp = 0.05 + 0.4 * rng.next(), f = 100 + 3000 * rng.next(); for (let i = 0; i < 4410; i++) rnd[b * 4410 + i] = amp * Math.sin((2 * Math.PI * f * i) / SR); }
    expect(analyze(rnd, undefined, SR).corrMax).toBeLessThan(0.6);
  });
});
