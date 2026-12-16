/**
 * Calcul PUR (sans Three.js, sans DOM) de la disposition des panneaux-réponses.
 * Isolé pour être testé : c'est ici que se joue l'exigence « aucun chevauchement, rien hors champ ».
 *
 * Repère : les panneaux sont posés sur un arc centré sur le point d'apparition du joueur (x, z relatifs à ce point).
 * Un panneau est un segment tangent au cercle, tourné vers le centre. Vu du centre, il occupe un « coin » angulaire
 * [a - atan(w/2D), a + atan(w/2D)] : deux coins disjoints => deux segments disjoints, donc pas de chevauchement.
 */

/** Hauteur des yeux et inclinaison initiale du regard : partagées avec Player pour que le calcul de champ de vision soit exact. */
export const EYE_Y = 1.7;
export const VIEW_PITCH = -0.1;
/** Marges NDC : tout coin de panneau doit rester dans |x| <= NDC_X_LIMIT (marge de sécurité contre les bords) et sous NDC_Y_LIMIT. */
export const NDC_X_LIMIT = 0.94;
export const NDC_Y_LIMIT = 0.92;

/**
 * Hauteur monde que le haut d'un panneau ne dépasse jamais (4 choix au plus, `capChoices`, toutes classes de texte, tous
 * formats d'écran : garanti par layout.test.ts). Les mondes d'arène doivent s'élever plus haut, sinon une carte perce le plafond.
 */
export const PANEL_TOP_MAX = 16;

/** Largeur monde commune à tous les panneaux. */
export const PANEL_WIDTH = 6.4;

/** 4 classes selon la longueur du texte (ARCHITECTURE §7.2). */
const CLASS_LIMITS = [
  { maxChars: 24, height: 3.2 },
  { maxChars: 60, height: 3.8 },
  { maxChars: 120, height: 4.8 },
  { maxChars: Infinity, height: 6.0 },
] as const;

export type PanelClass = 0 | 1 | 2 | 3;

export interface PanelSize { cls: PanelClass; w: number; h: number }

export function panelClass(chars: number): PanelClass {
  const i = CLASS_LIMITS.findIndex(c => chars <= c.maxChars);
  return (i < 0 ? 3 : i) as PanelClass;
}

export function panelSize(chars: number): PanelSize {
  const cls = panelClass(chars);
  return { cls, w: PANEL_WIDTH, h: CLASS_LIMITS[cls].height };
}

/** Taille du canvas : même ratio que le panneau monde, sinon le texte serait déformé. */
export function canvasSize(size: { w: number; h: number }, canvasWidth = 1024): { width: number; height: number } {
  return { width: canvasWidth, height: Math.round((canvasWidth * size.h) / size.w) };
}

/** Plus la fenêtre est étroite (portrait), plus le FOV vertical s'élargit pour garder un FOV horizontal exploitable. */
export function fovForAspect(aspect: number): number {
  if (aspect >= 1) return 72;
  return Math.min(100, 72 + (1 - aspect) * 55);
}

/** FOV horizontal (rad) déduit du FOV vertical (deg) et du ratio. */
export function horizontalFov(vfovDeg: number, aspect: number): number {
  return 2 * Math.atan(aspect * Math.tan((vfovDeg * Math.PI) / 360));
}

export interface NdcPoint { x: number; y: number; depth: number }

/**
 * Projette un point (repère relatif au point d'apparition : x droite, y monde, z avant = -z) en coordonnées normalisées
 * (NDC) pour une caméra à hauteur `eyeY`, regardant vers -z avec une inclinaison `pitch` (rad, < 0 = vers le bas).
 * Même modèle qu'une PerspectiveCamera (fov vertical) : vérifié contre Three.js dans layout.test.ts.
 */
export function projectNdc(p: { x: number; y: number; z: number }, cam: { aspect: number; vfovDeg: number; eyeY: number; pitch: number }): NdcPoint {
  const y = p.y - cam.eyeY;
  const c = Math.cos(cam.pitch), s = Math.sin(cam.pitch);
  const yv = y * c + p.z * s;
  const depth = -(-y * s + p.z * c);
  const tanV = Math.tan((cam.vfovDeg * Math.PI) / 360);
  return { x: p.x / (depth * tanV * cam.aspect), y: yv / (depth * tanV), depth };
}

/**
 * Coins (monde, relatifs au point d'apparition) d'un panneau placé par layoutPanels.
 * targets.ts oriente chaque panneau vers les yeux (`lookAt(0, eyeY, 0)`) : il est donc incliné de `pitch` et son haut
 * se rapproche du joueur. Le solveur doit voir cette géométrie réelle, sinon les marges NDC ne sont plus garanties.
 */
export function panelCorners(p: PanelPlacement, eyeY = EYE_Y): Array<{ x: number; y: number; z: number }> {
  const tx = Math.cos(p.angle) * p.w / 2, tz = Math.sin(p.angle) * p.w / 2;
  const pitch = Math.atan2(p.y - eyeY, Math.hypot(p.x, p.z)); // > 0 : panneau au-dessus des yeux, penché vers le joueur
  // Axe « haut » local du panneau après lookAt : vertical basculé vers le centre (direction -(sin a, -cos a)).
  const hy = Math.cos(pitch) * p.h / 2, hr = Math.sin(pitch) * p.h / 2;
  const ux = -Math.sin(p.angle) * hr, uz = Math.cos(p.angle) * hr;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => ({ x: p.x + sx! * tx + sy! * ux, y: p.y + sy! * hy, z: p.z + sx! * tz + sy! * uz }));
}

