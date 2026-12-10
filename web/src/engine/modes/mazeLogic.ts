/**
 * Règles PURES du mode Labyrinthe (aucun DOM, aucun Three.js : testées dans mazeLogic.test.ts).
 *
 * - Question à choix UNIQUE : franchir une porte de réponse la juge. Bonne => salle suivante. Fausse => cul-de-sac
 *   (−1 vie), la porte est « bloquée » (état dim) au retour du joueur.
 * - Question à choix MULTIPLES : franchir une porte de réponse la retient (état selected) ; la franchir de nouveau la
 *   décoche. Valider = franchir la porte « Prochaine question » (index = nombre de choix) : sélection exacte => salle
 *   suivante ; sinon cul-de-sac (−1 vie) et la sélection reste en place pour être corrigée.
 *
 * `truth` = indices des bonnes réponses, connus par l'appel `check` (jamais affichés tels quels au joueur).
 */
import type { DoorState } from "../../themes/types";

export type WalkKind = "single" | "multi";

export interface WalkState {
  readonly kind: WalkKind;
  /** Nombre de choix ; l'indice `n` désigne la porte « Prochaine question » (multi). */
  readonly n: number;
  /** Choix retenus (multi). */
  readonly selected: Set<number>;
  /** Portes fausses déjà essayées (single) : bloquées. */
  readonly blocked: Set<number>;
  /** Nombre de culs-de-sac rencontrés sur cette question (sert au score et au compte des vies). */
  deadEnds: number;
  solved: boolean;
}

export type Verdict =
  /** Single : mauvaise porte => cul-de-sac. */
  | { kind: "dead-end"; reason: "wrong-door"; index: number }
  /** Multi : validation d'une sélection inexacte => cul-de-sac, sélection conservée. */
  | { kind: "dead-end"; reason: "bad-selection"; index: number }
  /** Bonne porte (single) ou sélection exacte (multi) : `exit` = porte à franchir pour passer à la question suivante. */
  | { kind: "solved"; exit: number }
  /** Multi : réponse retenue (`selected` true) ou décochée (false). */
  | { kind: "toggled"; index: number; selected: boolean }
  /** Porte inconnue, déjà bloquée, ou question déjà résolue : rien ne se passe. */
  | { kind: "ignored" };

export function createWalk(kind: WalkKind, n: number): WalkState {
  return { kind, n, selected: new Set(), blocked: new Set(), deadEnds: 0, solved: false };
}

export const nextDoorIndex = (s: Pick<WalkState, "n">): number => s.n;

export const sameSet = (a: ReadonlySet<number>, b: ReadonlySet<number>): boolean => a.size === b.size && [...a].every(x => b.has(x));

/** Applique l'entrée dans la porte `index` (le joueur la touche) et retourne ce qui se passe. Mute `state`. */
export function enterDoor(state: WalkState, index: number, truth: ReadonlySet<number>): Verdict {
  if (state.solved || !Number.isInteger(index) || index < 0) return { kind: "ignored" };
  if (state.kind === "single") {
    if (index >= state.n || state.blocked.has(index)) return { kind: "ignored" };
    if (truth.has(index)) { state.solved = true; return { kind: "solved", exit: index }; }
    state.blocked.add(index);
    state.deadEnds++;
    return { kind: "dead-end", reason: "wrong-door", index };
  }
  if (index === state.n) {
    if (sameSet(state.selected, truth)) { state.solved = true; return { kind: "solved", exit: index }; }
    state.deadEnds++;
    return { kind: "dead-end", reason: "bad-selection", index };
  }
  if (index > state.n) return { kind: "ignored" };
  const was = state.selected.has(index);
  if (was) state.selected.delete(index); else state.selected.add(index);
  return { kind: "toggled", index, selected: !was };
}

/** État visuel d'une porte au repos (salle fermée) : bloquée, retenue ou normale. */
export function restingDoorState(state: WalkState, index: number): DoorState {
  if (state.blocked.has(index)) return "dim";
  if (state.selected.has(index)) return "selected";
  return "closed";
}

/** Consigne affichée en multi : on annonce COMBIEN de réponses sont attendues, jamais lesquelles. */
export function multiHint(expected: number | null, retained: number): string {
  if (expected === null) return "Plusieurs bonnes réponses : retiens-les, puis franchis « Prochaine question ».";
  return `Choisis ${expected} réponse${expected > 1 ? "s" : ""} (${retained} retenue${retained > 1 ? "s" : ""}), puis franchis « Prochaine question ».`;
}
