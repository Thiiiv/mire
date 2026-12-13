import { describe, expect, it } from "vitest";
import type { ImportBank } from "@mire/shared";
import { createStaticClient } from "./static";

const BANKS: ImportBank[] = [
  {
    slug: "si",
    name: "SI",
    questions: [
      { topic: "Réseau", type: "single", level: "essentiel", text: "Port HTTPS ?", choices: [{ label: "443", correct: true }, { label: "22", correct: false }] },
      { topic: "Réseau", type: "single", level: "approfondi", text: "Calcul broadcast ?", choices: [{ label: "10.0.0.255", correct: true }, { label: "10.0.0.0", correct: false }] },
      { topic: "Système", type: "single", text: "Sans niveau ?", choices: [{ label: "oui", correct: true }, { label: "non", correct: false }] },
      {
        topic: "Système",
        type: "multi",
        level: "essentiel",
        text: "Cinq bonnes réponses ?",
        choices: [
          { label: "a", correct: true },
          { label: "b", correct: true },
          { label: "c", correct: true },
          { label: "d", correct: true },
          { label: "e", correct: true },
          { label: "f", correct: false },
        ],
      },
    ],
  },
];

describe("client statique (niveau)", () => {
  it("filtre level=essentiel", async () => {
    const c = createStaticClient(async () => BANKS);
    const qs = await c.getQuestions("si", { limit: 10, level: "essentiel" });
    expect(qs.some(q => q.text === "Calcul broadcast ?")).toBe(false);
    expect(qs.some(q => q.text === "Port HTTPS ?")).toBe(true);
  });

  it("sans level : tout le pool", async () => {
    const c = createStaticClient(async () => BANKS);
    const qs = await c.getQuestions("si", { limit: 10 });
    expect(qs.some(q => q.text === "Calcul broadcast ?")).toBe(true);
  });

  it("question sans level comptée essentielle", async () => {
    const c = createStaticClient(async () => BANKS);
    const qs = await c.getQuestions("si", { topic: "Système", limit: 10, level: "essentiel" });
    expect(qs.map(q => q.text)).toEqual(["Sans niveau ?"]);
  });

  it("essential par sujet dans getBanks", async () => {
    const c = createStaticClient(async () => BANKS);
    const [b] = await c.getBanks();
    expect(b!.topics).toEqual([
      { name: "Réseau", count: 2, essential: 1 },
      { name: "Système", count: 2, essential: 2 },
    ]);
  });

  it("une question à 5 bonnes réponses reste écartée en mode essentiel", async () => {
    const c = createStaticClient(async () => BANKS);
    const qs = await c.getQuestions("si", { topic: "Système", limit: 10, level: "essentiel" });
    expect(qs.some(q => q.text === "Cinq bonnes réponses ?")).toBe(false);
  });
});
