/** Calculs PURS du mode « Contre-la-montre » (testés dans timing.test.ts). */

export const TIMER_BASE_S = 20;
export const TIMER_PER_CHAR_S = 0.1;
export const TIMER_MAX_S = 45;
/** Bonus maximal (réponse donnée à l'instant 0) ; il décroît linéairement avec le temps consommé. */
export const TIME_BONUS_MAX = 100;

/** Durée allouée : 20 s + 0,1 s par caractère de la question, plafonnée à 45 s (un long énoncé laisse le temps de lire). */
export function questionTimeSeconds(chars: number): number {
  const n = Number.isFinite(chars) ? Math.max(0, chars) : 0;
  return Math.min(TIMER_MAX_S, TIMER_BASE_S + TIMER_PER_CHAR_S * n);
}

/** Bonus de points proportionnel au temps restant (entier, borné [0, max]). */
export function timeBonus(remainingS: number, totalS: number, max = TIME_BONUS_MAX): number {
  if (!(totalS > 0)) return 0;
  const frac = Math.max(0, Math.min(1, remainingS / totalS));
  return Math.round(max * frac);
}
