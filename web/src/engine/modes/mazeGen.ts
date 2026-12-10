/**
 * Générateur PUR et seedable des salles du mode Labyrinthe (aucune dépendance à Three.js ni au DOM : testé dans
 * mazeGen.test.ts). Une salle = une question ; une porte par choix, surmontée d'un panneau de texte.
 *
 * Repère de la salle : origine au CENTRE du sol, x vers la droite, y vers le haut, le joueur entre par le mur du fond
 * (z = +d/2), regarde vers -z et voit le mur « avant » (z = -d/2). Murs porteurs de portes : avant, gauche, droite.
 * Chaque mur a une coordonnée `u` croissante dans l'ordre de lecture (gauche : fond → avant ; avant : gauche → droite ;
 * droite : avant → fond), si bien que A, B, C… se lisent en tournant dans le sens horaire.
 */
import { EYE_Y, fovForAspect, NDC_X_LIMIT, panelSize, PANEL_WIDTH, projectNdc, VIEW_PITCH, type PanelSize } from "../layout";
import type { Aabb } from "../collision";

export type WallId = "front" | "left" | "right";

export const DOOR_W = 2.4;
export const DOOR_H = 3.2;
/** Largeur réservée à une porte sur son mur : le panneau (le plus large) + un jeu entre voisins. */
export const SLOT = PANEL_WIDTH + 0.8;
/** Distance minimale entre le bord d'un panneau et un angle de la salle (jamais de panneau « dans le coin »). */
export const EDGE = 1.0;
/** Zone du fond de salle laissée libre de portes latérales (le joueur apparaît là). */
export const BACK_ZONE = 3.5;
export const PLAYER_R = 0.45;
/** Distance caméra / mur du fond d'un cul-de-sac : à 1 m la texture (128 texels/m) est agrandie ×3,9 à 720p (seuil : ≤ 4). */
export const END_VIEW_DIST = 1.0;
/** Piédestal de l'alcôve : recul par rapport au fond et côté du cube (partagés par la géométrie et la zone marchable). */
export const ALCOVE_PEDESTAL = { offset: 0.8, size: 0.9 } as const;
/** Le cercle du joueur s'arrête contre la face avant du piédestal. */
export const ALCOVE_END_GAP = ALCOVE_PEDESTAL.offset + ALCOVE_PEDESTAL.size / 2 + PLAYER_R;
/** Hauteur libre entre le haut de la porte et le bas du panneau, et entre le haut du panneau et le plafond. */
const PANEL_LIFT = 0.5;
const CEILING_GAP = 0.6;
export const MIN_W = 14;
export const MIN_D = 14;

export interface DoorPlacement {
  /** Indice du choix ; la porte « Prochaine question » a l'indice `chars.length`. */
  index: number;
  kind: "answer" | "next";
  letter: string;
  wall: WallId;
  /** Coordonnée le long du mur (cf. en-tête). */
  u: number;
  /** Centre du seuil au sol, dans le repère de la salle. */
  x: number;
  z: number;
  /** Rotation Y du repère local de la porte : son +z local regarde vers l'intérieur de la salle. */
  rotY: number;
  w: number;
  h: number;
  panel: PanelSize;
  /** Altitude du centre du panneau. */
  panelY: number;
}

export interface RoomLayout {
  seed: number;
  w: number;
  d: number;
  h: number;
  spawn: { x: number; z: number; yaw: number };
  doors: DoorPlacement[];
}

const LETTERS = "ABCDEFGHIJKL";

/** PRNG mulberry32 : petit, rapide, reproductible (même graine => même salle). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const roundHalf = (v: number) => Math.round(v * 2) / 2;

/** Répartit `k` portes sur l'intervalle [lo, hi] de u : créneaux de SLOT séparés par des écarts aléatoires. */
function placeOnWall(k: number, lo: number, hi: number, rng: () => number): number[] {
  if (k === 0) return [];
  const free = Math.max(0, hi - lo - k * SLOT - 2 * EDGE);
  const raw = Array.from({ length: k + 1 }, () => rng() + 0.05);
  const total = raw.reduce((s, v) => s + v, 0);
  const out: number[] = [];
  let cursor = lo + EDGE;
  for (let i = 0; i < k; i++) {
    cursor += (raw[i]! / total) * free;
    out.push(cursor + SLOT / 2);
    cursor += SLOT;
  }
  return out;
}

