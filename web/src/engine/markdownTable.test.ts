import { describe, expect, it } from "vitest";
import { parseMarkdownTable } from "./markdownTable";

describe("parseMarkdownTable", () => {
  it("lit une matrice de gains", () => {
    const t = parseMarkdownTable("| | A | B |\n|---|:---:|---|\n| X | 1 | 2 |\n| Y | 3 | 4 |");
    expect(t).toEqual({ head: ["", "A", "B"], rows: [["X", "1", "2"], ["Y", "3", "4"]] });
  });
  it("renvoie null pour du texte ordinaire", () => {
    expect(parseMarkdownTable("juste du texte")).toBeNull();
    expect(parseMarkdownTable("a | b\nc | d")).toBeNull();
  });
});
