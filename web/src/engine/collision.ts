/** Collisions simples (PURES) : joueur = cercle sur le plan XZ, obstacles = boîtes alignées sur les axes (AABB). */

export interface Aabb { minX: number; maxX: number; minZ: number; maxZ: number }

/** Le cercle (x, z, r) recouvre-t-il la boîte ? */
export function circleHitsAabb(x: number, z: number, r: number, b: Aabb): boolean {
  const cx = Math.max(b.minX, Math.min(x, b.maxX));
  const cz = Math.max(b.minZ, Math.min(z, b.maxZ));
  return (x - cx) ** 2 + (z - cz) ** 2 < r * r;
}

/**
 * Déplace le cercle de (dx, dz) en le bornant à `bounds` (région autorisée pour le CENTRE) et en le faisant glisser le
 * long des boîtes (axes résolus séparément : on ne reste jamais « collé » à un mur en avançant en diagonale).
 * Si le cercle démarre déjà DANS une boîte, on ne bloque pas : le joueur doit toujours pouvoir en sortir.
 */
export function moveCircle(x: number, z: number, dx: number, dz: number, r: number, bounds: Aabb, boxes: readonly Aabb[]): { x: number; z: number } {
  const clampX = (v: number) => Math.max(bounds.minX, Math.min(bounds.maxX, v));
  const clampZ = (v: number) => Math.max(bounds.minZ, Math.min(bounds.maxZ, v));
  const stuck = boxes.some(b => circleHitsAabb(x, z, r, b));
  let nx = clampX(x + dx);
  if (!stuck && boxes.some(b => circleHitsAabb(nx, z, r, b))) nx = clampX(x);
  let nz = clampZ(z + dz);
  if (!stuck && boxes.some(b => circleHitsAabb(nx, nz, r, b))) nz = clampZ(z);
  return { x: nx, z: nz };
}

/**
 * Variante pour une zone marchable faite de PLUSIEURS rectangles (salle + couloirs ouverts) : le centre doit rester dans
 * l'un d'eux. Essaie le déplacement complet, puis chaque axe seul (glissement le long des murs). Un joueur déjà hors de
 * toute zone (état anormal) n'est pas bloqué : il ne doit jamais rester coincé.
 */
export function moveInRegion(x: number, z: number, dx: number, dz: number, r: number, rects: readonly Aabb[], boxes: readonly Aabb[]): { x: number; z: number } {
  const inside = (px: number, pz: number) => rects.some(b => px >= b.minX && px <= b.maxX && pz >= b.minZ && pz <= b.maxZ);
  const free = (px: number, pz: number) => inside(px, pz) && !boxes.some(b => circleHitsAabb(px, pz, r, b));
  if (!inside(x, z)) return { x: x + dx, z: z + dz };
  if (free(x + dx, z + dz)) return { x: x + dx, z: z + dz };
  if (free(x + dx, z)) return { x: x + dx, z };
  if (free(x, z + dz)) return { x, z: z + dz };
  return { x, z };
}
