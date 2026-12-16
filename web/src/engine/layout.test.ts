import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { canvasSize, EYE_Y, fovForAspect, horizontalFov, layoutPanels, NDC_X_LIMIT, NDC_Y_LIMIT, panelClass, panelCorners, PANEL_TOP_MAX, panelSize, PANEL_WIDTH, projectNdc, VIEW_PITCH, type PanelPlacement } from "./layout";

/** Viewports cibles (ARCHITECTURE §8). */
const VIEWPORTS: Array<[number, number]> = [[320, 568], [375, 667], [390, 844], [414, 896], [768, 1024], [1024, 768], [1280, 720], [1920, 1080], [844, 390]];
const HALF = 22;
const SPAWN_Z = 12;

/** Segment du panneau dans le plan horizontal (extrémités), tangent au cercle. */
function segment(p: PanelPlacement): [number, number, number, number] {
  const tx = Math.cos(p.angle), tz = Math.sin(p.angle);
  return [p.x - (tx * p.w) / 2, p.z - (tz * p.w) / 2, p.x + (tx * p.w) / 2, p.z + (tz * p.w) / 2];
}
function ccw(ax: number, az: number, bx: number, bz: number, cx: number, cz: number) {
  return (cz - az) * (bx - ax) - (bz - az) * (cx - ax);
}
function segmentsIntersect(s: number[], t: number[]) {
  const [a, b, c, d] = [[s[0]!, s[1]!], [s[2]!, s[3]!], [t[0]!, t[1]!], [t[2]!, t[3]!]] as const;
  const d1 = ccw(a[0], a[1], b[0], b[1], c[0], c[1]), d2 = ccw(a[0], a[1], b[0], b[1], d[0], d[1]);
  const d3 = ccw(c[0], c[1], d[0], d[1], a[0], a[1]), d4 = ccw(c[0], c[1], d[0], d[1], b[0], b[1]);
  return d1 * d2 < 0 && d3 * d4 < 0;
}
/** Deux rectangles 3D se chevauchent si leurs projections au sol se croisent ET leurs plages verticales se recouvrent. */
function overlaps(p: PanelPlacement, q: PanelPlacement) {
  const yOverlap = Math.abs(p.y - q.y) < (p.h + q.h) / 2;
  if (!yOverlap) return false;
  // Marge : on considère aussi les segments quasi-contigus (distance < 0,05) comme un recouvrement.
  const [x1, z1, x2, z2] = segment(p), [u1, v1, u2, v2] = segment(q);
  return segmentsIntersect([x1, z1, x2, z2], [u1, v1, u2, v2]) || Math.min(Math.hypot(x2 - u1, z2 - v1), Math.hypot(x1 - u2, z1 - v2)) < 0.05;
}

const TEXT_SETS: Record<string, number[]> = {
  "2 courts": [5, 12],
  "3 courts": [5, 12, 20],
  "4 moyens": [30, 40, 50, 59],
  "5 courts": [5, 6, 7, 8, 9],
  "5 mixtes": [10, 62, 119, 120, 121],
  "4 dont 1 long": [10, 10, 10, 130],
  "5 longs": [130, 130, 130, 130, 130],
  "8 longs (max import)": Array(8).fill(300),
  "6 moyens": [70, 80, 90, 100, 110, 119],
};

