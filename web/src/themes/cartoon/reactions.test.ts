import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Kit } from "./kit";
import { createReactions } from "./reactions";

function make(low = false, reduced = false) {
  const parent = new THREE.Group(), camera = new THREE.PerspectiveCamera(), kit = new Kit();
  const r = createReactions({ parent, camera, kit, low, reduced: () => reduced });
  return { parent, r, kit };
}

describe("createReactions", () => {
  it("bonne réponse : 40 / 72 confettis (high), 24 / 40 (low) aux séries 1 et 5", () => {
    for (const [low, s1, s5] of [[false, 40, 72], [true, 24, 40]] as const) {
      const { r } = make(low);
      r.onAnswer(true, 1); expect(r.debug().confetti).toBe(s1);
      r.onAnswer(true, 5); expect(r.debug().confetti).toBe(s5);
    }
  });
  it("mauvaise réponse : boing, aucun confetti", () => {
    const { r } = make(); r.onAnswer(false, 0);
    expect(r.debug()).toEqual({ confetti: 0, boing: true });
  });
  it("reduced() vrai : aucune réaction", () => {
    const { r } = make(false, true); r.onAnswer(true, 5); r.onAnswer(false, 0);
    expect(r.debug()).toEqual({ confetti: 0, boing: false });
  });
  it("update(3) après une bonne réponse : confetti revient à 0", () => {
    const { r } = make(); r.onAnswer(true, 3); r.update(3);
    expect(r.debug().confetti).toBe(0);
  });
  it("dispose : enfants du parent restaurés, second dispose sans erreur", () => {
    const { parent, r } = make();
    expect(parent.children.length).toBe(2);
    r.dispose(); expect(parent.children.length).toBe(0);
    expect(() => r.dispose()).not.toThrow();
  });
});
