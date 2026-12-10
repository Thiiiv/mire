/** Mesures sur un signal rendu (labo audio-lab + tests) : on ne peut pas écouter, donc on mesure. Pur TypeScript. */

export interface BandEnergy { low: number; lowMid: number; mid: number; high: number }
export interface Analysis {
  seconds: number;
  /** Crête absolue (0..1). */
  peak: number;
  /** RMS global (linéaire) et en dBFS. */
  rms: number; rmsDb: number;
  /** RMS (dBFS) des seules plages sonores (blocs de 50 ms au-dessus de −60 dBFS) : compare musique et effets courts. */
  activeRmsDb: number;
  nanCount: number;
  /** Échantillons à |x| ≥ 0,999. */
  clipped: number;
  /** Centroïde spectral moyen (Hz), pondéré par l'énergie. */
  centroidHz: number;
  /** Part d'énergie par bande (somme = 1) : <200 Hz, 200-800, 800-3000, >3000. */
  bands: BandEnergy;
  /** Attaques détectées par seconde × 60. */
  onsetsPerMin: number;
  /** Plus longue durée (s) sous −60 dBFS (silence réel). */
  maxSilence: number;
  /** Plus longue durée (s) 12 dB sous le niveau médian (« creux » perceptible). */
  maxQuiet: number;
  /** Plus forte corrélation entre 2 fenêtres de 8 s non recouvrantes (1 = répétition parfaite) et le décalage correspondant. */
  corrMax: number; corrLagSec: number;
  /** Idem sur les seules bandes 200 Hz-3 kHz (mélodie, harmonie, événements ; sans grosse caisse/basse/charleston). */
  corrMid: number; corrMidLagSec: number;
}

/** FFT radix-2 en place. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { const tr = re[i]!; re[i] = re[j]!; re[j] = tr; const ti = im[i]!; im[i] = im[j]!; im[j] = ti; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const xr = re[b]! * cr - im[b]! * ci, xi = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - xr; im[b] = im[a]! - xi; re[a] = re[a]! + xr; im[a] = im[a]! + xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

export function pearson(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const n = Math.min(a.length, b.length);
  let ma = 0, mb = 0;
  for (let i = 0; i < n; i++) { ma += a[i]!; mb += b[i]!; }
  ma /= n; mb /= n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { const x = a[i]! - ma, y = b[i]! - mb; sab += x * y; saa += x * x; sbb += y * y; }
  return saa > 1e-12 && sbb > 1e-12 ? sab / Math.sqrt(saa * sbb) : 0;
}

const median = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)]! : 0; };

/** Plus longue série consécutive de valeurs vérifiant `pred`, en nombre de cases. */
function longestRun(xs: ArrayLike<number>, pred: (x: number) => boolean): number {
  let best = 0, run = 0;
  for (let i = 0; i < xs.length; i++) { if (pred(xs[i]!)) { run++; if (run > best) best = run; } else run = 0; }
  return best;
}

