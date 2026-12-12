#!/usr/bin/env node
/**
 * Convertit une image source carrée répétable en WebP 1024² pour web/public/textures/<nom>.webp, sans casser le raccord.
 * Usage : node scripts/textures-webp.mjs <source.png> <nom-sortie> [--budget <octets>]   (défaut 150000)
 *         node scripts/textures-webp.mjs --selftest
 * Réduction « consciente du raccord » : la source est posée en mosaïque 3×3, réduite, puis on garde la tuile centrale
 * (les pixels de bord voient leurs voisins de l'autre côté). Ni recadrage, ni bord répliqué, ni -unsharp.
 * Qualité : premier palier de l'échelle dont la taille tient dans le budget ; sinon le dernier, avec un avertissement.
 * Porte de raccord (seamless-check.mjs) sur le WebP final : échec = code 1 et fichier supprimé.
 * Secours manuel, moins sûr pour le raccord : magick in.png -resize 1024x1024! -strip -define webp:method=6 -quality 80 out.webp
 * Prérequis : ImageMagick avec le delegate WebP (pas de cwebp, pas de paquet npm). Les sources restent hors dépôt.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { seamReport } from "./seamless-check.mjs";

const LADDER = [90, 86, 82, 78, 76, 74, 72, 70, 68, 66, 64];
const OUT = 1024;
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Premier palier dont `sizeAt(q) <= budget` ; sinon le dernier avec ok = false. */
export function pickQuality(sizeAt, budget, ladder) {
  for (const q of ladder) if (sizeAt(q) <= budget) return { q, ok: true };
  return { q: ladder[ladder.length - 1], ok: false };
}

function selftest() {
  const size = q => q * 1000;
  assert.deepEqual(pickQuality(size, 95000, [90, 80, 70]), { q: 90, ok: true }, "1er palier");
  assert.deepEqual(pickQuality(size, 70000, [90, 80, 70]), { q: 70, ok: true }, "dernier palier");
  assert.deepEqual(pickQuality(size, 10000, [90, 80, 70]), { q: 70, ok: false }, "budget jamais atteint");
  console.log("ok");
}

function convert(src, dest, q) {
  const [w, h] = execFileSync("magick", ["identify", "-format", "%w %h", `${src}[0]`]).toString().split(" ").map(Number);
  if (w !== h) throw new Error(`source non carrée (${w}x${h}) : le raccord ne peut pas être garanti`);
  execFileSync("magick", [
    src, "-colorspace", "sRGB", "-write", "mpr:t", "+delete",
    "-size", `${3 * w}x${3 * w}`, "tile:mpr:t",
    "-filter", "Lanczos", "-resize", `${3 * OUT}x${3 * OUT}`, "-crop", `${OUT}x${OUT}+${OUT}+${OUT}`, "+repage",
    "-strip", "-define", "webp:method=6", "-define", "webp:sns-strength=80", "-quality", String(q), dest,
  ]);
}

function main(args) {
  if (args[0] === "--selftest") return selftest();
  const bi = args.indexOf("--budget");
  const budget = bi >= 0 ? Number(args.splice(bi, 2)[1]) : 150000;
  const [src, name] = args;
  if (!src || !name || !(budget > 0) || name.includes("/")) {
    console.error("Usage : node scripts/textures-webp.mjs <source.png> <nom-sortie> [--budget <octets>] | --selftest");
    process.exit(2);
  }
  const dir = resolve(root, "web/public/textures");
  mkdirSync(dir, { recursive: true });
  const dest = resolve(dir, `${name}.webp`);
  const sizeAt = q => { convert(src, dest, q); return statSync(dest).size; };
  const { q, ok } = pickQuality(sizeAt, budget, LADDER);
  const bytes = sizeAt(q);
  if (!ok) console.warn(`AVERTISSEMENT : ${bytes} o > budget ${budget} o même à Q${q}`);
  const seam = seamReport(dest, mkdtempSync(resolve(tmpdir(), `seam-${name}-`)));
  console.log(`${dest} : Q${q}, ${bytes} o, ${seam.line}`);
  if (!seam.ok) { rmSync(dest); console.error("Raccord insuffisant : fichier supprimé."); process.exit(1); }
  const sha = createHash("sha256").update(readFileSync(src)).digest("hex");
  appendFileSync(resolve(dir, "SOURCES.txt"), `${name}.webp sha256(source)=${sha} Q=${q} taille=${bytes} budget=${budget} ${seam.line}\n`);
}

main(process.argv.slice(2));
