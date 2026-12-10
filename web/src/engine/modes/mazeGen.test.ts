import { describe, expect, it } from "vitest";
import { moveInRegion } from "../collision";
import { panelSize, PANEL_WIDTH } from "../layout";
import {
  approachPoint, BACK_ZONE, corridorOf, corridorRect, DOOR_H, doorContact, doorCrossing, EDGE, generateRoom, mulberry32, NEXT_LABEL, PLAYER_R,
  roomBounds, roomSeed, SLOT, wallOpenings, wallRects, type DoorPlacement, type RoomLayout, type WallId,
} from "./mazeGen";

const SETS: Record<string, number[]> = {
  "2 courts": [5, 12],
  "3": [5, 12, 20],
  "4 moyens": [30, 40, 50, 59],
  "5 courts": [5, 6, 7, 8, 9],
  "5 dont 120 caractères": [10, 62, 119, 120, 121],
  "5 longs de 120": [120, 120, 120, 120, 120],
  "6": [70, 80, 90, 100, 110, 119],
  "8 longs": Array(8).fill(300),
};
const SEEDS = Array.from({ length: 60 }, (_, i) => i * 7919 + 13);

/** Intervalle occupé sur un mur par le panneau (le plus large que la porte) : [u - PANEL_WIDTH/2, u + PANEL_WIDTH/2]. */
function span(d: DoorPlacement): [number, number] { return [d.u - Math.max(d.panel.w, d.w) / 2, d.u + Math.max(d.panel.w, d.w) / 2]; }

/** Segment du panneau dans le plan (x, z) de la salle. */
function planSegment(d: DoorPlacement): [number, number, number, number] {
  const [a, b] = span(d);
  const pt = (u: number): [number, number] => d.wall === "front" ? [u, d.z] : d.wall === "left" ? [d.x, -u] : [d.x, u];
  const [x1, z1] = pt(a), [x2, z2] = pt(b);
  return [x1, z1, x2, z2];
}
function segDist(s: number[], t: number[]): number {
  const pd = (px: number, pz: number, ax: number, az: number, bx: number, bz: number) => {
    const vx = bx - ax, vz = bz - az, l2 = vx * vx + vz * vz || 1;
    const k = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / l2));
    return Math.hypot(px - (ax + k * vx), pz - (az + k * vz));
  };
  return Math.min(pd(s[0]!, s[1]!, t[0]!, t[1]!, t[2]!, t[3]!), pd(s[2]!, s[3]!, t[0]!, t[1]!, t[2]!, t[3]!), pd(t[0]!, t[1]!, s[0]!, s[1]!, s[2]!, s[3]!), pd(t[2]!, t[3]!, s[0]!, s[1]!, s[2]!, s[3]!));
}

/** BFS sur une grille de 0,25 : le centre du joueur peut-il aller du point d'apparition à (tx, tz) ? */
function reachable(room: RoomLayout, tx: number, tz: number): boolean {
  const step = 0.25, b = roomBounds(room);
  const nx = Math.floor((b.maxX - b.minX) / step) + 1, nz = Math.floor((b.maxZ - b.minZ) / step) + 1;
  const ok = (i: number, j: number) => i >= 0 && j >= 0 && i < nx && j < nz;
  const cell = (x: number, z: number): [number, number] => [Math.round((x - b.minX) / step), Math.round((z - b.minZ) / step)];
  const [si, sj] = cell(room.spawn.x, room.spawn.z), [ti, tj] = cell(tx, tz);
  const seen = new Set<number>([si * nz + sj]);
  const queue: Array<[number, number]> = [[si, sj]];
  while (queue.length) {
    const [i, j] = queue.pop()!;
    if (i === ti && j === tj) return true;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const a = i + di, c = j + dj, key = a * nz + c;
      if (ok(a, c) && !seen.has(key)) { seen.add(key); queue.push([a, c]); }
    }
  }
  return false;
}

describe("mulberry32 / roomSeed", () => {
  it("est reproductible et dans [0,1[", () => {
    const a = mulberry32(42), b = mulberry32(42);
    for (let i = 0; i < 50; i++) { const v = a(); expect(v).toBe(b()); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }
  });
  it("roomSeed diffère d'une question à l'autre", () => {
    expect(new Set([0, 1, 2, 3, 4].map(i => roomSeed(123, i))).size).toBe(5);
  });
});

