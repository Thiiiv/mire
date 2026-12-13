import { beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { openDb } from "../src/db/client";
import { importBank } from "../src/db/import";
import { convertLegacy, numericChoices, seedFromLegacy } from "../src/db/seed";

const TOKEN = "0123456789abcdef-token";
const BANK = {
  slug: "demo", name: "Démo",
  questions: [
    { topic: "Maths", type: "single" as const, text: "2+2 ?", explanation: "Quatre.", choices: [{ label: "3", correct: false }, { label: "4", correct: true }, { label: "5", correct: false }] },
    { topic: "Maths", type: "multi" as const, text: "Pairs ?", choices: [{ label: "2", correct: true }, { label: "3", correct: false }, { label: "4", correct: true }] },
    { topic: "Algo", type: "single" as const, text: "Tri insertion pire cas ?", choices: [{ label: "O(n)", correct: false }, { label: "O(n²)", correct: true }] },
    { topic: "Algo", type: "single" as const, level: "approfondi" as const, text: "Complexité amortie Fibonacci ?", choices: [{ label: "O(1)", correct: true }, { label: "O(n)", correct: false }] },
  ],
};
let app: Awaited<ReturnType<typeof buildApp>>, db: ReturnType<typeof openDb>;
beforeEach(async () => { db = openDb(":memory:"); importBank(db, BANK); app = await buildApp(db, { ADMIN_TOKEN: TOKEN, WEB_DIST: "./nope" }); });

describe("lecture", () => {
  it("health + banques", async () => {
    expect((await app.inject("/api/health")).json()).toEqual({ ok: true, db: true });
    const [b] = (await app.inject("/api/banks")).json();
    expect(b).toMatchObject({ slug: "demo", questionCount: 4, topics: [{ name: "Algo", count: 2, essential: 1 }, { name: "Maths", count: 2, essential: 2 }] });
  });
  it("questions : aucune fuite de justesse ni d'explication", async () => {
    const r = await app.inject("/api/banks/demo/questions?limit=10");
    expect(r.json()).toHaveLength(4);
    expect(r.body).not.toMatch(/isCorrect|correct|explanation|Quatre/);
  });
  it("filtre par thème, limite, banque inconnue", async () => {
    expect((await app.inject("/api/banks/demo/questions?topic=Algo")).json()).toHaveLength(2);
    expect((await app.inject("/api/banks/demo/questions?limit=1")).json()).toHaveLength(1);
    expect((await app.inject("/api/banks/demo/questions?limit=0")).statusCode).toBe(400);
    expect((await app.inject("/api/banks/zzz/questions")).statusCode).toBe(404);
  });
});

describe("check", () => {
  const get = async () => (await app.inject("/api/banks/demo/questions?limit=10")).json() as { id: number; text: string; choices: { id: number; label: string }[] }[];
  it("simple : bonne et mauvaise réponse", async () => {
    const q = (await get()).find(x => x.text === "2+2 ?")!;
    const four = q.choices.find(c => c.label === "4")!, three = q.choices.find(c => c.label === "3")!;
    const ok = (await app.inject({ method: "POST", url: `/api/questions/${q.id}/check`, payload: { choiceIds: [four.id] } })).json();
    expect(ok).toEqual({ correct: true, correctChoiceIds: [four.id], explanation: "Quatre." });
    expect((await app.inject({ method: "POST", url: `/api/questions/${q.id}/check`, payload: { choiceIds: [three.id] } })).json().correct).toBe(false);
  });
  it("multi : l'ensemble doit être exact", async () => {
    const q = (await get()).find(x => x.text === "Pairs ?")!, id = (l: string) => q.choices.find(c => c.label === l)!.id;
    const chk = async (ids: number[]) => (await app.inject({ method: "POST", url: `/api/questions/${q.id}/check`, payload: { choiceIds: ids } })).json().correct;
    expect(await chk([id("2"), id("4")])).toBe(true);
    expect(await chk([id("2")])).toBe(false);
    expect(await chk([id("2"), id("4"), id("3")])).toBe(false);
  });
  it("rejette choix étranger, doublon, question inconnue", async () => {
    const [q1, q2] = await get();
    const post = (id: number, ids: number[]) => app.inject({ method: "POST", url: `/api/questions/${id}/check`, payload: { choiceIds: ids } });
    expect((await post(q1!.id, [q2!.choices[0]!.id])).statusCode).toBe(400);
    expect((await post(q1!.id, [q1!.choices[0]!.id, q1!.choices[0]!.id])).statusCode).toBe(400);
    expect((await post(9999, [1])).statusCode).toBe(404);
    expect((await app.inject({ method: "POST", url: `/api/questions/${q1!.id}/check`, payload: {} })).statusCode).toBe(400);
  });
});

describe("admin", () => {
  const post = (auth?: string, payload: unknown = { ...BANK, slug: "autre", name: "Autre" }) => app.inject({ method: "POST", url: "/api/admin/banks", headers: auth ? { authorization: auth } : {}, payload: payload as object });
  it("401 sans bon jeton", async () => { expect((await post()).statusCode).toBe(401); expect((await post("Bearer nope")).statusCode).toBe(401); });
  it("importe et remplace", async () => {
    expect((await post(`Bearer ${TOKEN}`)).json()).toEqual({ slug: "autre", questionCount: 4 });
    expect((await post(`Bearer ${TOKEN}`)).statusCode).toBe(200);
    expect((await app.inject("/api/banks")).json()).toHaveLength(2);
  });
  it("valide le contenu (aucune bonne réponse)", async () => {
    const bad = { ...BANK, slug: "bad", questions: [{ topic: "x", type: "single", text: "?", choices: [{ label: "a", correct: false }, { label: "b", correct: false }] }] };
    expect((await post(`Bearer ${TOKEN}`, bad)).statusCode).toBe(400);
  });
  it("route absente sans ADMIN_TOKEN", async () => {
    const a = await buildApp(db, { ADMIN_TOKEN: undefined, WEB_DIST: "./nope" });
    expect((await a.inject({ method: "POST", url: "/api/admin/banks", payload: BANK })).statusCode).toBe(404);
  });
});

describe("seed", () => {
  it("numericChoices : 4 choix, 1 correct, sans doublon, déterministe", () => {
    const a = numericChoices(0.17, 3); expect(a).toHaveLength(4);
    expect(a.filter(c => c.correct)).toHaveLength(1);
    expect(new Set(a.map(c => c.label)).size).toBe(4);
    expect(a.every(c => parseFloat(c.label.replace(",", ".")) <= 1)).toBe(true);
    expect(numericChoices(0.17, 3)).toEqual(a);
  });
  it("seed du prototype : idempotent, toutes les questions valides", () => {
    const r1 = seedFromLegacy(db, "./seed/questions.js"), r2 = seedFromLegacy(db, "./seed/questions.js");
    expect(r1).toEqual(r2); expect(r1.questionCount).toBe(150);
    expect(convertLegacy([{ theme: "T", question: "VAGUE 2 — Q", numeric: true, answer: 2, tol: 0 }])[0]!.text).toBe("Q");
  });
});

describe("décimales des numériques", () => {
  it("lit la consigne et garde le format demandé", async () => {
    const { decimalsOf } = await import("../src/db/seed");
    expect(decimalsOf(1, "Arrondi au centième")).toBe(2);
    expect(decimalsOf(0.2304, "Décimal, arrondi à 0,0001 près")).toBe(4);
    expect(decimalsOf(880, "Valeur exacte")).toBe(0);
    expect(numericChoices(1, 5, 2).map(c => c.label)).toContain("1,00");
  });
});
describe("config", () => {
  it("ADMIN_TOKEN vide = non défini", async () => {
    const { loadConfig } = await import("../src/config");
    expect(loadConfig({ ADMIN_TOKEN: "" }).ADMIN_TOKEN).toBeUndefined();
    expect(() => loadConfig({ ADMIN_TOKEN: "court" })).toThrow();
  });
});

describe("niveau", () => {
  it("level=essentiel ne renvoie que les questions essentielles", async () => {
    const r = await app.inject("/api/banks/demo/questions?limit=10&level=essentiel");
    expect(r.statusCode).toBe(200);
    const qs = r.json() as { text: string }[];
    expect(qs).toHaveLength(3);
    expect(qs.some(q => q.text.includes("Fibonacci"))).toBe(false);
  });
  it("sans level, toutes les questions (rétrocompatible)", async () => {
    const r = await app.inject("/api/banks/demo/questions?limit=10");
    expect(r.statusCode).toBe(200);
    expect(r.json()).toHaveLength(4);
  });
  it("level inconnu → 400", async () => {
    expect((await app.inject("/api/banks/demo/questions?level=autre")).statusCode).toBe(400);
  });
  it("une question importée sans level vaut essentiel", async () => {
    const r = await app.inject("/api/banks/demo/questions?topic=Maths&limit=10&level=essentiel");
    expect(r.json()).toHaveLength(2);
  });
  it("/api/banks expose le nombre d'essentielles par sujet", async () => {
    const [b] = (await app.inject("/api/banks")).json();
    expect(b.topics).toEqual([
      { name: "Algo", count: 2, essential: 1 },
      { name: "Maths", count: 2, essential: 2 },
    ]);
  });
});
