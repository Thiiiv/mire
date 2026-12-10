import { describe, expect, it } from "vitest";
import { baseGain, walkGain } from "../scoring";
import { createWalk, enterDoor, multiHint, restingDoorState, sameSet } from "./mazeLogic";

const T = (...v: number[]) => new Set(v);

describe("question à choix unique", () => {
  it("bonne porte du premier coup : résolue, aucun cul-de-sac", () => {
    const s = createWalk("single", 4);
    expect(enterDoor(s, 2, T(2))).toEqual({ kind: "solved", exit: 2 });
    expect(s.deadEnds).toBe(0);
    expect(s.solved).toBe(true);
  });

  it("mauvaise porte : cul-de-sac, porte bloquée ; puis la bonne", () => {
    const s = createWalk("single", 4);
    expect(enterDoor(s, 0, T(3))).toEqual({ kind: "dead-end", reason: "wrong-door", index: 0 });
    expect(s.deadEnds).toBe(1);
    expect(restingDoorState(s, 0)).toBe("dim");
    expect(enterDoor(s, 0, T(3))).toEqual({ kind: "ignored" }); // pas de double comptage de vie
    expect(s.deadEnds).toBe(1);
    expect(enterDoor(s, 3, T(3))).toEqual({ kind: "solved", exit: 3 });
  });

  it("tous les culs-de-sac possibles : n-1 portes fausses, la bonne reste franchissable", () => {
    const s = createWalk("single", 5);
    for (const i of [0, 1, 2, 4]) expect(enterDoor(s, i, T(3)).kind).toBe("dead-end");
    expect(s.deadEnds).toBe(4);
    expect(s.blocked.has(3)).toBe(false); // il reste toujours la bonne
    expect(enterDoor(s, 3, T(3)).kind).toBe("solved");
  });

  it("ignore la porte « Prochaine question » et les indices invalides", () => {
    const s = createWalk("single", 3);
    expect(enterDoor(s, 3, T(0)).kind).toBe("ignored");
    expect(enterDoor(s, -1, T(0)).kind).toBe("ignored");
    expect(enterDoor(s, 1.5, T(0)).kind).toBe("ignored");
  });

  it("une fois résolue, plus rien ne bouge", () => {
    const s = createWalk("single", 3);
    enterDoor(s, 0, T(0));
    expect(enterDoor(s, 1, T(0)).kind).toBe("ignored");
    expect(s.deadEnds).toBe(0);
  });
});

describe("question à choix multiples", () => {
  const truth = T(0, 2, 3);

  it("franchir une porte la retient, de nouveau la décoche", () => {
    const s = createWalk("multi", 5);
    expect(enterDoor(s, 1, truth)).toEqual({ kind: "toggled", index: 1, selected: true });
    expect(restingDoorState(s, 1)).toBe("selected");
    expect(enterDoor(s, 1, truth)).toEqual({ kind: "toggled", index: 1, selected: false });
    expect(restingDoorState(s, 1)).toBe("closed");
    expect(s.deadEnds).toBe(0); // retenir une mauvaise réponse ne coûte rien : seule la validation est jugée
  });

  it("0 sélection : valider = cul-de-sac", () => {
    const s = createWalk("multi", 5);
    expect(enterDoor(s, 5, truth)).toEqual({ kind: "dead-end", reason: "bad-selection", index: 5 });
    expect(s.deadEnds).toBe(1);
    expect(s.solved).toBe(false);
  });

  it("sélection partielle : cul-de-sac, la sélection reste en place", () => {
    const s = createWalk("multi", 5);
    enterDoor(s, 0, truth); enterDoor(s, 2, truth);
    expect(enterDoor(s, 5, truth).kind).toBe("dead-end");
    expect([...s.selected].sort()).toEqual([0, 2]);
    expect(restingDoorState(s, 0)).toBe("selected");
  });

  it("surplus : une réponse en trop = cul-de-sac", () => {
    const s = createWalk("multi", 5);
    for (const i of [0, 2, 3, 4]) enterDoor(s, i, truth);
    expect(enterDoor(s, 5, truth)).toEqual({ kind: "dead-end", reason: "bad-selection", index: 5 });
  });

  it("décocher le surplus puis valider : sélection exacte, la sortie est la porte Prochaine question", () => {
    const s = createWalk("multi", 5);
    for (const i of [0, 2, 3, 4]) enterDoor(s, i, truth);
    expect(enterDoor(s, 5, truth).kind).toBe("dead-end");
    expect(enterDoor(s, 4, truth)).toEqual({ kind: "toggled", index: 4, selected: false });
    expect(enterDoor(s, 5, truth)).toEqual({ kind: "solved", exit: 5 });
    expect(s.deadEnds).toBe(1); // le premier essai raté compte (score réduit)
  });

  it("sélection exacte du premier coup", () => {
    const s = createWalk("multi", 5);
    for (const i of [3, 0, 2]) enterDoor(s, i, truth);
    expect(enterDoor(s, 5, truth)).toEqual({ kind: "solved", exit: 5 });
    expect(s.deadEnds).toBe(0);
  });

  it("plusieurs validations ratées jusqu'au game over (vies = culs-de-sac)", () => {
    const s = createWalk("multi", 5);
    let lives = 3;
    enterDoor(s, 1, truth);
    let steps = 0;
    while (lives > 0) {
      const v = enterDoor(s, 5, truth);
      expect(v.kind).toBe("dead-end");
      lives--; steps++;
    }
    expect(steps).toBe(3);
    expect(s.deadEnds).toBe(3);
    expect(s.solved).toBe(false);
    expect([...s.selected]).toEqual([1]); // la sélection n'a jamais été effacée
  });

  it("ignore les indices au-delà de la porte Prochaine question", () => {
    expect(enterDoor(createWalk("multi", 3), 4, T(0)).kind).toBe("ignored");
  });
});

describe("outils", () => {
  it("sameSet", () => {
    expect(sameSet(T(1, 2), T(2, 1))).toBe(true);
    expect(sameSet(T(1), T(1, 2))).toBe(false);
  });
  it("consigne : annonce le nombre attendu sans jamais dire lesquelles", () => {
    expect(multiHint(3, 1)).toBe("Choisis 3 réponses (1 retenue), puis franchis « Prochaine question ».");
    expect(multiHint(1, 0)).toContain("Choisis 1 réponse (0 retenue)");
    expect(multiHint(null, 0)).toContain("Plusieurs bonnes réponses");
  });
  it("score : réduit à chaque cul-de-sac (plancher 25 %), série comme avant", () => {
    expect(baseGain(1)).toBe(100);
    expect(baseGain(3)).toBe(150);
    expect(baseGain(20)).toBe(225);
    expect(walkGain(1, 0)).toBe(100);
    expect(walkGain(1, 1)).toBe(50);
    expect(walkGain(1, 2)).toBe(25);
    expect(walkGain(1, 9)).toBe(25);
  });
});