describe("generateRoom", () => {
  it("est déterministe (même graine, mêmes textes)", () => {
    expect(generateRoom(99, SETS["5 courts"]!, true)).toEqual(generateRoom(99, SETS["5 courts"]!, true));
  });

  for (const [name, chars] of Object.entries(SETS)) {
    for (const multi of [false, true]) {
      it(`${name} (${multi ? "multi" : "simple"}) : portes disjointes, panneaux lisibles, salle accessible`, () => {
        for (const seed of SEEDS) {
          const room = generateRoom(seed, chars, multi);
          expect(room.doors).toHaveLength(chars.length + (multi ? 1 : 0));
          expect(room.w).toBeGreaterThanOrEqual(14);
          expect(room.d).toBeGreaterThanOrEqual(14);

          room.doors.forEach((d, i) => {
            expect(d.index).toBe(i);
            expect(d.kind).toBe(i < chars.length ? "answer" : "next");
            // Panneau lisible : mêmes dimensions que l'arène (>= 22 px de police sur 1024 px), sous le plafond, au-dessus de la porte.
            expect(d.panel).toEqual(panelSize(i < chars.length ? chars[i]! : NEXT_LABEL.length));
            expect(d.panel.w).toBe(PANEL_WIDTH);
            expect(d.panelY - d.panel.h / 2).toBeGreaterThanOrEqual(DOOR_H);
            expect(d.panelY + d.panel.h / 2).toBeLessThanOrEqual(room.h);
          });

          // Jamais superposées : sur un même mur, créneaux disjoints ; sur deux murs, panneaux éloignés d'au moins EDGE.
          for (const wall of ["front", "left", "right"] as WallId[]) {
            const ds = room.doors.filter(d => d.wall === wall).sort((a, b) => a.u - b.u);
            const len = wall === "front" ? room.w : room.d;
            for (let i = 0; i < ds.length; i++) {
              const [a, b] = span(ds[i]!);
              const lo = wall === "left" ? -(room.d / 2 - BACK_ZONE) : wall === "front" ? -room.w / 2 : -room.d / 2;
              const hi = wall === "left" ? room.d / 2 : wall === "front" ? room.w / 2 : room.d / 2 - BACK_ZONE;
              expect(a).toBeGreaterThanOrEqual(lo + EDGE - 1e-9);
              expect(b).toBeLessThanOrEqual(hi - EDGE + 1e-9);
              expect(Math.abs(ds[i]!.u)).toBeLessThan(len / 2);
              if (i) expect(a).toBeGreaterThanOrEqual(span(ds[i - 1]!)[1] + 0.8 - 1e-9);
            }
          }
          for (const p of room.doors) for (const q of room.doors) {
            if (p.index < q.index && p.wall !== q.wall) expect(segDist(planSegment(p), planSegment(q))).toBeGreaterThanOrEqual(EDGE - 1e-9);
          }

          // Accessibilité : le joueur atteint le seuil de chaque porte (contre le mur), le pupitre ne bloque rien.
          expect(room.spawn.z).toBeLessThanOrEqual(room.d / 2 - PLAYER_R);
          if (multi) expect(room.doors[chars.length]!.wall).toBe("front"); // « Prochaine question » toujours en face
          for (const d of room.doors) {
            const p = approachPoint(room, d, PLAYER_R);
            expect(reachable(room, p.x, p.z), `porte ${d.letter} seed ${seed}`).toBe(true);
            expect(doorContact(room, p.x, p.z)?.index).toBe(d.index);
          }
          // Au point d'apparition, aucune porte n'est touchée.
          expect(doorContact(room, room.spawn.x, room.spawn.z)).toBeNull();
        }
      });
    }
  }

  it("varie d'une graine à l'autre : dimensions, murs utilisés, positions", () => {
    const rooms = SEEDS.map(s => generateRoom(s, SETS["5 courts"]!, false));
    expect(new Set(rooms.map(r => `${r.w}x${r.d}`)).size).toBeGreaterThan(8);
    expect(new Set(rooms.map(r => r.doors.map(d => d.wall).join())).size).toBeGreaterThan(3);
    expect(new Set(rooms.map(r => r.doors[0]!.u.toFixed(2))).size).toBeGreaterThan(20);
    // Dès 3 choix : plusieurs murs (au moins une porte latérale).
    for (const r of SEEDS.map(s => generateRoom(s, SETS["3"]!, false))) expect(new Set(r.doors.map(d => d.wall)).size).toBeGreaterThanOrEqual(2);
  });

  it("A, B, C… dans l'ordre de lecture horaire (gauche, avant, droite)", () => {
    for (const s of SEEDS) {
      const r = generateRoom(s, SETS["6"]!, false);
      expect(r.doors.map(d => d.letter).join("")).toBe("ABCDEF");
      const order = r.doors.map(d => ({ left: 0, front: 1, right: 2 })[d.wall]);
      expect(order).toEqual([...order].sort((a, b) => a - b));
    }
  });

  it("avec la porte Prochaine question, les réponses gardent l'ordre de lecture", () => {
    for (const s of SEEDS) {
      const r = generateRoom(s, SETS["5 courts"]!, true);
      expect(r.doors.slice(0, 5).map(d => d.letter).join("")).toBe("ABCDE");
      expect(r.doors[5]!.letter).toBe(">");
      const reading = [...r.doors].sort((a, b) => ({ left: 0, front: 1, right: 2 })[a.wall] - ({ left: 0, front: 1, right: 2 })[b.wall] || a.u - b.u).filter(d => d.kind === "answer");
      expect(reading.map(d => d.index)).toEqual([0, 1, 2, 3, 4]);
    }
  });

  it("un seul choix ou aucun ne plante pas", () => {
    expect(generateRoom(1, [10], false).doors).toHaveLength(1);
    expect(generateRoom(1, [], false).doors).toHaveLength(0);
  });

  it("créneau minimal : SLOT = panneau + jeu", () => { expect(SLOT).toBeGreaterThan(PANEL_WIDTH); });
});

