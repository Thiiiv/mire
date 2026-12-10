import { describe, expect, it } from "vitest";
import { fitText, wrapLines } from "./fitText";

/** Faux contexte 2D : largeur = nb de caractères × 0,55 × taille de police (assez proche d'une police sans-serif). */
function fakeCtx(): CanvasRenderingContext2D {
  const g = {
    font: "400 20px sans-serif",
    measureText(t: string) {
      const px = Number(/(\d+(?:\.\d+)?)px/.exec(this.font)?.[1] ?? 20);
      return { width: [...t].length * px * 0.55 };
    },
  };
  return g as unknown as CanvasRenderingContext2D;
}

const OPTS = { maxW: 800, maxH: 400, fontFamily: "sans-serif", minPx: 22, maxPx: 80 };

function assertFits(g: CanvasRenderingContext2D, text: string, o = OPTS) {
  const r = fitText(g, text, o);
  g.font = `400 ${r.fontPx}px sans-serif`;
  for (const l of r.lines) expect(g.measureText(l).width).toBeLessThanOrEqual(o.maxW + 0.001);
  expect(r.lines.length * r.lineHeightPx).toBeLessThanOrEqual(o.maxH + 0.001);
  expect(r.fontPx).toBeGreaterThanOrEqual(o.minPx);
  return r;
}

describe("wrapLines", () => {
  it("coupe un mot plus long que la ligne", () => {
    const g = fakeCtx(); g.font = "400 20px sans-serif";
    const lines = wrapLines(g, "Pneumonoultramicroscopicsilicovolcanoconiosis", 100);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(g.measureText(l).width).toBeLessThanOrEqual(100);
    expect(lines.join("")).toBe("Pneumonoultramicroscopicsilicovolcanoconiosis");
  });
});

describe("fitText", () => {
  it("un texte court prend la plus grande police", () => {
    const r = assertFits(fakeCtx(), "0,14");
    expect(r.fontPx).toBe(80);
    expect(r.truncated).toBe(false);
  });

  it("réduit la police pour un texte moyen sans tronquer", () => {
    const r = assertFits(fakeCtx(), "P(X = 2) vaut 0,2109 car il s'agit d'une loi binomiale B(4 ; 0,25) ".repeat(2));
    expect(r.fontPx).toBeLessThan(80);
    expect(r.truncated).toBe(false);
  });

  it("tronque avec « … » quand même minPx déborde, sans jamais dépasser", () => {
    const r = assertFits(fakeCtx(), "Une réponse volontairement absurde de très longue taille ".repeat(40));
    expect(r.truncated).toBe(true);
    expect(r.fontPx).toBe(22);
    expect(r.lines[r.lines.length - 1]!.endsWith("…")).toBe(true);
  });

  it("gère un mot géant sans débordement horizontal", () => {
    assertFits(fakeCtx(), "Supercalifragilisticexpialidocious_".repeat(12));
  });

  it("canvas étroit (cas téléphone bas de gamme) : ne déborde pas", () => {
    assertFits(fakeCtx(), "Texte de longueur moyenne pour un petit canvas ".repeat(6), { maxW: 300, maxH: 160, fontFamily: "sans-serif", minPx: 16, maxPx: 40 });
  });

  it("texte vide : pas d'exception", () => {
    const r = fitText(fakeCtx(), "", OPTS);
    expect(r.lines).toEqual([]);
  });
});
