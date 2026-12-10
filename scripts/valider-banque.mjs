#!/usr/bin/env node
// Valide un ou plusieurs JSON de banque au format ImportBank. Usage : node scripts/valider-banque.mjs banks/*.json
import { readFileSync } from "node:fs";
import { ImportBank } from "../shared/src/index.ts";
let ko = 0;
for (const f of process.argv.slice(2)) {
  const r = ImportBank.safeParse(JSON.parse(readFileSync(f, "utf8")));
  if (r.success) { const t = {}; r.data.questions.forEach(q => t[q.type] = (t[q.type] ?? 0) + 1); console.log("OK", f, r.data.questions.length, "questions", JSON.stringify(t)); }
  else { ko++; console.log("KO", f, JSON.stringify(r.error.issues.slice(0, 5))); }
}
process.exit(ko ? 1 : 0);
