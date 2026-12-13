import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

function main() {
  const root = resolve(import.meta.dirname, "..");
  const banksDir = resolve(root, "banks");
  const staticPath = resolve(root, "web", "src", "api", "static-banks.json");

  const bySlug = new Map();
  for (const file of readdirSync(banksDir)) {
    if (!file.endsWith(".json")) continue;
    const bank = JSON.parse(readFileSync(resolve(banksDir, file), "utf8"));
    bySlug.set(bank.slug, bank);
  }

  const prevRaw = readFileSync(staticPath, "utf8");
  const prevBytes = Buffer.byteLength(prevRaw, "utf8");
  const all = JSON.parse(prevRaw);

  const updated = all.map((b) => (bySlug.has(b.slug) ? bySlug.get(b.slug) : b));
  const nextRaw = JSON.stringify(updated);
  const nextBytes = Buffer.byteLength(nextRaw, "utf8");

  writeFileSync(staticPath, nextRaw, "utf8");

  const diff = nextBytes - prevBytes;
  const sign = diff >= 0 ? "+" : "";
  console.log(
    `static-banks.json : ${prevBytes} -> ${nextBytes} octets (${sign}${diff} o)`,
  );
}

main();
