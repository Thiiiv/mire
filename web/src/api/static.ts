import { capChoices, type BankSummary, type CheckResult, type ImportBank, type QuestionDTO, type QuestionLevel } from "@mire/shared";
import type { ApiClient } from "./client";
import { ApiClientError } from "./errors";

const shuffle = <T>(a: T[]): T[] => { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j]!, r[i]!]; } return r; };

interface Q { dto: QuestionDTO; level: QuestionLevel; correct: Set<number>; explanation: string | null; bank: string }

/** Implémentation locale de ApiClient : mêmes contrats que le serveur, sans réseau (voir client.ts, mode static). */
export function createStaticClient(load: () => Promise<ImportBank[]>): ApiClient {
  let cache: Promise<{ banks: BankSummary[]; byBank: Map<string, Q[]>; byId: Map<number, Q> }> | undefined;
  const data = () => cache ??= load().then(all => {
    const byBank = new Map<string, Q[]>(), byId = new Map<number, Q>(), banks: BankSummary[] = [];
    let qid = 0;
    for (const b of all) {
      const list: Q[] = [];
      for (const q of b.questions) {
        const id = ++qid, correct = new Set<number>();
        const dto: QuestionDTO = { id, topic: q.topic, type: q.type, text: q.text, instruction: q.instruction ?? null, tableMd: q.tableMd ?? null,
          choices: q.choices.map((c, i) => { const cid = id * 100 + i; if (c.correct) correct.add(cid); return { id: cid, label: c.label }; }) };
        const item = { dto, level: q.level ?? "essentiel", correct, explanation: q.explanation ?? null, bank: b.slug }; list.push(item); byId.set(id, item);
      }
      byBank.set(b.slug, list);
      const counts = new Map<string, { count: number; essential: number }>();
      list.forEach(q => {
        const cur = counts.get(q.dto.topic) ?? { count: 0, essential: 0 };
        cur.count++;
        if (q.level === "essentiel") cur.essential++;
        counts.set(q.dto.topic, cur);
      });
      banks.push({ slug: b.slug, name: b.name, description: b.description ?? null, questionCount: list.length,
        topics: [...counts].map(([name, c]) => ({ name, ...c })).sort((x, y) => x.name.localeCompare(y.name, "fr")) });
    }
    return { banks, byBank, byId };
  });
  return {
    async getBanks() { return (await data()).banks; },
    async getQuestions(slug, opts = {}) {
      const list = (await data()).byBank.get(slug);
      if (!list) throw new ApiClientError("Banque introuvable.", "notfound", 404);
      const pool = list.filter(q => (!opts.topic || q.dto.topic === opts.topic) && (!opts.level || q.level === opts.level));
      // Plafond de choix (MAX_CHOICES) ; une question à trop de bonnes réponses est écartée.
      return shuffle(pool).slice(0, opts.limit ?? 20).flatMap(q => {
        const capped = capChoices(q.dto.choices, c => q.correct.has(c.id));
        return capped ? [{ ...q.dto, choices: shuffle(capped) }] : [];
      });
    },
    async checkAnswer(questionId, choiceIds): Promise<CheckResult> {
      const q = (await data()).byId.get(questionId);
      if (!q) throw new ApiClientError("Question introuvable.", "notfound", 404);
      const given = new Set(choiceIds);
      if (given.size !== choiceIds.length || [...given].some(id => !q.dto.choices.some(c => c.id === id))) throw new ApiClientError("Un des choix n'appartient pas à cette question.", "badrequest", 400);
      return { correct: q.correct.size === given.size && [...q.correct].every(id => given.has(id)), correctChoiceIds: [...q.correct], explanation: q.explanation };
    },
  };
}
