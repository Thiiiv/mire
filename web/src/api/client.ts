import { ApiError, BankSummary, CheckResult, type ImportBank, QuestionDTO, type QuestionLevel } from "@mire/shared";
import { z } from "zod";

export { ApiClientError, type ApiErrorKind } from "./errors";
import { ApiClientError, type ApiErrorKind } from "./errors";
import { createStaticClient } from "./static";

export interface QuestionsOptions { topic?: string; limit?: number; level?: QuestionLevel }

export interface ApiClient {
  getBanks(): Promise<BankSummary[]>;
  getQuestions(slug: string, opts?: QuestionsOptions): Promise<QuestionDTO[]>;
  /** Les bonnes réponses ne sortent QUE d'ici. */
  checkAnswer(questionId: number, choiceIds: number[]): Promise<CheckResult>;
}

const TIMEOUT_MS = 15_000;

const MESSAGES = {
  network: "Impossible de joindre le serveur. Vérifiez votre connexion puis réessayez.",
  timeout: "Le serveur met trop de temps à répondre. Réessayez dans un instant.",
  invalid: "Réponse inattendue du serveur. Réessayez ou rechargez la page.",
  server: "Le serveur a rencontré un problème. Réessayez dans un instant.",
  notfound: "Contenu introuvable : il a peut-être été retiré.",
  ratelimit: "Trop de requêtes en peu de temps. Patientez quelques secondes puis réessayez.",
  badrequest: "Requête refusée par le serveur.",
} as const satisfies Record<ApiErrorKind, string>;

function kindFromStatus(status: number): ApiErrorKind {
  if (status === 404) return "notfound";
  if (status === 429) return "ratelimit";
  if (status >= 500) return "server";
  return "badrequest";
}

/**
 * @param fetchImpl injectable pour les tests ; par défaut le fetch du navigateur (appelé au moment de l'usage pour
 *   rester compatible avec les mocks installés après import).
 * @param base préfixe des routes ; même origine en prod, proxy Vite en dev.
 */
export function createApiClient(fetchImpl: typeof fetch = (...a) => fetch(...a), base = "/api"): ApiClient {
  async function request<S extends z.ZodType>(path: string, schema: S, init?: RequestInit): Promise<z.output<S>> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetchImpl(base + path, { ...init, signal: ctrl.signal, headers: { accept: "application/json", ...(init?.headers ?? {}) } });
    } catch (e) {
      const aborted = e instanceof DOMException && e.name === "AbortError";
      throw new ApiClientError(aborted ? MESSAGES.timeout : MESSAGES.network, aborted ? "timeout" : "network");
    } finally {
      clearTimeout(timer);
    }

    let body: unknown;
    try { body = await res.json(); } catch { body = undefined; }

    if (!res.ok) {
      const kind = kindFromStatus(res.status);
      // Le serveur renvoie déjà un message français : on le préfère au message générique.
      const parsed = ApiError.safeParse(body);
      throw new ApiClientError(parsed.success ? parsed.data.error.message : MESSAGES[kind], kind, res.status);
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw new ApiClientError(MESSAGES.invalid, "invalid", res.status);
    return parsed.data;
  }

  return {
    getBanks: () => request("/banks", z.array(BankSummary)),
    getQuestions(slug, opts = {}) {
      const q = new URLSearchParams();
      if (opts.topic) q.set("topic", opts.topic);
      if (opts.limit) q.set("limit", String(opts.limit));
      if (opts.level) q.set("level", opts.level);
      const qs = q.size ? `?${q}` : "";
      return request(`/banks/${encodeURIComponent(slug)}/questions${qs}`, z.array(QuestionDTO));
    },
    checkAnswer: (questionId, choiceIds) =>
      request(`/questions/${questionId}/check`, CheckResult, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ choiceIds }),
      }),
  };
}

/**
 * Build « autonome » (`vite build --mode static`) : les banques sont embarquées dans le bundle et `check` répond
 * localement, pour partager un unique fichier HTML sans serveur. Réponses incluses : pas d'anti-triche dans ce mode.
 */
export const api: ApiClient = import.meta.env.VITE_STATIC === "1"
  ? createStaticClient(() => import("./static-banks.json").then(m => m.default as unknown as ImportBank[]))
  : createApiClient();
