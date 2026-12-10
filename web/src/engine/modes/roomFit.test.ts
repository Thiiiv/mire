import { describe, expect, it } from "vitest";
import { EYE_Y, fovForAspect, NDC_X_LIMIT, projectNdc, VIEW_PITCH } from "../layout";
import { DESIGN_ASPECT, frontPanelsMaxNdcX, generateRoom, MIN_D, type RoomLayout } from "./mazeGen";

const SEEDS = Array.from({ length: 200 }, (_, i) => i);
/** Longueur de chaque choix : 4, 5, 6 choix (dont un texte > 120 caractères), avec ou sans « Prochaine question ». */
const SETS: number[][] = [[30, 40, 50, 60], [30, 40, 50, 60, 70], [70, 80, 90, 100, 110, 119], [130, 40, 50, 60, 70, 80]];
const ROOMS: RoomLayout[] = SETS.flatMap(chars => [false, true].flatMap(multi => SEEDS.map(seed => generateRoom(seed, chars, multi))));

describe("panneaux de face dans le champ", () => {
  it("frontPanelsMaxNdcX : valeur exacte sur un cas calculé à la main", () => {
    const room = { w: 20, d: 16, spawn: { x: 0, z: 8 - 1.6, yaw: 0 }, doors: [{ wall: "front", x: 0, panel: { w: 6.4, h: 1.5 }, panelY: 4.45 }] } as unknown as RoomLayout;
    const corner = projectNdc({ x: 3.2, y: 4.45 + 0.75, z: -8 - (8 - 1.6) }, { aspect: 1.6, vfovDeg: fovForAspect(1.6), eyeY: EYE_Y, pitch: VIEW_PITCH });
    expect(frontPanelsMaxNdcX(room, 1.6)).toBeCloseTo(Math.abs(corner.x), 9);
  });

  it("panneaux de face dans |x| <= NDC_X_LIMIT au ratio de conception", () => {
    for (const room of ROOMS) expect(frontPanelsMaxNdcX(room, DESIGN_ASPECT)).toBeLessThanOrEqual(NDC_X_LIMIT + 1e-9);
  });

  it("aucun coin de panneau de face coupé à 16:9 et 16:10", () => {
    for (const aspect of [16 / 9, 1.6]) for (const room of ROOMS) expect(frontPanelsMaxNdcX(room, aspect)).toBeLessThanOrEqual(1);
  });

  it("d croît (salles non conformes) et reste <= 40", () => {
    for (const room of ROOMS) {
      expect(room.d).toBeLessThanOrEqual(40);
      expect(room.d).toBeGreaterThanOrEqual(MIN_D);
    }
    // Valeurs relevées avant la modification (d d'origine) : 6 choix + Prochaine question, graines 0, 7, 8.
    const before: Record<number, number> = { 0: 14.5, 7: 17.5, 8: 17.5 };
    for (const [seed, d] of Object.entries(before)) {
      expect(generateRoom(Number(seed), [70, 80, 90, 100, 110, 119], true).d).toBeGreaterThan(d);
    }
  });

  it("les u des portes de face ne dépendent pas de d", () => {
    const front = (seed: number) => generateRoom(seed, [30, 40, 50, 60, 70], false).doors.filter(d => d.wall === "front").map(d => d.u);
    expect(front(7)).toEqual([-12.178363743040046, -4.432675995506919, 3.902883817300293, 12.570639570791862]);
    expect(front(8)).toEqual([-11.271036467887727, -3.7730029288877547, 3.9454592288420334, 11.317819254274115]);
    expect(front(9)).toEqual([-10.967971228145293, -3.5941623542613548, 3.679401135878461, 11.107454332434566]);
  });
});
