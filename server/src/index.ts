import { count } from "drizzle-orm";
import { buildApp } from "./app";
import { loadConfig } from "./config";
import { openDb } from "./db/client";
import { banks } from "./db/schema";
import { seedFromLegacy } from "./db/seed";

const cfg = loadConfig();
const db = openDb(cfg.DATABASE_PATH);
if (cfg.AUTO_SEED === "1" && db.select({ n: count() }).from(banks).get()?.n === 0) {
  try { console.log("Base vide : seed", seedFromLegacy(db, cfg.SEED_FILE)); } catch (e) { console.error("ÉCHEC du seed :", (e as Error).message); }
}
const app = await buildApp(db, cfg, { logger: true });
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => { void app.close().then(() => { db.$client.close(); process.exit(0); }); });
await app.listen({ port: cfg.PORT, host: cfg.HOST });