export function analyze(left: Float32Array, right: Float32Array | undefined, sampleRate: number): Analysis {
  const n = left.length, sr = sampleRate;
  const mono = new Float32Array(n);
  let peak = 0, sumSq = 0, nan = 0, clipped = 0;
  for (let i = 0; i < n; i++) {
    const l = left[i]!, r = right ? right[i]! : l;
    if (!Number.isFinite(l) || !Number.isFinite(r)) { nan++; continue; }
    const a = Math.max(Math.abs(l), Math.abs(r));
    if (a > peak) peak = a;
    if (a >= 0.999) clipped++;
    mono[i] = (l + r) / 2; sumSq += (l * l + r * r) / 2;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, n));

  // enveloppe RMS par blocs de 50 ms (silences) et de 5 ms (attaques)
  const blockRms = (len: number): Float64Array => {
    const m = Math.floor(n / len), out = new Float64Array(m);
    for (let b = 0; b < m; b++) { let s = 0; for (let i = b * len; i < (b + 1) * len; i++) s += mono[i]! * mono[i]!; out[b] = Math.sqrt(s / len); }
    return out;
  };
  const e50 = blockRms(Math.floor(sr * 0.05));
  const maxSilence = longestRun(e50, (x) => x < 0.001) * 0.05;
  let aSum = 0, aN = 0;
  for (const x of e50) if (x >= 0.001) { aSum += x * x; aN++; }
  const activeRmsDb = aN ? 10 * Math.log10(aSum / aN) : -120;
  const med = median(Array.from(e50));
  const maxQuiet = longestRun(e50, (x) => x < med * 0.25) * 0.05;

  const e5 = blockRms(Math.floor(sr * 0.005)), db5 = Array.from(e5, (x) => 20 * Math.log10(x + 1e-6));
  let onsets = 0, lastOn = -100;
  for (let i = 8; i < db5.length; i++) {
    let m = 0; for (let k = 3; k <= 8; k++) m += db5[i - k]!; m /= 6;
    if (db5[i]! - m > 6 && db5[i]! > -60 && i - lastOn > 12) { onsets++; lastOn = i; }
  }

  // trames spectrales : FFT 4096, pas de 100 ms
  const N = 4096, hop = Math.floor(sr * 0.1), win = new Float64Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1));
  const re = new Float64Array(N), im = new Float64Array(N);
  const frames: number[][] = []; // [low, lowMid, mid, high] en dB
  const tot = [0, 0, 0, 0];
  let cNum = 0, cDen = 0;
  for (let s = 0; s + N <= n; s += hop) {
    for (let i = 0; i < N; i++) { re[i] = mono[s + i]! * win[i]!; im[i] = 0; }
    fft(re, im);
    const bands = [0, 0, 0, 0];
    let num = 0, den = 0;
    for (let k = 1; k < N / 2; k++) {
      const f = (k * sr) / N, p = re[k]! * re[k]! + im[k]! * im[k]!;
      bands[f < 200 ? 0 : f < 800 ? 1 : f < 3000 ? 2 : 3]! += p;
      num += f * p; den += p;
    }
    cNum += num; cDen += den;
    for (let b = 0; b < 4; b++) tot[b]! += bands[b]!;
    frames.push(bands.map((p) => 10 * Math.log10(p + 1e-9)));
  }
  const sum = tot[0]! + tot[1]! + tot[2]! + tot[3]! || 1;

  // corrélation de la dynamique spectrale entre 2 fenêtres de 8 s (80 trames), décalage ≥ 8 s. On compare les variations
  // d'une trame à l'autre (« flux » par bande) et non les niveaux : une dérive lente et commune ne compte pas comme une boucle.
  const flux = frames.slice(1).map((fr, i) => fr.map((v, b) => v - frames[i]![b]!));
  const maxCorr = (bands: number[]): { c: number; lag: number } => {
    const W = 80, start = Math.min(20, Math.max(0, flux.length - 2 * W));
    const win = (from: number): number[] => { const o: number[] = []; for (let i = 0; i < W; i++) for (const b of bands) o.push(flux[from + i]![b]!); return o; };
    let c = 0, lag = 0;
    if (flux.length >= start + 2 * W) {
      const A = win(start);
      for (let l = W; start + l + W <= flux.length; l++) { const v = pearson(A, win(start + l)); if (v > c) { c = v; lag = l; } }
    }
    return { c, lag };
  };
  const all = maxCorr([0, 1, 2, 3]), mid = maxCorr([1, 2]);

  return {
    seconds: n / sr, peak, rms, rmsDb: 20 * Math.log10(rms + 1e-9), activeRmsDb, nanCount: nan, clipped,
    centroidHz: cDen > 0 ? cNum / cDen : 0,
    bands: { low: tot[0]! / sum, lowMid: tot[1]! / sum, mid: tot[2]! / sum, high: tot[3]! / sum },
    onsetsPerMin: (onsets / (n / sr)) * 60,
    maxSilence, maxQuiet, corrMax: all.c, corrLagSec: all.lag * 0.1, corrMid: mid.c, corrMidLagSec: mid.lag * 0.1,
  };
}
