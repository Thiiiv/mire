import { ArenaRound } from "./arenaRound";
import { MazeRound } from "./mazeRound";
import type { ModeDef, ModeId } from "./types";

/**
 * Registre des modes de jeu. Pour en ajouter un : l'ajouter à `ModeId` (types.ts) puis ici. Les modes se combinent
 * avec n'importe quelle banque, sujet et thème : un mode ne touche ni à l'API ni au score de base.
 */
export const MODES: Record<ModeId, ModeDef> = {
  arena: {
    id: "arena", name: "Arène", timed: false, ownWorld: false, armed: true, walk: false,
    description: "Les réponses flottent devant toi : tire sur la bonne.",
    createRound: (host, init) => new ArenaRound(host, init),
  },
  maze: {
    id: "maze", name: "Labyrinthe", timed: false, ownWorld: true, armed: false, walk: true,
    description: "Sans arme : une salle par question, une porte par réponse. Une mauvaise porte mène à un cul-de-sac.",
    createRound: (host, init) => new MazeRound(host, init),
  },
  timed: {
    id: "timed", name: "Contre-la-montre", timed: true, ownWorld: false, armed: true, walk: false,
    description: "Comme l'arène, mais chaque question a un temps limité : plus tu réponds vite, plus tu gagnes de points.",
    createRound: (host, init) => new ArenaRound(host, init),
  },
};

export const MODE_IDS = Object.keys(MODES) as ModeId[];
export const DEFAULT_MODE: ModeId = "arena";
export type { ModeDef, ModeId, Round, RoundHost, RoundInit, PickResult } from "./types";
