/** Fonctions pures partagées par les thèmes : série de bonnes réponses -> intensité des effets. */

export const CONFETTI_MAX = { high: 72, low: 40 };

/** 0 (série 0-1) .. 4 (série 5 et plus). */
export const comboLevel = (streak: number): number => Number.isFinite(streak) ? Math.max(0, Math.min(4, Math.floor(streak) - 1)) : 0;

/** Le nombre actuel (40 / 24) auquel le combo AJOUTE des confettis. */
export const confettiCount = (streak: number, low: boolean): number => (low ? 24 + 4 * comboLevel(streak) : 40 + 8 * comboLevel(streak));

/** Gain de l'éclat de la flamme : 1 .. 1,5. */
export const flareGain = (streak: number): number => 1 + 0.125 * comboLevel(streak);

/** Pan stéréo d'un point en repère caméra (la caméra regarde -z) : [-0,85 ; 0,85]. */
export const panFromCameraSpace = (x: number, z: number): number => {
  const p = Math.sign(x) * Math.min(1, Math.atan2(Math.abs(x), -z) / (Math.PI / 2)) * 0.85;
  return Number.isFinite(p) ? p : 0;
};
