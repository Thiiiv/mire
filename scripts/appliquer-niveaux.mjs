import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const SLUGS = ["si-administration", "si-securite"];
const RULES_APPROFONDI = new Set(["L5", "A1", "A2", "A3", "A4", "A5"]);
const RULES_ESSENTIEL = new Set(["E1", "E2", "E3", "E4", "E5", "E6"]);
const RULES_LIMITE = new Set(["A2", "A4", "A5", "X"]);
const VALID_LEVELS = new Set(["essentiel", "approfondi"]);

function sha256Prefix(text) {
  return createHash("sha256").update(text, "utf8").digest("hex").slice(0, 8);
}

function effectiveLevel(dec) {
  return dec.arbitrage ?? dec.level;
}

function insertLevelAfterType(question, level) {
  const out = {};
  let inserted = false;
  for (const [k, v] of Object.entries(question)) {
    if (k === "level") continue;
    out[k] = v;
    if (k === "type") {
      out.level = level;
      inserted = true;
    }
  }
  if (!inserted) out.level = level;
  return out;
}

function topicFamily(topic) {
  const colonIdx = topic.indexOf(":");
  const prefix = (colonIdx >= 0 ? topic.slice(0, colonIdx) : topic).trim();
  const firstWord = prefix.split(/\s+/)[0] ?? prefix;
  return { prefix, firstWord };
}

function checkRuleConsistency(slug, dec, errors) {
  if (dec.arbitrage !== undefined) {
    if (!VALID_LEVELS.has(dec.arbitrage)) {
      errors.push(`${slug}#${dec.i}: arbitrage invalide "${dec.arbitrage}"`);
    }
    return;
  }
  if (typeof dec.limite !== "boolean") {
    errors.push(`${slug}#${dec.i}: champ limite manquant ou non booléen`);
    return;
  }
  if (dec.limite === false) {
    if (RULES_APPROFONDI.has(dec.regle) && dec.level === "approfondi") return;
    if (RULES_ESSENTIEL.has(dec.regle) && dec.level === "essentiel") return;
    errors.push(
      `${slug}#${dec.i}: incohérence limite=false, regle=${dec.regle}, level=${dec.level}`,
    );
  } else {
    if (dec.regle === "L5") {
      errors.push(`${slug}#${dec.i}: L5 interdit avec limite=true`);
      return;
    }
    if (RULES_LIMITE.has(dec.regle) && dec.level === "approfondi") return;
    errors.push(
      `${slug}#${dec.i}: incohérence limite=true, regle=${dec.regle}, level=${dec.level}`,
    );
  }
}

function main() {
  const verifyOnly = process.argv.includes("--verifier");
  const root = resolve(import.meta.dirname, "..");
  const errors = [];
  const loaded = [];
  const byText = new Map();
  const familiesByPrefix = new Map();
  const familiesByFirstWord = new Map();

  for (const slug of SLUGS) {
    const bankPath = resolve(root, "banks", `${slug}.json`);
    const decPath = resolve(root, "docs", "niveaux", `${slug}.json`);
    const bank = JSON.parse(readFileSync(bankPath, "utf8"));
    const decisions = JSON.parse(readFileSync(decPath, "utf8"));
    const n = bank.questions.length;

    if (!Array.isArray(decisions)) {
      errors.push(`${slug}: docs/niveaux/${slug}.json doit être un tableau`);
      continue;
    }

    const seen = new Map();
    for (const dec of decisions) {
      if (!Number.isInteger(dec.i) || dec.i < 0 || dec.i >= n) {
        errors.push(`${slug}: index hors bornes ${dec.i} (0..${n - 1})`);
        continue;
      }
      if (seen.has(dec.i)) {
        errors.push(`${slug}: index en double ${dec.i}`);
        continue;
      }
      seen.set(dec.i, dec);

      const q = bank.questions[dec.i];
      const expectedH = sha256Prefix(q.text);
      if (dec.h !== expectedH) {
        errors.push(`${slug}#${dec.i}: h=${dec.h} != ${expectedH}`);
      }

      checkRuleConsistency(slug, dec, errors);

      if (!verifyOnly && dec.limite === true && !dec.arbitrage) {
        errors.push(`${slug}#${dec.i}: limite=true sans arbitrage`);
      }

      const eff = effectiveLevel(dec);
      if (!VALID_LEVELS.has(eff)) {
        errors.push(`${slug}#${dec.i}: niveau effectif invalide "${eff}"`);
      }

      const prev = byText.get(q.text);
      if (prev && prev.eff !== eff) {
        errors.push(
          `Énoncé identique avec niveaux différents : ${prev.ref} (${prev.eff}) vs ${slug}#${dec.i} (${eff})`,
        );
      } else if (!prev) {
        byText.set(q.text, { ref: `${slug}#${dec.i}`, eff });
      }

      const { prefix, firstWord } = topicFamily(q.topic);
      for (const [map, key] of [
        [familiesByPrefix, prefix],
        [familiesByFirstWord, firstWord],
      ]) {
        let entry = map.get(key);
        if (!entry) {
          entry = new Set();
          map.set(key, entry);
        }
        entry.add(eff);
      }
    }

    for (let i = 0; i < n; i++) {
      if (!seen.has(i)) {
        errors.push(`${slug}: index manquant ${i}`);
      }
    }

    loaded.push({ slug, bankPath, bank, seen });
  }

  const mixedPrefixes = [...familiesByPrefix.entries()]
    .filter(([, levels]) => levels.size > 1)
    .map(([k]) => k)
    .sort();
  const mixedFirstWords = [...familiesByFirstWord.entries()]
    .filter(([, levels]) => levels.size > 1)
    .map(([k]) => k)
    .sort();

  console.log(
    `Familles à niveaux mêlés (préfixe avant « : », ${mixedPrefixes.length}) : ${mixedPrefixes.join(", ") || "aucune"}`,
  );
  console.log(
    `Familles à niveaux mêlés (premier mot, ${mixedFirstWords.length}) : ${mixedFirstWords.join(", ") || "aucune"}`,
  );

  for (const { slug, bank, seen } of loaded) {
    const total = bank.questions.length;
    let ess = 0;
    for (let i = 0; i < total; i++) {
      const dec = seen.get(i);
      if (dec && effectiveLevel(dec) === "essentiel") ess++;
    }
    const pct = total > 0 ? ((ess / total) * 100).toFixed(1) : "0.0";
    console.log(`${slug} : ${ess} / ${total} essentielles (${pct} %)`);
    if (ess < 20) {
      errors.push(`${slug}: moins de 20 essentielles (${ess})`);
    } else if (ess <= 30) {
      console.warn(`ALERTE ${slug} : ${ess} essentielles (<= 30)`);
    }
  }

  if (errors.length > 0) {
    console.error(`\nÉCHEC (${errors.length} erreur(s)) :`);
    for (const e of errors) console.error(`- ${e}`);
    process.exit(1);
  }

  if (verifyOnly) {
    console.log("\nVérification OK.");
    return;
  }

  for (const { slug, bankPath, bank, seen } of loaded) {
    bank.questions = bank.questions.map((q, i) =>
      insertLevelAfterType(q, effectiveLevel(seen.get(i))),
    );
    writeFileSync(bankPath, JSON.stringify(bank, null, 1), "utf8");
    console.log(`Écrit : banks/${slug}.json`);
  }
}

main();
