import { describe, expect, it } from "vitest";
import { capChoices, MAX_CHOICES } from "@mire/shared";

const mk = (n: number, good: number[]) => Array.from({ length: n }, (_, i) => ({ id: i, ok: good.includes(i) }));
const ok = (c: { ok: boolean }) => c.ok;
const fixed = (v: number) => () => v;

describe("capChoices", () => {
  it("ramène 6 choix à 4", () => {
    expect(capChoices(mk(6, [1]), ok)).toHaveLength(MAX_CHOICES);
  });
  it("conserve toutes les bonnes réponses, même avec 4 bonnes sur 6", () => {
    const r = capChoices(mk(6, [0, 2, 3, 5]), ok, fixed(0))!;
    expect(r.map(c => c.id)).toEqual([0, 2, 3, 5]);
    expect(capChoices(mk(8, [4, 7]), ok, Math.random)!.filter(ok)).toHaveLength(2);
  });
  it("écarte une question à 5 bonnes réponses", () => {
    expect(capChoices(mk(6, [0, 1, 2, 3, 4]), ok)).toBeNull();
  });
  it("laisse intacte une question à 3 ou 4 choix", () => {
    const three = mk(3, [0]), four = mk(4, [0, 1]);
    expect(capChoices(three, ok)).toBe(three);
    expect(capChoices(four, ok)).toBe(four);
  });
  it("est déterministe pour une source aléatoire fixée et garde l'ordre d'origine", () => {
    const src = mk(6, [2]);
    const a = capChoices(src, ok, fixed(0))!, b = capChoices(src, ok, fixed(0))!;
    expect(a).toEqual(b);
    expect(a.map(c => c.id)).toEqual([...a.map(c => c.id)].sort((x, y) => x - y));
    expect(capChoices(src, ok, fixed(0.99))!.map(c => c.id)).not.toEqual(a.map(c => c.id));
  });
});