describe("wallRects", () => {
  it("couvre le mur moins les ouvertures, sans recouvrement", () => {
    for (const seed of SEEDS.slice(0, 20)) {
      const room = generateRoom(seed, SETS["5 courts"]!, false);
      for (const wall of ["front", "left", "right"] as WallId[]) {
        const { length, openings } = wallOpenings(room, wall);
        const rects = wallRects(length, room.h, DOOR_H, openings);
        const area = rects.reduce((s, r) => s + (r.u1 - r.u0) * (r.v1 - r.v0), 0);
        expect(area).toBeCloseTo(length * room.h - openings.reduce((s, o) => s + o.w * DOOR_H, 0), 6);
        for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i]!, b = rects[j]!;
          const ov = Math.min(a.u1, b.u1) - Math.max(a.u0, b.u0) > 1e-9 && Math.min(a.v1, b.v1) - Math.max(a.v0, b.v0) > 1e-9;
          expect(ov).toBe(false);
        }
        for (const o of openings) for (const r of rects) {
          const inside = Math.min(r.u1, o.c + o.w / 2) - Math.max(r.u0, o.c - o.w / 2) > 1e-9 && r.v0 < DOOR_H - 1e-9;
          expect(inside).toBe(false);
        }
      }
    }
  });
});

describe("seuils et couloirs", () => {
  const room = generateRoom(7, SETS["5 courts"]!, true);
  it("franchir = être dans l'encadrement au-delà du plan du mur ; le couloir contient alors le joueur", () => {
    for (const d of room.doors) {
      const inside = approachPoint(room, d, 1.0);
      const beyond = approachPoint(room, d, -1.0);
      expect(doorCrossing(room, d, inside.x, inside.z)).toBe(false);
      expect(doorCrossing(room, d, beyond.x, beyond.z)).toBe(true);
      expect(corridorOf(room, beyond.x, beyond.z)?.index).toBe(d.index);
      expect(corridorOf(room, inside.x, inside.z)).toBeNull();
    }
  });
  it("la zone marchable du couloir est continue avec celle de la salle (aucun point de blocage au seuil)", () => {
    for (const d of room.doors) {
      const rects = [roomBounds(room), corridorRect(room, d, 5)];
      let p = approachPoint(room, d, 2);
      const target = approachPoint(room, d, -4);
      const stepX = Math.sign(target.x - p.x) * 0.1, stepZ = Math.sign(target.z - p.z) * 0.1;
      for (let i = 0; i < 80; i++) p = moveInRegion(p.x, p.z, Math.abs(target.x - p.x) > 0.05 ? stepX : 0, Math.abs(target.z - p.z) > 0.05 ? stepZ : 0, PLAYER_R, rects, []);
      expect(Math.hypot(p.x - target.x, p.z - target.z)).toBeLessThan(0.3);
    }
  });
  it("une porte fermée est solide : sans couloir ouvert, impossible de passer le mur", () => {
    const d = room.doors[0]!;
    let p = approachPoint(room, d, 1.0);
    const out = approachPoint(room, d, -1);
    for (let i = 0; i < 40; i++) p = moveInRegion(p.x, p.z, Math.sign(out.x - p.x) * 0.1, Math.sign(out.z - p.z) * 0.1, PLAYER_R, [roomBounds(room)], []);
    expect(doorCrossing(room, d, p.x, p.z)).toBe(false);
  });
  it("à l'apparition, aucun contact avec une porte", () => {
    expect(doorContact(room, room.spawn.x, room.spawn.z)).toBeNull();
  });
});
