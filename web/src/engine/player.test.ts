import { describe, expect, it } from "vitest";
import { Player, stepsCrossed } from "./player";

const walk = { forward: 1, strafe: 0, sprint: false, jump: false };
const idle = { forward: 0, strafe: 0, sprint: false, jump: false };

describe("pas du joueur", () => {
  it("stepsCrossed : un pas par demi-période, jamais en arrière", () => {
    expect(stepsCrossed(0, 3)).toBe(0);
    expect(stepsCrossed(3, 3.2)).toBe(1);
    expect(stepsCrossed(0, 7)).toBe(2);
    expect(stepsCrossed(6.2, 6.2)).toBe(0);
    expect(stepsCrossed(5, 4)).toBe(0);
  });
  it("takeSteps : au moins 2 pas en 1 s de marche, puis 0 ; immobile = 0", () => {
    const p = new Player();
    for (let i = 0; i < 60; i++) p.update(1 / 60, idle, true);
    expect(p.takeSteps()).toBe(0);
    for (let i = 0; i < 60; i++) p.update(1 / 60, walk, true);
    expect(p.takeSteps()).toBeGreaterThanOrEqual(2);
    expect(p.takeSteps()).toBe(0);
  });
  it("takeSteps : aucun pas compté une fois la vitesse sous 1,5 m/s à l'arrêt", () => {
    const p = new Player();
    for (let i = 0; i < 60; i++) p.update(1 / 60, walk, true);
    p.takeSteps();
    for (let i = 0; i < 12; i++) p.update(1 / 60, idle, true); // la vitesse décroît sous le seuil
    p.takeSteps();
    for (let i = 0; i < 120; i++) p.update(1 / 60, idle, true);
    expect(p.takeSteps()).toBe(0);
  });
});
