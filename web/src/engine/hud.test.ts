import { afterEach, describe, expect, it } from "vitest";
import { Hud, wheelPixels, type QuestionView } from "./hud";

const view = (type: QuestionView["type"]): QuestionView => ({ topic: "T", index: 0, total: 1, type, text: "Énoncé", instruction: null, tableMd: null });
const huds: Hud[] = [];
afterEach(() => { huds.splice(0).forEach(h => h.dispose()); document.body.replaceChildren(); });
function makeHud() {
  const host = document.createElement("div");
  document.body.append(host);
  const hud = new Hud(host);
  hud.show();
  huds.push(hud);
  return { hud, q: <T extends Element>(sel: string) => host.querySelector<T>(sel)! };
}

describe("HUD : signal des choix multiples", () => {
  it("affiche le bandeau (libellé, consigne, compteur) pour un QCM multiple, hors de la zone défilante", () => {
    const { hud, q } = makeHud();
    hud.setQuestion(view("multi"));
    const bar = q<HTMLElement>(".hud-question__multi");
    expect(bar.hidden).toBe(false);
    expect(bar.textContent).toContain("Plusieurs bonnes réponses");
    expect(bar.textContent).toContain("VALIDER");
    expect(q(".hud-question__body").contains(bar)).toBe(false);
    hud.setPicked(2);
    expect(q(".hud-question__multi-count").textContent).toBe("2 cochées");
  });
  it("n'affiche rien de plus pour une réponse unique", () => {
    const { hud, q } = makeHud();
    hud.setQuestion(view("single"));
    expect(q<HTMLElement>(".hud-question__multi").hidden).toBe(true);
  });
  it("la consigne du labyrinthe remplace celle de l'arène sans toucher le corps", () => {
    const { hud, q } = makeHud();
    hud.setQuestion({ ...view("multi"), multiHint: "Choisis 2 réponses" });
    expect(q(".hud-question__multi-hint").textContent).toBe("Choisis 2 réponses");
    hud.setHint("Choisis 2 réponses (1 retenue)");
    expect(q(".hud-question__multi-hint").textContent).toContain("1 retenue");
  });
});

describe("HUD : défilement d'un énoncé long", () => {
  it("la molette hors bandeau (verrou du pointeur) défile le corps ; sur le bandeau, rien (le navigateur défile)", () => {
    const { q } = makeHud();
    const body = q<HTMLElement>(".hud-question__body");
    window.dispatchEvent(new WheelEvent("wheel", { deltaY: 120 }));
    expect(body.scrollTop).toBe(120);
    body.dispatchEvent(new WheelEvent("wheel", { deltaY: 50, bubbles: true }));
    expect(body.scrollTop).toBe(120);
  });
  it("PageBas défile le corps et empêche l'action par défaut ; les flèches ne sont pas détournées", () => {
    const { q } = makeHud();
    const body = q<HTMLElement>(".hud-question__body");
    let top = 0;
    body.scrollBy = ((o: ScrollToOptions) => { top += o.top ?? 0; }) as typeof body.scrollBy;
    Object.defineProperty(body, "clientHeight", { value: 100 });
    const pd = new KeyboardEvent("keydown", { code: "PageDown", cancelable: true });
    window.dispatchEvent(pd);
    expect(top).toBe(85);
    expect(pd.defaultPrevented).toBe(true);
    const arrow = new KeyboardEvent("keydown", { code: "ArrowDown", cancelable: true });
    window.dispatchEvent(arrow);
    expect(top).toBe(85);
    expect(arrow.defaultPrevented).toBe(false);
  });
  it("ne défile pas quand le HUD est masqué ou la question repliée", () => {
    const { hud, q } = makeHud();
    const body = q<HTMLElement>(".hud-question__body");
    hud.hide();
    window.dispatchEvent(new WheelEvent("wheel", { deltaY: 100 }));
    expect(body.scrollTop).toBe(0);
  });
  it("convertit la molette en lignes et en pages en pixels", () => {
    expect(wheelPixels({ deltaY: 3, deltaMode: 1 })).toBe(48);
    expect(wheelPixels({ deltaY: 100, deltaMode: 0 })).toBe(100);
  });
});
