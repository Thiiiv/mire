import { asc, eq } from "drizzle-orm";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { ImportBank } from "@mire/shared";
import { openDb } from "./client";
import { banks, choices, questions, topics } from "./schema";
import { loadConfig } from "../config";

/**
 * Exporte toutes les banques de la base au format ImportBank (réponses incluses) pour le build « autonome » du front
 * (un seul fichier HTML partageable, sans serveur). Usage : npm run export:static -w server -- ../web/src/api/static-banks.json
 */
const db = openDb(loadConfig().DATABASE_PATH);
const out: ImportBank[] = db.select().from(banks).orderBy(asc(banks.name)).all().map(b => ({
  slug: b.slug, name: b.name, description: b.description ?? undefined,
  questions: db.select({ q: questions, topic: topics.name }).from(questions).innerJoin(topics, eq(topics.id, questions.topicId))
    .where(eq(questions.bankId, b.id)).orderBy(asc(questions.position)).all().map(({ q, topic }) => ({
      topic, type: q.type, level: q.level, text: q.text, instruction: q.instruction ?? undefined, tableMd: q.tableMd ?? undefined, explanation: q.explanation ?? undefined,
      choices: db.select().from(choices).where(eq(choices.questionId, q.id)).orderBy(asc(choices.position)).all().map(c => ({ label: c.label, correct: c.isCorrect })),
    })),
}));
const file = resolve(process.argv[2] ?? "../web/src/api/static-banks.json");
mkdirSync(dirname(file), { recursive: true });
writeFileSync(file, JSON.stringify(out));
console.log(`${out.length} banque(s), ${out.reduce((n, b) => n + b.questions.length, 0)} questions → ${file}`);
