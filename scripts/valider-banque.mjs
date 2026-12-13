#!/usr/bin/env node
// Validateur propre aux banques SI (exige `level`, donc échouerait sur une banque non classée comme la culture générale).
// Usage : npx tsx scripts/valider-banque.mjs banks/*.json
import { readFileSync } from "node:fs";
import { ImportBank, MAX_CHOICES } from "../shared/src/index.ts";

let ko = 0;
let totalSansNiveau = 0;

for (const f of process.argv.slice(2)) {
  const r = ImportBank.safeParse(JSON.parse(readFileSync(f, "utf8")));
  if (!r.success) {
    ko++;
    console.log("KO", f, JSON.stringify(r.error.issues.slice(0, 5)));
    continue;
  }

  const questions = r.data.questions;
  const sansNiveau = questions.filter(q => !q.level).length;
  const tropDeBonnes = questions
    .map((q, idx) => (q.choices.filter(c => c.correct).length > MAX_CHOICES ? idx : -1))
    .filter(idx => idx !== -1);

  if (sansNiveau > 0) {
    ko++;
    totalSansNiveau += sansNiveau;
    console.log(`KO ${f} : ${sansNiveau} questions sans niveau`);
  }
  if (tropDeBonnes.length > 0) {
    ko++;
    console.log(`KO ${f} : ${tropDeBonnes.length} questions avec plus de ${MAX_CHOICES} bonnes réponses (index : ${tropDeBonnes.join(", ")})`);
  }

  if (sansNiveau === 0 && tropDeBonnes.length === 0) {
    const types = {};
    const niveaux = {};
    for (const q of questions) {
      types[q.type] = (types[q.type] ?? 0) + 1;
      niveaux[q.level] = (niveaux[q.level] ?? 0) + 1;
    }
    console.log("OK", f, questions.length, "questions", JSON.stringify(types), JSON.stringify(niveaux));
  }
}

if (totalSansNiveau > 0) {
  console.log(`Total : ${totalSansNiveau} questions sans niveau`);
}

process.exit(ko > 0 ? 1 : 0);
