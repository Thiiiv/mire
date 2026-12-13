import { eq } from "drizzle-orm";
import type { ImportBank } from "@mire/shared";
import type { Db } from "./client";
import { banks, choices, questions, topics } from "./schema";

/** Crée ou remplace entièrement une banque (transaction). */
export function importBank(db: Db, bank: ImportBank): { slug: string; questionCount: number } {
  db.transaction(tx => {
    tx.delete(banks).where(eq(banks.slug, bank.slug)).run(); // cascade → topics, questions, choices
    const b = tx.insert(banks).values({ slug: bank.slug, name: bank.name, description: bank.description ?? null }).returning({ id: banks.id }).get();
    const topicIds = new Map<string, number>();
    bank.questions.forEach((q, pos) => {
      let tid = topicIds.get(q.topic);
      if (tid === undefined) { tid = tx.insert(topics).values({ bankId: b.id, name: q.topic }).returning({ id: topics.id }).get().id; topicIds.set(q.topic, tid); }
      const row = tx.insert(questions).values({
        bankId: b.id, topicId: tid, type: q.type, level: q.level ?? "essentiel", text: q.text, instruction: q.instruction ?? null, tableMd: q.tableMd ?? null,
        explanation: q.explanation ?? null, numericAnswer: q.numeric?.answer ?? null, numericTolerance: q.numeric?.tolerance ?? null,
        numericDecimals: q.numeric?.decimals ?? null, position: pos,
      }).returning({ id: questions.id }).get();
      tx.insert(choices).values(q.choices.map((c, i) => ({ questionId: row.id, label: c.label, isCorrect: c.correct, position: i }))).run();
    });
  });
  return { slug: bank.slug, questionCount: bank.questions.length };
}
