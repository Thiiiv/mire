import { describe, expect, it, vi } from "vitest";
import { ApiClientError, createApiClient } from "./client";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}
const client = (impl: (url: string, init?: RequestInit) => Promise<Response>) => createApiClient(impl as unknown as typeof fetch);

const BANK = { slug: "demo", name: "Demo", description: null, questionCount: 2, topics: [{ name: "Probas", count: 2, essential: 2 }] };
const QUESTION = { id: 7, topic: "Probas", type: "single", text: "Q ?", instruction: null, tableMd: null, choices: [{ id: 1, label: "a" }, { id: 2, label: "b" }] };

describe("client API", () => {
  it("parse les banques", async () => {
    const f = vi.fn(async (..._a: unknown[]) => json([BANK]));
    expect(await client(f).getBanks()).toEqual([BANK]);
    expect(f.mock.calls[0]![0]).toBe("/api/banks");
  });

  it("construit la requête des questions (slug encodé, topic, limit)", async () => {
    const f = vi.fn(async (..._a: unknown[]) => json([QUESTION]));
    const qs = await client(f).getQuestions("a b", { topic: "Lois & co", limit: 10 });
    expect(qs[0]!.choices).toHaveLength(2);
    expect(f.mock.calls[0]![0]).toBe("/api/banks/a%20b/questions?topic=Lois+%26+co&limit=10");
  });

  it("ajoute level à l'adresse des questions", async () => {
    const f = vi.fn(async (..._a: unknown[]) => json([QUESTION]));
    await client(f).getQuestions("demo", { topic: "Probas", limit: 10, level: "essentiel" });
    expect(f.mock.calls[0]![0]).toBe("/api/banks/demo/questions?topic=Probas&limit=10&level=essentiel");
  });

  it("envoie les choiceIds en POST et parse le résultat", async () => {
    const f = vi.fn(async () => json({ correct: true, correctChoiceIds: [1], explanation: null }));
    const r = await client(f).checkAnswer(7, [1]);
    expect(r.correct).toBe(true);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/questions/7/check");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ choiceIds: [1] });
  });

  it("rejette une réponse qui ne respecte pas le schéma (message français)", async () => {
    const e = await client(async () => json([{ slug: 1 }])).getBanks().catch(x => x);
    expect(e).toBeInstanceOf(ApiClientError);
    expect(e.kind).toBe("invalid");
    expect(e.message).toMatch(/inattendue/);
  });

  it("rejette une question avec moins de 2 choix", async () => {
    const bad = { ...QUESTION, choices: [{ id: 1, label: "a" }] };
    await expect(client(async () => json([bad])).getQuestions("x")).rejects.toMatchObject({ kind: "invalid" });
  });

  it("reprend le message d'erreur français du serveur", async () => {
    const e = await client(async () => json({ error: { code: "NOT_FOUND", message: "Banque inconnue." } }, 404)).getQuestions("zz").catch(x => x);
    expect(e).toMatchObject({ kind: "notfound", status: 404, message: "Banque inconnue." });
  });

  it("message générique quand le corps d'erreur est illisible", async () => {
    const e = await client(async () => new Response("<html>", { status: 502 })).getBanks().catch(x => x);
    expect(e).toMatchObject({ kind: "server", status: 502 });
    expect(e.message).toMatch(/serveur/);
  });

  it("convertit un échec réseau en message français", async () => {
    const e = await client(async () => { throw new TypeError("Failed to fetch"); }).getBanks().catch(x => x);
    expect(e).toMatchObject({ kind: "network" });
    expect(e.message).toMatch(/connexion/);
  });

  it("distingue le rate limiting", async () => {
    const e = await client(async () => json({}, 429)).checkAnswer(1, [1]).catch(x => x);
    expect(e.kind).toBe("ratelimit");
  });
});
