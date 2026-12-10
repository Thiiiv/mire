import { runInNewContext } from "node:vm";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ImportBank, type ImportQuestion } from "@mire/shared";
import type { Db } from "./client";
import { importBank } from "./import";

interface LegacyQ { theme: string; question: string; options?: string[]; correct?: number[]; multi?: boolean; explanation?: string; table?: string; instruction?: string; numeric?: boolean; answer?: number; tol?: number }

const rng = (seed: number) => { let s = (seed >>> 0) || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; };
const fmt = (v: number, dec: number) => v.toFixed(dec).replace(".", ",");

/** Nombre de décimales attendu : lu dans la consigne (« centième », « 0,0001 près »), sinon celui de la réponse. */
export function decimalsOf(answer: number, instruction?: string): number {
  const own = String(answer).includes(".") ? String(answer).split(".")[1]!.length : 0, t = (instruction ?? "").toLowerCase();
  if (/dixième/.test(t)) return Math.max(1, own);
  if (/centième/.test(t)) return Math.max(2, own);
  const m = t.match(/0,(0*)1\s*près/);
  return m ? Math.max(m[1]!.length + 1, own) : own;
}

/** 3 leurres plausibles, déterministes, sans doublon ; jamais négatifs si la réponse ne l'est pas ; ≤ 1 si la réponse est une probabilité (≤ 1, ≥ 2 décimales). */
export function numericChoices(answer: number, seed: number, dec = decimalsOf(answer)): { label: string; correct: boolean }[] {
  const step = 10 ** -dec, r = rng(seed);
  const cand = [answer + step, answer - step, answer + 2 * step, answer - 2 * step, answer * 2, answer / 2, answer + 10 * step, answer - 10 * step, answer * 1.5]
    .map(v => ({ v, k: r() })).sort((a, b) => a.k - b.k).map(x => x.v);
  const seen = new Set([answer.toFixed(dec)]), decoys: number[] = [];
  for (const c of cand) {
    const k = c.toFixed(dec);
    if (seen.has(k) || (answer >= 0 && c < 0) || (answer >= 0 && answer <= 1 && c > 1 && dec >= 2)) continue;
    seen.add(k); decoys.push(c); if (decoys.length === 3) break;
  }
  const all = [{ label: fmt(answer, dec), correct: true }, ...decoys.map(d => ({ label: fmt(d, dec), correct: false }))];
  return all.map(c => ({ c, k: r() })).sort((a, b) => a.k - b.k).map(x => x.c);
}

export function convertLegacy(qs: LegacyQ[]): ImportQuestion[] {
  return qs.map((q, i): ImportQuestion => {
    const base = { topic: q.theme, text: q.question.replace(/^VAGUE \d — /, ""), instruction: q.instruction, tableMd: q.table, explanation: q.explanation };
    if (q.numeric && typeof q.answer === "number") {
      const dec = decimalsOf(q.answer, q.instruction);
      return { ...base, type: "numeric", choices: numericChoices(q.answer, i + 1, dec), numeric: { answer: q.answer, tolerance: q.tol ?? 0, decimals: dec } };
    }
    const good = new Set(q.correct ?? []);
    return { ...base, type: q.multi ? "multi" : "single", choices: (q.options ?? []).map((label, k) => ({ label, correct: good.has(k) })) };
  });
}

/** Lit le prototype historique (fps/questions.js → window.BANKS) et l'importe comme banque « culture-generale ». */
export function seedFromLegacy(db: Db, file = resolve(process.cwd(), "seed/questions.js")) {
  const ctx: { window: { BANKS?: { id?: string; name: string; questions: LegacyQ[] }[] } } = { window: {} };
  runInNewContext(readFileSync(file, "utf8"), ctx);
  const legacy = ctx.window.BANKS?.[0]; if (!legacy) throw new Error("window.BANKS introuvable dans " + file);
  const bank = ImportBank.parse({ slug: (legacy as { id?: string }).id ?? "culture-generale", name: legacy.name, description: "Géographie, histoire, sciences, arts, sport, cinéma, mythologie…", questions: convertLegacy(legacy.questions) });
  return importBank(db, bank);
}

if (process.argv[1] && /seed\.(ts|js)$/.test(process.argv[1])) {
  const { openDb } = await import("./client"), { loadConfig } = await import("../config");
  console.log(seedFromLegacy(openDb(loadConfig().DATABASE_PATH)));
}
