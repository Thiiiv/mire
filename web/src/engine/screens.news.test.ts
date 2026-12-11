import { beforeAll, beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { CHANGELOG, KIND_LABEL, SEEN_KEY, latestDate } from "../changelog";
import { Screens } from "./screens";

// L'écouteur keydown global de Screens n'est jamais retiré : un seul Screens pour tout le fichier.
let screens: Screens;
beforeAll(() => { screens = new Screens(document.body, [], "horror"); });
beforeEach(() => { localStorage.clear(); screens.show("menu"); screens.refreshNewsBadge(); });
afterEach(() => { vi.restoreAllMocks(); });

const btn = () => screens.menuEl.querySelector<HTMLButtonElement>(".news-btn")!;
const dot = () => btn().querySelector<HTMLElement>(".news-dot")!;
const closeBtn = () => screens.newsEl.querySelector<HTMLButtonElement>(".btn--primary")!;
const esc = () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));

describe("écran Nouveautés", () => {
  it("le point est visible quand aucune version n'a été vue", () => {
    expect(dot().hidden).toBe(false);
    expect(btn().textContent).toContain("(nouveau)");
  });

  it("le point est masqué quand la dernière version est déjà vue", () => {
    localStorage.setItem(SEEN_KEY, latestDate());
    screens.refreshNewsBadge();
    expect(dot().hidden).toBe(true);
  });

  it("ouvrir le panneau : visible, menu masqué, focus sur Retour, point masqué, clé écrite", () => {
    btn().click();
    expect(screens.newsEl.hidden).toBe(false);
    expect(screens.menuEl.hidden).toBe(true);
    expect(document.activeElement).toBe(closeBtn());
    expect(dot().hidden).toBe(true);
    expect(localStorage.getItem(SEEN_KEY)).toBe(latestDate());
  });

  it("Échap ferme le panneau et rend le focus au bouton Nouveautés", () => {
    btn().click();
    esc();
    expect(screens.newsEl.hidden).toBe(true);
    expect(screens.menuEl.hidden).toBe(false);
    expect(document.activeElement).toBe(btn());
  });

  it("Échap sans panneau ouvert ne change rien", () => {
    expect(() => esc()).not.toThrow();
    expect(screens.menuEl.hidden).toBe(false);
    expect(screens.newsEl.hidden).toBe(true);
  });

  it("Retour ferme le panneau", () => {
    btn().click();
    closeBtn().click();
    expect(screens.newsEl.hidden).toBe(true);
    expect(screens.menuEl.hidden).toBe(false);
  });

  it("le panneau liste toutes les versions et toutes les étiquettes", () => {
    const total = CHANGELOG.reduce((n, r) => n + r.changes.length, 0);
    expect(screens.newsEl.querySelectorAll("li.news__change")).toHaveLength(total);
    for (const t of screens.newsEl.querySelectorAll<HTMLElement>(".news__tag")) {
      expect(t.textContent).toBe(KIND_LABEL[t.dataset.kind as "major" | "minor"]);
    }
    expect([...screens.newsEl.querySelectorAll("time")].map(t => t.getAttribute("datetime"))).toEqual(CHANGELOG.map(r => r.date));
    expect(screens.newsEl.querySelector("h3 time")!.getAttribute("datetime")).toBe(latestDate());
  });

  it("accessibilité", () => {
    expect(screens.newsEl.getAttribute("aria-labelledby")).toBe("news-title");
    expect(screens.newsEl.querySelector("#news-title")!.textContent).toBe("Nouveautés");
    const list = screens.newsEl.querySelector(".news__list")!;
    expect(list.getAttribute("role")).toBe("region");
    expect(list.getAttribute("aria-label")).toBeTruthy();
    expect(list.getAttribute("tabindex")).toBe("0");
  });

  it("stockage indisponible : ouvrir le panneau ne lève pas", () => {
    const boom = () => { throw new DOMException("x", "SecurityError"); };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(boom);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(boom);
    expect(() => { screens.refreshNewsBadge(); btn().click(); }).not.toThrow();
    expect(screens.newsEl.hidden).toBe(false);
    expect(dot().hidden).toBe(false);
  });

  it("valeur stockée corrompue : le point reste visible", () => {
    localStorage.setItem(SEEN_KEY, "n'importe quoi");
    screens.refreshNewsBadge();
    expect(dot().hidden).toBe(false);
  });

  it("une capture par entrée avec `shot` : relative, avec alt, paresseuse, dimensions déclarées", () => {
    const expected = CHANGELOG.flatMap(r => r.changes).filter(c => c.shot).map(c => c.shot!);
    const imgs = [...screens.newsEl.querySelectorAll<HTMLImageElement>("img.news__shot")];
    expect(imgs.map(i => i.getAttribute("src"))).toEqual(expected.map(x => `news/${x.src}`));
    for (const [k, img] of imgs.entries()) {
      expect(img.alt).toBe(expected[k]!.alt);
      expect(img.getAttribute("loading")).toBe("lazy");
      expect(img.getAttribute("decoding")).toBe("async");
      expect([img.getAttribute("width"), img.getAttribute("height")]).toEqual(["800", "450"]);
    }
  });
});
