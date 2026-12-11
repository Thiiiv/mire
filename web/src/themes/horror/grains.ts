export interface GrainBox { min: [number, number, number]; max: [number, number, number] }

/** Positions x,y,z de `n` grains tirés dans la boîte (bornes incluses). */
export function scatterGrains(rng: () => number, n: number, box: GrainBox): Float32Array {
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) out[i * 3 + a] = box.min[a]! + rng() * (box.max[a]! - box.min[a]!);
  return out;
}
