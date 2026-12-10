/** Points d'une bonne réponse (PUR, testé dans timing.test.ts). */

/** 100 points + 25 par série au-delà de la première (plafonné à +125 × 5). `streak` = série APRÈS cette réponse. */
export function baseGain(streak: number): number {
  return 100 + Math.min(Math.max(streak, 1) - 1, 5) * 25;
}

/**
 * Labyrinthe : chaque cul-de-sac avant la bonne porte réduit le gain de moitié du gain de base, avec un plancher à 25 %
 * (trouver la bonne porte après plusieurs essais rapporte quand même un peu).
 */
export function walkGain(streak: number, deadEnds: number): number {
  return Math.round(baseGain(streak) * Math.max(0.25, 1 - 0.5 * Math.max(0, deadEnds)));
}
