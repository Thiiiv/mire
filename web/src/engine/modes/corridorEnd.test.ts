import { describe, expect, it } from "vitest";
import { circleHitsAabb, moveInRegion } from "../collision";
import { fovForAspect } from "../layout";
import {
  ALCOVE_END_GAP, ALCOVE_PEDESTAL, approachPoint, corridorRect, END_VIEW_DIST, generateRoom, PLAYER_R, roomBounds, type DoorPlacement,
  type RoomLayout, type WallId,
} from "./mazeGen";

const CROSS_DEPTH = 0.3;
const WALLS: WallId[] = ["front", "left", "right"];

/** Une salle qui a une porte sur chacun des trois murs (sinon les tests seraient creux). */
function roomWithAllWalls(): { room: RoomLayout; doors: Record<WallId, DoorPlacement> } {
  for (let seed = 1; seed <= 200; seed++) {
    const room = generateRoom(seed, [10, 10, 10, 10], false);
    const doors = {} as Record<WallId, DoorPlacement>;
    for (const d of room.doors) doors[d.wall] ??= d;
    if (WALLS.every(w => doors[w])) return { room, doors };
  }
  throw new Error("aucune salle avec une porte sur chaque mur");
}
const { room, doors } = roomWithAllWalls();

/** Distance entre le bord du fond du rectangle marchable et le plan du mur du fond du couloir. */
function endDistance(r: ReturnType<typeof corridorRect>, d: DoorPlacement, length: number): number {
  switch (d.wall) {
    case "front": return r.minZ - (-room.d / 2 - length);
    case "left": return r.minX - (-room.w / 2 - length);
    case "right": return room.w / 2 + length - r.maxX;
  }
}

function walkToEnd(rects: ReturnType<typeof corridorRect>[], d: DoorPlacement, length: number, pedestal: ReturnType<typeof corridorRect>[]) {
  const target = approachPoint(room, d, -length);
  let p = approachPoint(room, d, 1);
  for (let i = 0; i < 200; i++) p = moveInRegion(p.x, p.z, Math.sign(target.x - p.x) * 0.1, Math.sign(target.z - p.z) * 0.1, PLAYER_R, [roomBounds(room), ...rects], pedestal);
  return p;
}

describe("fond des couloirs", () => {
  it("sans endGap : comportement inchangé", () => {
    for (const w of WALLS) {
      const d = doors[w];
      const a = corridorRect(room, d, 6);
      expect(a).toEqual(corridorRect(room, d, 6, PLAYER_R, PLAYER_R));
      expect(endDistance(a, d, 6)).toBeCloseTo(PLAYER_R, 9);
    }
  });

  it("endGap : distance centre / fond exacte sur les trois murs", () => {
    for (const w of WALLS) expect(endDistance(corridorRect(room, doors[w], 6, PLAYER_R, END_VIEW_DIST), doors[w], 6)).toBeCloseTo(END_VIEW_DIST, 9);
  });

  it("cul-de-sac : marche forcée, le joueur s'arrête à END_VIEW_DIST", () => {
    for (const w of WALLS) {
      const d = doors[w];
      const p = walkToEnd([corridorRect(room, d, 6, PLAYER_R, END_VIEW_DIST)], d, 6, []);
      const dist = w === "front" ? p.z + room.d / 2 + 6 : w === "left" ? p.x + room.w / 2 + 6 : room.w / 2 + 6 - p.x;
      expect(dist).toBeGreaterThanOrEqual(END_VIEW_DIST - 1e-9);
      expect(dist).toBeLessThanOrEqual(END_VIEW_DIST + 0.1);
    }
  });

  it("END_VIEW_DIST tient le seuil d'agrandissement de la texture (≤ 4 à 720p)", () => {
    expect(720 / (2 * END_VIEW_DIST * Math.tan(fovForAspect(16 / 9) * Math.PI / 360) * 128)).toBeLessThanOrEqual(4);
  });

  it("alcôve : le cercle du joueur ne recouvre pas le piédestal", () => {
    const { size, offset } = ALCOVE_PEDESTAL, half = size / 2;
    for (const w of WALLS) {
      const d = doors[w];
      const c = approachPoint(room, d, -(3.2 - offset));
      const ped = { minX: c.x - half, maxX: c.x + half, minZ: c.z - half, maxZ: c.z + half };
      const p = walkToEnd([corridorRect(room, d, 3.2, PLAYER_R, ALCOVE_END_GAP)], d, 3.2, []);
      expect(circleHitsAabb(p.x, p.z, PLAYER_R, ped)).toBe(false);
      // Sans la marge, le cercle recouvre le piédestal : le test est bien discriminant.
      const r = corridorRect(room, d, 3.2, PLAYER_R, END_VIEW_DIST);
      const q = approachPoint(room, d, -(3.2 - END_VIEW_DIST));
      expect(r.minX <= q.x && q.x <= r.maxX && r.minZ <= q.z && q.z <= r.maxZ).toBe(true);
      expect(circleHitsAabb(q.x, q.z, PLAYER_R, ped)).toBe(true);
    }
  });

  it("alcôve : le seuil reste franchissable", () => {
    expect(3.2 - ALCOVE_END_GAP).toBeGreaterThan(CROSS_DEPTH);
  });

  it("cul-de-sac : largeur du rectangle = door.w - 2 * PLAYER_R", () => {
    const d = doors.front, r = corridorRect(room, d, 6, PLAYER_R, END_VIEW_DIST);
    expect(r.maxX - r.minX).toBeCloseTo(d.w - 2 * PLAYER_R, 9);
  });
});
