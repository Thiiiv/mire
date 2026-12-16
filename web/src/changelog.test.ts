import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CHANGELOG, SEEN_KEY, formatDate, hasUnseen, latestDate, markSeen, parseSeen, readSeen } from "./changelog";

afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

const throwing = () => { throw new DOMException("x", "SecurityError"); };

describe("contenu du changelog", () => {
  it("chaque version a la forme attendue", () => {
    for (const r of CHANGELOG) {
      expect(parseSeen(r.date)).toBe(r.date);
      expect(r.title.trim()).not.toBe("");
      expect(r.changes.length).toBeGreaterThanOrEqual(1);
      for (const c of r.changes) {
        expect(["major", "minor"]).toContain(c.kind);
        expect(c.text.trim()).not.toBe("");
        expect(c.text).not.toMatch(/\n/);
      }
    }
  });

  it("les dates sont uniques et strictement décroissantes", () => {
    for (let i = 1; i < CHANGELOG.length; i++) expect(CHANGELOG[i - 1]!.date > CHANGELOG[i]!.date).toBe(true);
    expect(new Set(CHANGELOG.map(r => r.date)).size).toBe(CHANGELOG.length);
  });

  it("chaque version contient au moins un changement Majeur, et les étiquettes sont par changement", () => {
    for (const r of CHANGELOG) expect(r.changes.some(c => c.kind === "major")).toBe(true);
    const kinds = CHANGELOG.find(r => r.date === "2026-12-10")!.changes.map(c => c.kind);
    expect(kinds).toContain("major");
    expect(kinds).toContain("minor");
  });

  it("aucune date dans le futur", () => {
    const demain = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10); // tolérance d'un jour (fuseaux)
    expect(latestDate() <= demain).toBe(true);
  });

  it("aucun nom interdit dans le contenu", () => {
    expect(JSON.stringify(CHANGELOG)).not.toMatch(new RegExp("ce" + "si|cc" + "tl", "i"));
  });

  it("latestDate est la première entrée, l'ordre est décroissant", () => {
    expect(latestDate()).toBe("2026-12-16");
    expect(CHANGELOG.map(r => r.date)).toEqual(["2026-12-16", "2026-12-13", "2026-12-12", "2026-12-11", "2026-12-10"]);
  });
});

describe("captures des notes de version", () => {
  const dir = join(process.cwd(), "public/news"); // vitest tourne dans web/ ; import.meta.url n'est pas un fichier sous jsdom
  const at = (f: string) => join(dir, f);
  const shots = CHANGELOG.flatMap(r => r.changes.flatMap(c => (c.shot ? [c.shot] : [])));

  it("chaque capture a un alt, un chemin sûr en .webp, un fichier 800×450 de 60 Ko au plus", () => {
    expect(shots.length).toBeGreaterThanOrEqual(1);
    for (const { src, alt } of shots) {
      expect(alt.trim()).not.toBe("");
      expect(src).toMatch(/^[\w-]+\.webp$/); // pas de « .. », pas de « / » initial ni de sous-dossier
      const f = at(src);
      expect(existsSync(f), src).toBe(true);
      expect(statSync(f).size, src).toBeLessThanOrEqual(60_000);
      const b = readFileSync(f);
      expect(b.toString("latin1", 8, 12)).toBe("WEBP");
      expect(b.toString("latin1", 12, 16)).toBe("VP8 "); // WebP avec perte : largeur et hauteur à l'octet 26
      expect([b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff], src).toEqual([800, 450]);
    }
  });

  it("le dossier pèse 400 Ko au plus et ne contient que des captures utilisées", () => {
    const files = readdirSync(dir);
    expect(files.reduce((n, f) => n + statSync(at(f)).size, 0)).toBeLessThanOrEqual(400_000);
    expect(files.sort()).toEqual([...new Set(shots.map(x => x.src))].sort());
  });
});

describe("version vue", () => {
  it("hasUnseen", () => {
    expect(hasUnseen(null)).toBe(true);
    expect(hasUnseen(latestDate())).toBe(false);
    expect(hasUnseen("2026-12-10")).toBe(true);
    expect(hasUnseen("2099-01-01")).toBe(false);
  });

  it("parseSeen rejette les valeurs corrompues sans lever", () => {
    for (const x of ["", "abc", "{", "42", "2026-13-45", "2026-02-30", "2026-12-10T00:00"]) {
      expect(() => parseSeen(x)).not.toThrow();
      expect(parseSeen(x)).toBeNull();
    }
    expect(parseSeen("2026-12-10")).toBe("2026-12-10");
    expect(hasUnseen(parseSeen("zzz"))).toBe(true);
  });

  it("markSeen puis readSeen : aller-retour", () => {
    markSeen();
    expect(localStorage.getItem(SEEN_KEY)).toBe(latestDate());
    expect(readSeen()).toBe(latestDate());
  });

  it("readSeen : valeur corrompue en stockage", () => {
    localStorage.setItem(SEEN_KEY, "{pas une date");
    expect(readSeen()).toBeNull();
  });

  it("stockage indisponible : getItem lève", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(throwing);
    expect(readSeen()).toBeNull();
    expect(hasUnseen(readSeen())).toBe(true);
  });

  it("stockage indisponible : setItem lève", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(throwing);
    expect(() => markSeen()).not.toThrow();
  });

  it("accès à window.localStorage qui lève", () => {
    const orig = Object.getOwnPropertyDescriptor(window, "localStorage")!;
    Object.defineProperty(window, "localStorage", { configurable: true, get: throwing });
    try {
      expect(readSeen()).toBeNull();
      expect(() => markSeen()).not.toThrow();
    } finally { Object.defineProperty(window, "localStorage", orig); }
  });
});

describe("formatDate", () => {
  it("date longue française", () => {
    expect(formatDate("2026-12-10")).toMatch(/10.*décembre.*2026/);
  });
});