/** Plus grand |x| et plus grand y (NDC) de tous les coins ; `depthMin` <= 0 signifierait un coin derrière la caméra. */
export function panelsNdcExtent(panels: PanelPlacement[], cam: { aspect: number; vfovDeg: number; eyeY: number; pitch: number }) {
  let maxAbsX = 0, maxY = -Infinity, depthMin = Infinity;
  for (const p of panels) for (const c of panelCorners(p, cam.eyeY)) {
    const n = projectNdc(c, cam);
    maxAbsX = Math.max(maxAbsX, Math.abs(n.x)); maxY = Math.max(maxY, n.y); depthMin = Math.min(depthMin, n.depth);
  }
  return { maxAbsX, maxY, depthMin };
}

export interface LayoutOptions {
  aspect: number;
  baseDistance?: number;
  maxDistance?: number;
  /** Espace libre entre deux panneaux voisins (unités monde). */
  gap?: number;
  rowGap?: number;
  /** Arc total confortable (rad) : au-delà, on passe sur deux rangées. */
  maxArc?: number;
  /** Altitude du bas de la rangée inférieure (au-dessus de la tête pour ne pas masquer la cible VALIDER). */
  bottomY?: number;
  eyeY?: number;
}

export interface PanelPlacement {
  index: number;
  cls: PanelClass;
  w: number;
  h: number;
  /** 0 = rangée haute (ou unique), 1 = rangée basse. */
  row: number;
  angle: number;
  x: number;
  y: number;
  z: number;
}

export interface LayoutResult {
  rows: 1 | 2;
  distance: number;
  vfovDeg: number;
  panels: PanelPlacement[];
}

/** Seuil : à partir de 5 choix ou d'un texte > 120 caractères, deux rangées d'office. */
export const TWO_ROW_MIN_CHOICES = 5;

function placeRows(sizes: PanelSize[], rowsOfIdx: number[][], D: number, o: Required<Omit<LayoutOptions, "aspect">>) {
  const panels: PanelPlacement[] = new Array(sizes.length);
  let maxExtent = 0;
  // La rangée basse (dernière) démarre à bottomY ; chaque rangée au-dessus empile hauteur max + rowGap.
  let y = o.bottomY;
  for (let r = rowsOfIdx.length - 1; r >= 0; r--) {
    const idx = rowsOfIdx[r]!;
    const alphas = idx.map(i => Math.atan(sizes[i]!.w / 2 / D));
    const gapA = o.gap / D;
    const total = alphas.reduce((s, a) => s + 2 * a, 0) + gapA * (idx.length - 1);
    maxExtent = Math.max(maxExtent, total);
    const rowH = Math.max(...idx.map(i => sizes[i]!.h));
    let cursor = -total / 2;
    idx.forEach((i, k) => {
      const a = alphas[k]!;
      const angle = cursor + a;
      cursor += 2 * a + gapA;
      const s = sizes[i]!;
      panels[i] = { index: i, cls: s.cls, w: s.w, h: s.h, row: r, angle, x: Math.sin(angle) * D, y: y + rowH / 2, z: -Math.cos(angle) * D };
    });
    y += rowH + o.rowGap;
  }
  return { panels, maxExtent, topY: y - o.rowGap };
}

/**
 * Dispose les panneaux. `charCounts[i]` = longueur du texte du choix i. Ordre conservé (A, B, C…) : rangée haute
 * = première moitié, lecture « comme un livre ».
 * La distance croît par pas de 0,5 jusqu'à ce que l'ensemble tienne dans le champ de vision (horizontal et vertical)
 * et sous l'arc confortable ; plafonnée par `maxDistance` (la salle est bornée).
 */
export function layoutPanels(charCounts: number[], opts: LayoutOptions): LayoutResult {
  const o = {
    baseDistance: 14, maxDistance: 26, gap: 0.7, rowGap: 0.8, maxArc: 2.6, bottomY: 1.3, eyeY: EYE_Y,
    ...opts,
  };
  const vfovDeg = fovForAspect(opts.aspect);
  const cam = { aspect: opts.aspect, vfovDeg, eyeY: o.eyeY, pitch: VIEW_PITCH };
  const sizes = charCounts.map(panelSize);
  const n = sizes.length;
  if (n === 0) return { rows: 1, distance: o.baseDistance, vfovDeg, panels: [] };

  const split = (rows: 1 | 2): number[][] => {
    const all = sizes.map((_, i) => i);
    if (rows === 1) return [all];
    const half = Math.ceil(n / 2);
    return [all.slice(0, half), all.slice(half)];
  };

  const solve = (rows: 1 | 2) => {
    const groups = split(rows);
    let D = o.baseDistance;
    for (;; D += 0.5) {
      const p = placeRows(sizes, groups, D, o);
      // Test exact en NDC (et non en angle) : tan(angle) croît plus vite que l'angle, d'où le panneau D coupé sur écran large.
      const e = panelsNdcExtent(p.panels, cam);
      const ok = p.maxExtent <= o.maxArc && e.depthMin > 0.1 && e.maxAbsX <= NDC_X_LIMIT && e.maxY <= NDC_Y_LIMIT;
      if (ok || D >= o.maxDistance) return { D, ...p, ok };
    }
  };

  const mustTwo = n >= TWO_ROW_MIN_CHOICES || sizes.some(s => s.cls === 3);
  let rows: 1 | 2 = 1;
  let res = solve(1);
  if (mustTwo || !res.ok) {
    rows = n > 1 ? 2 : 1;
    res = rows === 2 ? solve(2) : res;
  }
  return { rows, distance: res.D, vfovDeg, panels: res.panels };
}

/** Cible VALIDER : plus proche, sous la ligne des yeux, face au joueur (jamais sur un panneau). */
export const VALIDATE_LAYOUT = { w: 3, h: 1.1, distance: 7, y: 0.6 } as const;
