#!/usr/bin/env node
/**
 * Porte de raccord d'une texture répétable.
 * Usage : node scripts/seamless-check.mjs <image> <dossier-sortie>
 * Écrit roll.png (couture ramenée au centre), mosaic.png (3×3) et edges.txt ; code 1 si h/v > 1,5 ou winH/winV > 30.
 * Prérequis : ImageMagick (`magick`). La mesure duplique web/src/gfx/seamless.ts (source de vérité testée).
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const WIN = 32, MAX_RATIO = 1.5, MAX_WIN = 30;

export function edgeRatios(gray, w, h) {
  const at = (x, y) => gray[y * w + x];
  const seam = (n, a, b) => {
    const d = Array.from({ length: n }, (_, i) => Math.abs(a(i) - b(i)));
    let sum = 0, win = 0, worst = 0;
    d.forEach((v, i) => { sum += v; win += v; if (i >= WIN) win -= d[i - WIN]; if (i >= WIN - 1) worst = Math.max(worst, win / WIN); });
    return { mean: sum / n, worst: n >= WIN ? worst : sum / n };
  };
  let nh = 0, nv = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w - 1; x++) nh += Math.abs(at(x, y) - at(x + 1, y));
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w; x++) nv += Math.abs(at(x, y) - at(x, y + 1));
  const sh = seam(h, y => at(w - 1, y), y => at(0, y)), sv = seam(w, x => at(x, h - 1), x => at(x, 0));
  return { h: sh.mean / (nh / ((w - 1) * h) || 1), v: sv.mean / (nv / (w * (h - 1)) || 1), winH: sh.worst, winV: sv.worst };
}

/** Mesure un fichier image (tout format lisible par magick) ; ne retient que le gris 8 bits. */
export function measureFile(file) {
  const [w, h] = execFileSync("magick", ["identify", "-format", "%w %h", `${file}[0]`]).toString().trim().split(" ").map(Number);
  const gray = execFileSync("magick", [`${file}[0]`, "-colorspace", "Gray", "-depth", "8", "gray:-"], { maxBuffer: 1 << 28 });
  const r = edgeRatios(gray, w, h);
  return { w, h, ratioH: r.h, ratioV: r.v, winH: r.winH, winV: r.winV, ok: r.h <= MAX_RATIO && r.v <= MAX_RATIO && r.winH <= MAX_WIN && r.winV <= MAX_WIN };
}

export function seamReport(file, outDir) {
  mkdirSync(outDir, { recursive: true });
  const m = measureFile(file);
  execFileSync("magick", [file, "-roll", `+${m.w >> 1}+${m.h >> 1}`, resolve(outDir, "roll.png")]);
  execFileSync("magick", [file, "-resize", "512x512", "-write", "mpr:t", "+delete", "-size", "1536x1536", "tile:mpr:t", resolve(outDir, "mosaic.png")]);
  const f = x => x.toFixed(2);
  const line = `${m.w}x${m.h} ratioH ${f(m.ratioH)} ratioV ${f(m.ratioV)} winH ${f(m.winH)} winV ${f(m.winV)} : ${m.ok ? "ok" : "ECHEC"}`;
  writeFileSync(resolve(outDir, "edges.txt"), line + "\n");
  return { ...m, line };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [file, out] = process.argv.slice(2);
  if (!file || !out) { console.error("Usage : node scripts/seamless-check.mjs <image> <dossier-sortie>"); process.exit(2); }
  const r = seamReport(file, out);
  console.log(r.line);
  console.log(`Regarder ${resolve(out, "roll.png")} et ${resolve(out, "mosaic.png")} avant d'intégrer.`);
  process.exit(r.ok ? 0 : 1);
}
