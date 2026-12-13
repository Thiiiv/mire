import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BankSummary } from "@mire/shared";
import { Screens, type MenuSettings } from "./screens";

const SI_BANK: BankSummary = {
  slug: "si",
  name: "SI",
  description: null,
  questionCount: 35,
  topics: [
    { name: "Réseau", count: 25, essential: 15 },
    { name: "Calculs", count: 10, essential: 0 },
  ],
};

const CG_BANK: BankSummary = {
  slug: "cg",
  name: "Culture générale",
  description: null,
  questionCount: 20,
  topics: [{ name: "Histoire", count: 20, essential: 20 }],
};

function makeScreens(banks: BankSummary[] = [SI_BANK, CG_BANK]) {
  const s = new Screens(document.body, [], "horror");
  s.setBanks(banks);
  return s;
}

const levelGroup = (s: Screens) => s.menuEl.querySelector<HTMLElement>('[aria-labelledby="lbl-level"]')!;
const levelField = (s: Screens) => levelGroup(s).closest<HTMLElement>(".field")!;
const levelBtns = (s: Screens) => [...levelGroup(s).querySelectorAll<HTMLButtonElement>('[role="radio"]')];
const selects = (s: Screens) => [...s.menuEl.querySelectorAll<HTMLSelectElement>("select")];
const bankSel = (s: Screens) => selects(s)[0]!;
const topicSel = (s: Screens) => selects(s)[1]!;
const countSel = (s: Screens) => selects(s)[2]!;

beforeEach(() => {
  localStorage.clear();
  document.body.replaceChildren();
});

describe("contrôle Niveau dans Screens", () => {
  it("Niveau masqué pour une banque sans question approfondie", () => {
    const s = makeScreens([CG_BANK]);
    expect(levelField(s).hidden).toBe(true);
  });

  it("Essentiel par défaut", () => {
    const s = makeScreens();
    expect(levelField(s).hidden).toBe(false);
    const [ess, full] = levelBtns(s);
    expect(ess!.getAttribute("aria-checked")).toBe("true");
    expect(full!.getAttribute("aria-checked")).toBe("false");
  });

  it("le choix est mémorisé dans mire:settings et relu au rechargement", () => {
    const s1 = makeScreens();
    levelBtns(s1)[1]!.click();
    expect(JSON.parse(localStorage.getItem("mire:settings")!).essential).toBe(false);

    const s2 = makeScreens();
    const [ess, full] = levelBtns(s2);
    expect(ess!.getAttribute("aria-checked")).toBe("false");
    expect(full!.getAttribute("aria-checked")).toBe("true");
  });

  it("valeur corrompue ou stockage bloqué : défaut, sans erreur", () => {
    localStorage.setItem("mire:settings", "{pas du json");
    const s1 = makeScreens();
    expect(levelBtns(s1)[0]!.getAttribute("aria-checked")).toBe("true");

    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    const s2 = makeScreens();
    expect(levelBtns(s2)[0]!.getAttribute("aria-checked")).toBe("true");
    vi.restoreAllMocks();
  });

  it("sujets sans question essentielle masqués, repli sur Tous les sujets", () => {
    localStorage.setItem("mire:settings", JSON.stringify({ bank: "si", topic: "Calculs", essential: true }));
    const s = makeScreens();
    const opts = [...topicSel(s).options].map(o => o.value);
    expect(opts).toEqual(["", "Réseau"]);
    expect(topicSel(s).value).toBe("");
  });

  it("nombre de questions borné au pool essentiel", () => {
    const s = makeScreens();
    const vals = [...countSel(s).options].map(o => o.value);
    expect(vals).toEqual(["10", "0"]);
    expect(countSel(s).options[1]!.textContent).toBe("Toutes (15)");
  });

  it("read() renvoie essential=false quand le contrôle est masqué", () => {
    const s = makeScreens();
    bankSel(s).value = "cg";
    bankSel(s).dispatchEvent(new Event("change"));
    let got: MenuSettings | undefined;
    s.onPlay = v => { got = v; };
    s.playBtn.click();
    expect(got!.essential).toBe(false);
  });

  it("jouer à la culture générale ne change pas la préférence stockée", () => {
    const s = makeScreens();
    bankSel(s).value = "cg";
    bankSel(s).dispatchEvent(new Event("change"));
    s.playBtn.click();
    expect(JSON.parse(localStorage.getItem("mire:settings")!).essential).toBe(true);
  });

  it("changer de niveau garde le sujet choisi s'il existe encore", () => {
    const s = makeScreens();
    topicSel(s).value = "Réseau";
    topicSel(s).dispatchEvent(new Event("change"));
    levelBtns(s)[1]!.click();
    expect(topicSel(s).value).toBe("Réseau");
    levelBtns(s)[0]!.click();
    expect(topicSel(s).value).toBe("Réseau");
  });

  it("choisir le niveau ou le mode après une partie ne restaure pas l'ancienne banque", () => {
    localStorage.setItem("mire:settings", JSON.stringify({ bank: "si", topic: null, count: 10, lives: 5, mode: "arena", essential: true }));
    const s = makeScreens();
    bankSel(s).value = "cg";
    bankSel(s).dispatchEvent(new Event("change"));
    s.playBtn.click();
    levelBtns(s)[1]!.click();
    expect(JSON.parse(localStorage.getItem("mire:settings")!).bank).toBe("cg");
  });
});
