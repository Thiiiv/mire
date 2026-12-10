#!/usr/bin/env node
/**
 * Génère le dossier d'export pour les camarades : ../export/Mire/{Mire.html, LISEZ-MOI.txt} + ../export/Mire.zip
 * Usage : npm run export   (depuis mire/)
 * - reconstruit le fichier autonome (npm run build:static -w web),
 * - embarque les polices des thèmes (Google Fonts, sous-ensemble « latin » en woff2, mis en cache dans scripts/.font-cache),
 * - écrit le mode d'emploi et l'archive zip.
 * Si les banques de questions ont changé : npm run seed puis npm run export:static -w server avant d'exporter.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(root, "../export"), pkgDir = resolve(outDir, "Mire"), cache = resolve(root, "scripts/.font-cache");
const FONT_CSS = [
  "https://fonts.googleapis.com/css2?family=Special+Elite&family=Creepster&family=Reenie+Beanie&display=swap",
  "https://fonts.googleapis.com/css2?family=Fredoka:wght@400..700&family=Lilita+One&display=swap",
];
// UA moderne : Google Fonts ne sert du woff2 qu'aux navigateurs récents.
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

async function cached(key, fetcher) {
  mkdirSync(cache, { recursive: true });
  const f = resolve(cache, key.replace(/[^a-z0-9]+/gi, "_"));
  if (existsSync(f)) return readFileSync(f);
  const buf = Buffer.from(await fetcher());
  writeFileSync(f, buf);
  return buf;
}
const get = async (url, asText) => {
  const r = await fetch(url, { headers: { "user-agent": UA } });
  if (!r.ok) throw new Error(`${url} → HTTP ${r.status}`);
  return asText ? r.text() : r.arrayBuffer();
};

async function embeddedFontCss() {
  let out = "";
  for (const cssUrl of FONT_CSS) {
    const css = (await cached(cssUrl, () => get(cssUrl, true))).toString("utf8");
    for (const m of css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*(@font-face\s*\{[^}]*\})/g)) {
      if (m[1] !== "latin") continue; // le français tient dans « latin » (accents, œ, «», …)
      const block = m[2], url = block.match(/url\((https:[^)]+)\)/)?.[1];
      if (!url) throw new Error("police sans URL : " + block);
      const data = (await cached(url, () => get(url, false))).toString("base64");
      out += block.replace(/src:[^;]+;/, `src: url(data:font/woff2;base64,${data}) format('woff2');`) + "\n";
    }
  }
  if (!out) throw new Error("aucune police récupérée");
  return out;
}

console.log("1/4 build du fichier autonome…");
execFileSync("npm", ["run", "build:static", "-w", "web"], { cwd: root, stdio: "inherit" });
console.log("2/4 polices…");
const fonts = await embeddedFontCss();
let html = readFileSync(resolve(root, "web/dist-static/index.html"), "utf8");
html = html.replace("</head>", () => `<style id="embedded-fonts">\n${fonts}</style>\n</head>`);
console.log("3/4 écriture de l'export…");
rmSync(pkgDir, { recursive: true, force: true });
mkdirSync(pkgDir, { recursive: true });
writeFileSync(resolve(pkgDir, "Mire.html"), html);
copyFileSync(resolve(root, "scripts/LISEZ-MOI.txt"), resolve(pkgDir, "LISEZ-MOI.txt"));
console.log("4/4 archive zip…");
rmSync(resolve(outDir, "Mire.zip"), { force: true });
try { execFileSync("zip", ["-qr", "Mire.zip", "Mire"], { cwd: outDir }); }
catch { execFileSync("python3", ["-c", "import shutil;shutil.make_archive('Mire','zip','.','Mire')"], { cwd: outDir }); }
console.log(`OK : ${pkgDir}/Mire.html (${(html.length / 1024).toFixed(0)} Ko) + ${outDir}/Mire.zip`);
