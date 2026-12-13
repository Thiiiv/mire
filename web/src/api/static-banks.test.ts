import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import staticBanks from "./static-banks.json";

const ROOT = resolve(import.meta.dirname, "../../..");
const BANKS_DIR = resolve(ROOT, "banks");

function loadFileBanks() {
  return readdirSync(BANKS_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(resolve(BANKS_DIR, f), "utf8")));
}

describe("static-banks.json", () => {
  it("static-banks.json reprend banks/*.json à l'identique", () => {
    const fileBanks = loadFileBanks();
    const bySlug = new Map(staticBanks.map((b) => [b.slug, b]));
    for (const bank of fileBanks) {
      expect(bySlug.get(bank.slug)).toEqual(bank);
    }
  });

  it("chaque question SI porte un niveau connu", () => {
    const fileBanks = loadFileBanks();
    for (const bank of fileBanks) {
      for (const q of bank.questions) {
        expect(["essentiel", "approfondi"]).toContain(q.level);
      }
    }
  });
});