export const NEXT_LABEL = "Prochaine question";

/** Ratio de conception 16:10 : la salle n'est pas recalculée au redimensionnement (mazeRound.ts). */
export const DESIGN_ASPECT = 1.6;
/** Profondeur maximale (m) à laquelle on accepte d'agrandir une salle pour y faire tenir les panneaux de face. */
const MAX_D = 40;

/**
 * Plus grand |x| en NDC des coins des panneaux du mur avant, vus du point d'apparition (yaw 0, pitch initial).
 * Limites : à 4:3 et en portrait des panneaux de face restent coupés (le joueur tourne la tête) ; les portes des
 * murs latéraux sont hors champ au spawn par conception ; `fovForAspect` est identique à celle de l'Arène.
 */
export function frontPanelsMaxNdcX(room: Pick<RoomLayout, "w" | "d" | "doors" | "spawn">, aspect = DESIGN_ASPECT): number {
  const cam = { aspect, vfovDeg: fovForAspect(aspect), eyeY: EYE_Y, pitch: VIEW_PITCH };
  let max = 0;
  for (const door of room.doors) {
    if (door.wall !== "front") continue;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const n = projectNdc({ x: door.x + (sx * door.panel.w) / 2 - room.spawn.x, y: door.panelY + (sy * door.panel.h) / 2, z: -room.d / 2 - room.spawn.z }, cam);
      max = Math.max(max, Math.abs(n.x));
    }
  }
  return max;
}

/**
 * @param seed graine (entier) : même graine + mêmes textes => même salle.
 * @param chars nombre de caractères de chaque choix (détermine la taille de son panneau).
 * @param withNext ajoute la porte « Prochaine question » (index = chars.length, toujours sur le mur avant) :
 *   questions à choix multiples, où l'on valide en la franchissant.
 */
export function generateRoom(seed: number, chars: number[], withNext = false): RoomLayout {
  const rng = mulberry32(seed);
  const n = chars.length;
  const total = n + (withNext ? 1 : 0);
  const sizes = [...chars.map(panelSize), ...(withNext ? [panelSize(NEXT_LABEL.length)] : [])];

  // Répartition : au moins une porte « de face » ; dès 3 portes au moins une porte latérale (plusieurs murs), 2 max par côté.
  let sideTotal: number;
  if (total <= 1) sideTotal = 0;
  else if (total === 2) sideTotal = rng() < 0.5 ? 0 : 1;
  else sideTotal = 1 + Math.floor(rng() * Math.min(4, total - 1));
  sideTotal = Math.min(4, Math.max(sideTotal, 0));
  const left = rng() < 0.5 ? Math.ceil(sideTotal / 2) : Math.floor(sideTotal / 2);
  const right = sideTotal - left;
  const front = total - sideTotal;

  const w = roundHalf(Math.max(MIN_W, front * SLOT + 2 * EDGE) + rng() * 5);
  const sideMax = Math.max(left, right);
  const d0 = roundHalf(Math.max(MIN_D, sideMax * SLOT + 2 * EDGE + BACK_ZONE) + rng() * 5);
  const maxPanelH = sizes.length ? Math.max(...sizes.map(s => s.h)) : 3.2;
  const h = Math.ceil((DOOR_H + PANEL_LIFT + maxPanelH + CEILING_GAP) * 2) / 2;

  // Les tirages restants sont rejoués à l'identique pour chaque `d` essayé : les `u` du mur avant ne dépendent pas de `d`, ceux des murs latéraux si (leur plage dépend de `d`) ; le déterminisme vient de la bande rejouée, pas d'une indépendance.
  const tape: number[] = [];
  const build = (d: number): RoomLayout => {
    let i = 0;
    const draw = () => (tape[i] ??= rng(), tape[i++]!);
    // Créneaux dans l'ordre de lecture : mur gauche (u = -z, du fond vers l'avant), avant (gauche → droite), droit (avant → fond).
    const slots: Array<{ wall: WallId; u: number }> = [
      ...placeOnWall(left, -(d / 2 - BACK_ZONE), d / 2, draw).map(u => ({ wall: "left" as WallId, u })),
      ...placeOnWall(front, -w / 2, w / 2, draw).map(u => ({ wall: "front" as WallId, u })),
      ...placeOnWall(right, -d / 2, d / 2 - BACK_ZONE, draw).map(u => ({ wall: "right" as WallId, u })),
    ];
    // La porte « Prochaine question » prend le créneau central du mur avant : toujours en face, jamais cachée sur un côté.
    const nextSlot = withNext ? left + Math.floor(front / 2) : -1;
    const doors: DoorPlacement[] = [];
    let answer = 0;
    slots.forEach(({ wall, u }, k) => {
      const isNext = k === nextSlot;
      const index = isNext ? n : answer++;
      const size = sizes[index]!;
      const [x, z, rotY] = wall === "front" ? [u, -d / 2, 0] : wall === "left" ? [-w / 2, -u, Math.PI / 2] : [w / 2, u, -Math.PI / 2];
      doors.push({ index, kind: isNext ? "next" : "answer", letter: isNext ? ">" : (LETTERS[index] ?? String(index + 1)), wall, u, x, z, rotY, w: DOOR_W, h: DOOR_H, panel: size, panelY: DOOR_H + PANEL_LIFT + size.h / 2 });
    });
    doors.sort((p, q) => p.index - q.index);
    return { seed, w, d, h, spawn: { x: 0, z: d / 2 - 1.6, yaw: 0 }, doors };
  };
  // Élargit la salle (pas de 0,5 m) jusqu'à ce que les panneaux de face tiennent dans le champ au ratio de conception.
  let d = d0, room = build(d);
  while (frontPanelsMaxNdcX(room) > NDC_X_LIMIT && d < MAX_D) room = build((d += 0.5));
  return room;
}