describe("classes de panneau", () => {
  it("applique les seuils 24 / 60 / 120", () => {
    expect([0, 24, 25, 60, 61, 120, 121, 900].map(panelClass)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    expect([10, 40, 100, 200].map(c => panelSize(c).h)).toEqual([3.2, 3.8, 4.8, 6.0]);
    expect(panelSize(10).w).toBe(PANEL_WIDTH);
  });
  it("le canvas a le ratio du panneau", () => {
    for (const c of [10, 40, 100, 200]) {
      const s = panelSize(c), cv = canvasSize(s);
      expect(cv.width / cv.height).toBeCloseTo(s.w / s.h, 2);
    }
  });
  it("élargit le FOV vertical en portrait", () => {
    expect(fovForAspect(16 / 9)).toBe(72);
    expect(fovForAspect(0.46)).toBeGreaterThan(90);
    expect(fovForAspect(0.1)).toBeLessThanOrEqual(100);
    expect(horizontalFov(fovForAspect(0.46), 0.46)).toBeGreaterThan(0.9);
  });
});

describe("layoutPanels", () => {
  for (const [vw, vh] of VIEWPORTS) {
    for (const [name, chars] of Object.entries(TEXT_SETS)) {
      it(`${vw}x${vh} / ${name} : aucun chevauchement, dans la salle`, () => {
        const r = layoutPanels(chars, { aspect: vw / vh });
        expect(r.panels).toHaveLength(chars.length);
        for (let i = 0; i < r.panels.length; i++) {
          const p = r.panels[i]!;
          expect(p.index).toBe(i);
          expect(p.y - p.h / 2).toBeGreaterThanOrEqual(1.2);
          expect(Math.abs(p.x)).toBeLessThan(HALF - 1);
          expect(SPAWN_Z + p.z).toBeGreaterThan(-HALF + 1);
          for (let j = i + 1; j < r.panels.length; j++) expect(overlaps(p, r.panels[j]!), `${i} x ${j}`).toBe(false);
        }
      });
    }
  }

  it("1 rangée pour <= 4 textes courts, 2 rangées dès 5 choix ou un texte long", () => {
    expect(layoutPanels([5, 5, 5, 5], { aspect: 16 / 9 }).rows).toBe(1);
    expect(layoutPanels([5, 5, 5, 5, 5], { aspect: 16 / 9 }).rows).toBe(2);
    expect(layoutPanels([5, 5, 130], { aspect: 16 / 9 }).rows).toBe(2);
    expect(layoutPanels([5, 5, 120], { aspect: 16 / 9 }).rows).toBe(1);
  });

  it("2 rangées : la première moitié est en haut, ordre conservé", () => {
    const r = layoutPanels([5, 5, 5, 5, 5], { aspect: 16 / 9 });
    expect(r.panels.map(p => p.row)).toEqual([0, 0, 0, 1, 1]);
    const top = r.panels.filter(p => p.row === 0);
    expect(top[0]!.angle).toBeLessThan(top[1]!.angle);
    expect(top[0]!.y).toBeGreaterThan(r.panels[3]!.y);
  });

  it("en portrait, les panneaux tiennent dans le FOV horizontal quand la salle le permet", () => {
    const aspect = 390 / 844;
    const r = layoutPanels([5, 6, 7, 8, 9], { aspect });
    const hfov = horizontalFov(r.vfovDeg, aspect);
    for (const row of [0, 1]) {
      const ps = r.panels.filter(p => p.row === row);
      const span = Math.max(...ps.map(p => p.angle + Math.atan(p.w / 2 / r.distance))) - Math.min(...ps.map(p => p.angle - Math.atan(p.w / 2 / r.distance)));
      expect(span).toBeLessThanOrEqual(hfov);
    }
    expect(r.distance).toBeGreaterThan(layoutPanels([5, 6, 7, 8, 9], { aspect: 16 / 9 }).distance);
  });

  it("un seul choix ou aucun ne plante pas", () => {
    expect(layoutPanels([10], { aspect: 1 }).panels).toHaveLength(1);
    expect(layoutPanels([], { aspect: 1 }).panels).toHaveLength(0);
  });
});

/** Viewports du §8 + écrans larges signalés par le propriétaire (2000x1100) et ultra-large (21:9 : 2560x1080). */
const NDC_VIEWPORTS: Array<[number, number]> = [...VIEWPORTS, [2000, 1100], [2560, 1080]];
const NDC_SETS = Object.fromEntries(Object.entries(TEXT_SETS).filter(([k]) => !k.startsWith("8 longs")));

describe("champ de vision (NDC)", () => {
  /** Référence indépendante : vraie PerspectiveCamera de Three.js, même pose que le joueur à l'apparition. */
  function threeNdc(aspect: number, pt: { x: number; y: number; z: number }) {
    const cam = new THREE.PerspectiveCamera(fovForAspect(aspect), aspect, 0.05, 300);
    cam.rotation.order = "YXZ";
    cam.position.set(0, EYE_Y, SPAWN_Z);
    cam.rotation.set(VIEW_PITCH, 0, 0);
    cam.updateMatrixWorld(true);
    return new THREE.Vector3(pt.x, pt.y, SPAWN_Z + pt.z).project(cam);
  }

  it("projectNdc concorde avec THREE.PerspectiveCamera", () => {
    for (const aspect of [0.46, 1, 16 / 9, 21 / 9]) {
      const r = layoutPanels([5, 62, 119, 120, 121], { aspect });
      for (const p of r.panels) for (const c of panelCorners(p)) {
        const mine = projectNdc(c, { aspect, vfovDeg: r.vfovDeg, eyeY: EYE_Y, pitch: VIEW_PITCH });
        const ref = threeNdc(aspect, c);
        expect(mine.x).toBeCloseTo(ref.x, 6);
        expect(mine.y).toBeCloseTo(ref.y, 6);
      }
    }
  });

  for (const [vw, vh] of NDC_VIEWPORTS) {
    for (const [name, chars] of Object.entries(NDC_SETS)) {
      it(`${vw}x${vh} / ${name} : tous les coins des panneaux ont |x| < 1`, () => {
        const aspect = vw / vh;
        const r = layoutPanels(chars, { aspect });
        for (const p of r.panels) for (const c of panelCorners(p)) {
          const n = threeNdc(aspect, c);
          expect(Math.abs(n.x), `panneau ${p.index}`).toBeLessThan(1);
          expect(n.z).toBeLessThan(1); // devant la caméra
        }
      });
    }
  }

  /** Coins d'un vrai Object3D posé comme dans targets.ts : `lookAt` vers les yeux, donc incliné vers le joueur. */
  function threeCorners(p: PanelPlacement) {
    const o = new THREE.Object3D();
    o.position.set(p.x, p.y, SPAWN_Z + p.z);
    o.lookAt(0, EYE_Y, SPAWN_Z);
    o.updateMatrixWorld(true);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => new THREE.Vector3(sx! * p.w / 2, sy! * p.h / 2, 0).applyMatrix4(o.matrixWorld));
  }

  it("panelCorners suit l'inclinaison réelle (Object3D.lookAt vers les yeux)", () => {
    for (const aspect of [9 / 19.5, 16 / 9, 21 / 9]) {
      const r = layoutPanels([10, 10, 10, 10, 10, 10], { aspect });
      expect(r.rows).toBe(2);
      for (const p of r.panels) {
        const ref = threeCorners(p);
        panelCorners(p).forEach((c, k) => {
          expect(c.x).toBeCloseTo(ref[k]!.x, 6);
          expect(c.y).toBeCloseTo(ref[k]!.y, 6);
          expect(SPAWN_Z + c.z).toBeCloseTo(ref[k]!.z, 6);
        });
      }
    }
  });

  // Cas mesurés en revue où l'inclinaison faisait sortir le haut des panneaux des marges garanties.
  const TILT_CASES: Array<[string, number, number[]]> = [
    ["portrait 9:19,5, 4 longs", 9 / 19.5, [80, 90, 100, 110]],
    ["16:9, 2 rangées", 16 / 9, [10, 10, 10, 10, 10, 10]],
    ["16:9, 4 longs", 16 / 9, [120, 130, 110, 125]],
    ["4:3", 4 / 3, [200, 40, 40, 40]],
    ["21:9", 21 / 9, [150, 150, 150, 150, 150, 150]],
  ];
  for (const [name, aspect, chars] of TILT_CASES) {
    it(`${name} : panneaux inclinés dans les marges NDC`, () => {
      for (const p of layoutPanels(chars, { aspect }).panels) for (const c of threeCorners(p)) {
        const n = threeNdc(aspect, { x: c.x, y: c.y, z: c.z - SPAWN_Z });
        expect(Math.abs(n.x), `panneau ${p.index}`).toBeLessThanOrEqual(NDC_X_LIMIT);
        expect(n.y, `panneau ${p.index}`).toBeLessThanOrEqual(NDC_Y_LIMIT);
      }
    });
  }

  it("8 panneaux longs : tient dans le champ sur les écrans paysage (la salle borne la distance)", () => {
    for (const [vw, vh] of NDC_VIEWPORTS.filter(([w, h]) => w >= h)) {
      const aspect = vw / vh;
      for (const p of layoutPanels(TEXT_SETS["8 longs (max import)"]!, { aspect }).panels) for (const c of panelCorners(p)) expect(Math.abs(threeNdc(aspect, c).x)).toBeLessThan(1);
    }
  });

  it("hauteur max des cartes : 4 choix de toutes classes, tous formats, sous PANEL_TOP_MAX avec marge", () => {
    const lens = [10, 40, 100, 200];
    let worst = 0;
    for (const [vw, vh] of VIEWPORTS) for (const a of lens) for (const b of lens) for (const c of lens) for (const d of lens) {
      for (const p of layoutPanels([a, b, c, d], { aspect: vw / vh }).panels) for (const k of panelCorners(p)) worst = Math.max(worst, k.y);
    }
    expect(worst).toBeLessThanOrEqual(PANEL_TOP_MAX - 1);
  });
});
