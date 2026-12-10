import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as schema from "./schema";

export type Db = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

/** Ouvre la base (":memory:" pour les tests), active WAL + clés étrangères, applique les migrations. */
export function openDb(path: string): Db {
  if (path !== ":memory:") mkdirSync(dirname(resolve(path)), { recursive: true });
  const sqlite = new Database(path);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  const db = drizzle(sqlite, { schema }) as Db;
  const here = dirname(fileURLToPath(import.meta.url));
  const folder = [resolve(here, "../../drizzle"), resolve(here, "../drizzle")].find(p => existsSync(p));
  if (!folder) throw new Error("dossier de migrations introuvable (npm run db:generate)");
  migrate(db, { migrationsFolder: folder });
  return db;
}