/** Région autorisée pour le CENTRE du joueur. */
export function roomBounds(room: Pick<RoomLayout, "w" | "d">, r = PLAYER_R): Aabb {
  return { minX: -room.w / 2 + r, maxX: room.w / 2 - r, minZ: -room.d / 2 + r, maxZ: room.d / 2 - r };
}

/** Distance du point au plan du mur de la porte (positive vers l'intérieur) et position le long du mur. */
function wallFrame(room: Pick<RoomLayout, "w" | "d">, door: Pick<DoorPlacement, "wall">, px: number, pz: number) {
  switch (door.wall) {
    case "front": return { dist: pz + room.d / 2, along: px };
    case "left": return { dist: px + room.w / 2, along: -pz };
    case "right": return { dist: room.w / 2 - px, along: pz };
  }
}

/**
 * Porte « franchie » : le joueur (centre en px, pz) touche le mur dans l'encadrement d'une porte (contact à `reach` près).
 * Les portes fermées sont solides : le joueur est donc arrêté à `PLAYER_R` du mur, et on détecte ce contact.
 */
export function doorContact(room: Pick<RoomLayout, "w" | "d" | "doors">, px: number, pz: number, r = PLAYER_R, reach = 0.3): DoorPlacement | null {
  for (const door of room.doors) {
    const { dist, along } = wallFrame(room, door, px, pz);
    if (dist <= r + reach && Math.abs(along - door.u) <= door.w / 2 - 0.1) return door;
  }
  return null;
}

/** Profondeur du joueur au-delà du plan du mur de la porte (positive = dans le couloir) et position le long du mur. */
export function doorFrame(room: Pick<RoomLayout, "w" | "d">, door: Pick<DoorPlacement, "wall">, px: number, pz: number): { depth: number; along: number } {
  const f = wallFrame(room, door, px, pz);
  return { depth: -f.dist, along: f.along };
}

/** Profondeur à partir de laquelle le joueur est « passé » dans le couloir (seuil franchi, pas un simple contact). */
export const CROSS_DEPTH = 0.3;

