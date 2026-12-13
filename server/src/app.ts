import fastifyStatic from "@fastify/static";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import { timingSafeEqual } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { CheckRequest, ImportBank, QuestionsQuery } from "@mire/shared";
import type { Config } from "./config";
import type { Db } from "./db/client";
import { importBank } from "./db/import";
import { checkAnswer, listBanks, pickQuestions } from "./db/queries";

const fail = (code: string, message: string) => ({ error: { code, message } });
const safeEq = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

export async function buildApp(db: Db, cfg: Pick<Config, "ADMIN_TOKEN" | "WEB_DIST"> & { TRUST_PROXY?: "0" | "1" }, opts: { logger?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: opts.logger ?? false, bodyLimit: 1_048_576, trustProxy: cfg.TRUST_PROXY === "1" });
  await app.register(rateLimit, { global: true, max: 120, timeWindow: "1 minute" });

  app.addHook("onSend", async (_req, reply) => {
    reply.header("X-Content-Type-Options", "nosniff").header("Referrer-Policy", "no-referrer").header("X-Frame-Options", "DENY");
    reply.header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:");
  });
  app.setErrorHandler((err: { statusCode?: number; code?: string }, req, reply) => {
    if (err.statusCode === 429) return reply.code(429).send(fail("RATE_LIMITED", "Trop de requêtes, réessaie dans une minute."));
    if (err.statusCode === 413) return reply.code(413).send(fail("BAD_REQUEST", "Corps de requête trop volumineux."));
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send(fail("BAD_REQUEST", "Requête invalide."));
    req.log.error(err);
    return reply.code(500).send(fail("INTERNAL", "Erreur interne du serveur."));
  });

  app.get("/api/health", async () => { db.$client.prepare("select 1").get(); return { ok: true, db: true }; });
  app.get("/api/banks", async () => listBanks(db));

  app.get<{ Params: { slug: string } }>("/api/banks/:slug/questions", async (req, reply) => {
    const q = QuestionsQuery.safeParse(req.query);
    if (!q.success) return reply.code(400).send(fail("BAD_REQUEST", "Paramètres invalides (limit : 1 à 200, level : essentiel ou approfondi)."));
    const res = pickQuestions(db, req.params.slug, q.data.topic, q.data.limit, q.data.level);
    return res ?? reply.code(404).send(fail("NOT_FOUND", "Banque introuvable."));
  });

  app.post<{ Params: { id: string } }>("/api/questions/:id/check", { config: { rateLimit: { max: 600, timeWindow: "1 minute" } } }, async (req, reply) => {
    const id = Number(req.params.id), body = CheckRequest.safeParse(req.body);
    if (!Number.isInteger(id) || !body.success) return reply.code(400).send(fail("BAD_REQUEST", "Réponse invalide."));
    const out = checkAnswer(db, id, body.data.choiceIds);
    if (out === "NOT_FOUND") return reply.code(404).send(fail("NOT_FOUND", "Question introuvable."));
    if (out === "BAD_CHOICES") return reply.code(400).send(fail("BAD_REQUEST", "Un des choix n'appartient pas à cette question."));
    return out;
  });

  if (cfg.ADMIN_TOKEN) {
    const token = cfg.ADMIN_TOKEN;
    await app.register(async admin => {
      admin.removeAllContentTypeParsers();
      admin.addContentTypeParser("application/json", { parseAs: "string", bodyLimit: 5_242_880 }, (_r, body, done) => { try { done(null, JSON.parse(body as string)); } catch { done(Object.assign(new Error("JSON invalide"), { statusCode: 400 }), undefined); } });
      admin.post("/api/admin/banks", { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } }, async (req, reply) => {
        const h = req.headers.authorization ?? "";
        if (!h.startsWith("Bearer ") || !safeEq(h.slice(7), token)) return reply.code(401).send(fail("UNAUTHORIZED", "Jeton administrateur invalide."));
        const parsed = ImportBank.safeParse(req.body);
        if (!parsed.success) return reply.code(400).send(fail("BAD_REQUEST", `Banque invalide : ${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}`));
        return importBank(db, parsed.data);
      });
    });
  }

  const dist = resolve(cfg.WEB_DIST);
  if (existsSync(dist)) {
    await app.register(fastifyStatic, { root: dist, wildcard: false });
    app.setNotFoundHandler((req, reply) => req.url.startsWith("/api/") ? reply.code(404).send(fail("NOT_FOUND", "Route inconnue.")) : reply.sendFile("index.html"));
  } else {
    app.setNotFoundHandler((_r, reply) => reply.code(404).send(fail("NOT_FOUND", "Route inconnue.")));
  }
  return app;
}
