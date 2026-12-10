/**
 * Tension du jeu pour les thèmes (WorldHandle.setTension / Sfx.setTension) : 0 = calme, 1 = dernière vie.
 * t = 1 − (vies − 1) / (viesMax − 1), borné [0,1]. Une seule vie max => toujours 1 (pas de division par zéro).
 */
export function tensionFor(lives: number, maxLives: number): number {
  if (maxLives <= 1) return 1;
  const t = 1 - (lives - 1) / (maxLives - 1);
  return Math.max(0, Math.min(1, t));
}
