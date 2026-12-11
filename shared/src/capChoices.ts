/** Nombre maximal de choix présentés au joueur pour une question. */
export const MAX_CHOICES = 4;

/**
 * Ramène une question à MAX_CHOICES choix : garde toutes les bonnes réponses, complète avec des
 * mauvaises tirées au hasard (ordre d'origine conservé). Renvoie null si la question compte plus de
 * MAX_CHOICES bonnes réponses : elle ne peut pas respecter le plafond et doit être écartée.
 */
export function capChoices<T>(choices: T[], isCorrect: (c: T) => boolean, rng: () => number = Math.random): T[] | null {
  if (choices.length <= MAX_CHOICES) return choices;
  const wrong = choices.filter(c => !isCorrect(c));
  const room = MAX_CHOICES - (choices.length - wrong.length);
  if (room < 0) return null;
  for (let i = wrong.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [wrong[i], wrong[j]] = [wrong[j]!, wrong[i]!]; }
  const keep = new Set(wrong.slice(0, room));
  return choices.filter(c => isCorrect(c) || keep.has(c));
}
