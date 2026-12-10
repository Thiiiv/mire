import { describe, expect, it } from "vitest";
import { splitFences, splitInline } from "./questionText";

describe("splitFences", () => {
  it("texte sans bloc : un seul morceau", () => {
    expect(splitFences("Quelle est la capitale ?")).toEqual([{ code: false, text: "Quelle est la capitale ?" }]);
  });
  it("sépare texte, bloc de code (sans tag de langage) et texte", () => {
    const q = "Que renvoie ce code ?\n```powershell\n(Import-Csv .\\u.csv)[1].Login\n```\nMerci";
    expect(splitFences(q)).toEqual([
      { code: false, text: "Que renvoie ce code ?" },
      { code: true, text: "(Import-Csv .\\u.csv)[1].Login" },
      { code: false, text: "Merci" },
    ]);
  });
  it("garde l'indentation du code et les lignes multiples", () => {
    expect(splitFences("```\nif x:\n    y\n```")).toEqual([{ code: true, text: "if x:\n    y" }]);
  });
  it("bloc non fermé : reste du texte brut", () => {
    expect(splitFences("a ```b")).toEqual([{ code: false, text: "a ```b" }]);
  });
});

describe("splitInline", () => {
  it("isole le code en ligne en gardant les espaces", () => {
    expect(splitInline("que désigne `match address 110` ?")).toEqual([
      { code: false, text: "que désigne " },
      { code: true, text: "match address 110" },
      { code: false, text: " ?" },
    ]);
  });
  it("sans backtick ou backtick isolé : texte brut", () => {
    expect(splitInline("rien ici")).toEqual([{ code: false, text: "rien ici" }]);
    expect(splitInline("un ` seul")).toEqual([{ code: false, text: "un ` seul" }]);
  });
});