/** Le joueur a-t-il franchi le seuil de cette porte (dans l'encadrement, au-delà du plan du mur) ? */
export function doorCrossing(room: Pick<RoomLayout, "w" | "d">, door: DoorPlacement, px: number, pz: number): boolean {
  const { depth, along } = doorFrame(room, door, px, pz);
  return depth > CROSS_DEPTH && Math.abs(along - door.u) <= door.w / 2;
}

/** Porte dont le couloir contient le joueur (ou null s'il est dans la salle). */
export function corridorOf(room: Pick<RoomLayout, "w" | "d" | "doors">, px: number, pz: number): DoorPlacement | null {
  return room.doors.find(d => doorCrossing(room, d, px, pz)) ?? null;
}

/**
 * Zone où le CENTRE du joueur peut marcher dans le couloir de `door` (longueur `length`). Elle empiète de `r` dans la salle
 * pour que l'union avec la salle soit continue au niveau du seuil ; latéralement elle suit l'encadrement.
 */
export function corridorRect(room: Pick<RoomLayout, "w" | "d">, door: DoorPlacement, length: number, r = PLAYER_R, endGap = r): Aabb {
  const hw = door.w / 2 - r, out = length - endGap, into = r;
  switch (door.wall) {
    case "front": return { minX: door.x - hw, maxX: door.x + hw, minZ: -room.d / 2 - out, maxZ: -room.d / 2 + into };
    case "left": return { minX: -room.w / 2 - out, maxX: -room.w / 2 + into, minZ: door.z - hw, maxZ: door.z + hw };
    case "right": return { minX: room.w / 2 - into, maxX: room.w / 2 + out, minZ: door.z - hw, maxZ: door.z + hw };
  }
}

/** Point du sol à `dist` devant la porte, côté intérieur. */
export function approachPoint(room: Pick<RoomLayout, "w" | "d">, door: DoorPlacement, dist: number): { x: number; z: number } {
  switch (door.wall) {
    case "front": return { x: door.x, z: -room.d / 2 + dist };
    case "left": return { x: -room.w / 2 + dist, z: door.z };
    case "right": return { x: room.w / 2 - dist, z: door.z };
  }
}

export interface WallRect { u0: number; u1: number; v0: number; v1: number }

/**
 * Découpe un mur (u centré sur 0, de -length/2 à length/2) en rectangles pleins autour des ouvertures de porte :
 * on peut ainsi voir le couloir à travers une porte ouverte. Pur : la somme des aires = mur - ouvertures.
 */
export function wallRects(length: number, height: number, doorH: number, openings: Array<{ c: number; w: number }>): WallRect[] {
  const sorted = [...openings].sort((a, b) => a.c - b.c);
  const rects: WallRect[] = [];
  let cursor = -length / 2;
  for (const o of sorted) {
    const a = o.c - o.w / 2, b = o.c + o.w / 2;
    if (a > cursor) rects.push({ u0: cursor, u1: a, v0: 0, v1: height });
    rects.push({ u0: a, u1: b, v0: doorH, v1: height });
    cursor = b;
  }
  if (cursor < length / 2) rects.push({ u0: cursor, u1: length / 2, v0: 0, v1: height });
  return rects;
}

/** Longueur et ouvertures d'un mur de la salle, dans la coordonnée u de ce mur (centrée). */
export function wallOpenings(room: RoomLayout, wall: WallId): { length: number; openings: Array<{ c: number; w: number }> } {
  const doors = room.doors.filter(d => d.wall === wall);
  if (wall === "front") return { length: room.w, openings: doors.map(d => ({ c: d.u, w: d.w })) };
  // Sur les murs latéraux, `u` est déjà centré sur le milieu du mur (u = ∓z), donc réutilisable tel quel.
  return { length: room.d, openings: doors.map(d => ({ c: d.u, w: d.w })) };
}

/** Nouvelle graine pour la salle `i` d'une partie : stable pour (graine de partie, question). */
export function roomSeed(gameSeed: number, questionIndex: number): number {
  return (Math.imul(gameSeed ^ 0x9e3779b9, 2654435761) + Math.imul(questionIndex + 1, 40503)) >>> 0;
}
