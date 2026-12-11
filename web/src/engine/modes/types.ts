import type * as THREE from "three";
import type { DoorState } from "../../themes/types";
import type { Hud } from "../hud";
import type { Player } from "../player";
import type { Stage } from "../scene";

/**
 * Un MODE DE JEU = un module qui sait fabriquer le « round » d'une question : l'espace 3D où le joueur choisit sa réponse.
 * Tout le reste (API, score, vies, HUD, pause, fin, minuteur) est commun et vit dans engine/game.ts.
 *
 * Ajouter un mode : écrire un `ModeDef` (+ un `Round` si l'espace 3D diffère), l'ajouter à `MODES` (modes/index.ts) et
 * son identifiant à `ModeId`. Le menu le propose automatiquement.
 */
export type ModeId = "arena" | "maze" | "timed";

/** Résultat d'un tir : quelle cible (choix `index` ou VALIDER) et où le rayon l'a touchée. */
export interface PickResult { kind: "option" | "validate"; index: number; point: THREE.Vector3 }

/** Ce que le jeu met à disposition d'un round. */
export interface RoundHost {
  readonly stage: Stage;
  readonly player: Player;
  readonly hud: Hud;
  /** Préférence « mouvement réduit », relue à chaque appel (elle peut changer en cours de partie). */
  reduced(): boolean;
  /**
   * Le joueur touche physiquement la porte `index` (labyrinthe ; `index` = nombre de choix pour la porte « Prochaine
   * question »). Appelé à chaque image tant que la porte est fermée et touchée : le jeu l'ignore s'il est déjà occupé.
   */
  contact(index: number): void;
}

export interface RoundInit {
  /** Libellés des choix, dans l'ordre affiché. */
  labels: string[];
  multi: boolean;
  /** Graine reproductible (génération des salles). */
  seed: number;
}

export interface Round {
  /** true tant que le round déplace lui-même le joueur (marche vers la porte) : le jeu ignore alors clavier/souris. */
  readonly autopilot: boolean;
  /** Place le joueur (position, bornes, obstacles) : appelé à l'arrivée sur une nouvelle question. */
  placePlayer(): void;
  /** Cible la plus proche touchée par le rayon, ou null. Les matrices monde de la caméra sont à jour. */
  raycast(ray: THREE.Raycaster): PickResult | null;
  /** (Modes armés) Retour visuel quand un tir vient de toucher `hit`. */
  onHit?(hit: PickResult): void;
  /** (Modes armés) Répercute la sélection courante (questions à choix multiples) sur les panneaux. */
  setSelection?(selected: ReadonlySet<number>): void;
  /** (Modes armés) Après `check` : bonnes réponses (`correct`), choix du joueur (`chosen`, vide = temps écoulé), le reste atténué. */
  showResult?(chosen: ReadonlySet<number>, correct: ReadonlySet<number>): void;
  /**
   * (Modes à portes) Ouvre la porte `index` sur un couloir : `exit` = vers la salle suivante, `dead` = cul-de-sac,
   * `alcove` = alcôve où une réponse est retenue (`retained`). Au retour du joueur dans la salle, la porte se referme et
   * prend l'état `after` (sauf `exit`, qui reste ouverte).
   */
  openDoor?(index: number, kind: "exit" | "dead" | "alcove", after: DoorState, retained?: boolean): void;
  /** (Modes à portes) Question résolue : `exit` est la porte vers la salle suivante ; les portes encore fermées s'éteignent. */
  solve?(exit: number): void;
  /** (Modes à portes) État de repos d'une porte (retenue, bloquée, normale), appliqué immédiatement. */
  setDoorState?(index: number, state: DoorState): void;
  /** Chaque image, une fois le joueur déplacé. `interactive` : la question attend une réponse. */
  update(dt: number, interactive: boolean): void;
  /** Quitte la question (animation éventuelle), puis appelle `done` UNE fois. */
  leave(done: () => void): void;
  /** Changement de ratio de la fenêtre. */
  relayout(aspect: number): void;
  /** Repeint les textures (police du thème chargée après coup). */
  repaint(): void;
  /** Tension 0..1 (cf. engine/tension.ts) pour les effets propres au round. */
  setTension(t: number): void;
  /** Verdict de la question (Labyrinthe : le monde du thème est désactivé, le round relaie au décor). */
  onAnswer?(correct: boolean, streak: number): void;
  /** Point monde à viser pour un choix / VALIDER (tests, démos). */
  aimPoint(kind: "option" | "validate", index: number): THREE.Vector3 | null;
  /** Données de diagnostic pour le hook de test `window.__arena`. */
  debugInfo(): Record<string, unknown>;
  /** Libère TOUT (scène, géométries, matériaux, textures, lumières). */
  dispose(): void;
}

export interface ModeDef {
  id: ModeId;
  /** Libellé affiché dans le menu (français). */
  name: string;
  description: string;
  /** Compte à rebours par question. */
  timed: boolean;
  /** true : le round construit son propre décor, le monde du thème (arène) est désactivé pendant la partie. */
  ownWorld: boolean;
  /** false : ni arme, ni tir, ni réticule, ni bouton TIR (on avance uniquement en marchant). */
  armed: boolean;
  /** true : on répond en franchissant des portes (logique de modes/mazeLogic.ts) plutôt qu'en tirant. */
  walk: boolean;
  createRound(host: RoundHost, init: RoundInit): Round;
}
