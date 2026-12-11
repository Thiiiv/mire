/** Courbes pures de la torche du Labyrinthe Horreur (copie des courbes de l'Arène, `world.ts`). */

/** Courbe de coupure : une seule chute, un creux, un retour par palier. `u` = 0..1 sur la durée du blackout. */
export const blackoutK = (u: number, reduced: boolean): number => {
  const lo = reduced ? 0.45 : 0.1;
  if (u < 0.12) return 1 - (1 - lo) * (u / 0.12);
  if (u < 0.62) return lo;
  if (u < 0.82) return lo + (0.55 - lo) * ((u - 0.62) / 0.2);
  if (u < 0.92) return 0.55 - 0.35 * ((u - 0.82) / 0.1);
  return 0.2 + 0.8 * Math.min(1, (u - 0.92) / 0.3);
};

/** Vacillement de la torche, `tm` = tension effective (0..1). */
export const torchK = (t: number, tm: number): number =>
  0.96 + Math.sin(t * 7.3) * (0.015 + tm * 0.04) + Math.sin(t * 17.1) * (0.012 + tm * 0.03);

/** Intensité relative de la torche : coefficient de tension 0,10 (plus doux que l'Arène), éclat de la flamme `flare * gain`. */
export const torchLevel = (k: number, tm: number, flare: number, gain: number): number =>
  k * (1 - 0.10 * tm) * (1 + 0.25 * flare * gain);
