import { and, eq, inArray, sql } from "drizzle-orm";
import { capChoices, type BankSummary, type CheckResult, type QuestionDTO, type QuestionLevel } from "@mire/shared";
import type { Db } from "./client";
import { banks, choices, questions, topics } from "./schema";

const shuffle = <T>(a: T[]): T[] => { const r = a.slice(); for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j]!, r[i]!]; } return r; };

export function listBanks(db: Db): BankSummary[] {
  return db.select().from(banks).orderBy(banks.name).all().map(b => {
    const rows = db.select({ name: topics.name, count: sql<number>`count(${questions.id})`, essential: sql<number>`sum(${questions.level} = 'essentiel')` }).from(topics)
      .innerJoin(questions, and(eq(questions.topicId, topics.id), eq(questions.active, true)))
      .where(eq(topics.bankId, b.id)).groupBy(topics.id).orderBy(topics.name).all();
    return { slug: b.slug, name: b.name, description: b.description, questionCount: rows.reduce((n, r) => n + r.count, 0), topics: rows };
  });
}

/** Questions aléatoires, choix mélangés, SANS justesse ni explication. */
export function pickQuestions(db: Db, slug: string, topic: string | undefined, limit: number, level?: QuestionLevel): QuestionDTO[] | null {
  const bank = db.select().from(banks).where(eq(banks.slug, slug)).get();
  if (!bank) return null;
  const rows = db.select({ q: questions, topic: topics.name }).from(questions).innerJoin(topics, eq(topics.id, questions.topicId))
    .where(and(eq(questions.bankId, bank.id), eq(questions.active, true), topic ? eq(topics.name, topic) : undefined, level ? eq(questions.level, level) : undefined)).all();
  const picked = shuffle(rows).slice(0, limit);
  if (!picked.length) return [];
  const ch = db.select({ id: choices.id, questionId: choices.questionId, label: choices.label, isCorrect: choices.isCorrect }).from(choices)
    .where(inArray(choices.questionId, picked.map(p => p.q.id))).all();
  // Plafond de choix (MAX_CHOICES) ; une question à trop de bonnes réponses est écartée (la page peut alors compter moins de `limit`).
  return picked.flatMap(({ q, topic: t }) => {
    const capped = capChoices(ch.filter(c => c.questionId === q.id), c => c.isCorrect);
    return capped ? [{ id: q.id, topic: t, type: q.type, text: q.text, instruction: q.instruction, tableMd: q.tableMd, choices: shuffle(capped.map(c => ({ id: c.id, label: c.label }))) }] : [];
  });
}

export type CheckOutcome = CheckResult | "NOT_FOUND" | "BAD_CHOICES";
export function checkAnswer(db: Db, questionId: number, choiceIds: number[]): CheckOutcome {
  const q = db.select().from(questions).where(and(eq(questions.id, questionId), eq(questions.active, true))).get();
  if (!q) return "NOT_FOUND";
  const all = db.select().from(choices).where(eq(choices.questionId, q.id)).all();
  const valid = new Set(all.map(c => c.id));
  const given = new Set(choiceIds);
  if (given.size !== choiceIds.length || [...given].some(id => !valid.has(id))) return "BAD_CHOICES";
  const good = all.filter(c => c.isCorrect).map(c => c.id);
  return { correct: good.length === given.size && good.every(id => given.has(id)), correctChoiceIds: good, explanation: q.explanation };
}
