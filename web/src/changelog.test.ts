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
    expect(latestDate()).toBe("2026-12-11");
    expect(CHANGELOG[1]!.date).toBe("2026-12-10");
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
