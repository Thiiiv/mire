import { z } from "zod";
const Env = z.object({
  PORT: z.coerce.number().int().default(3000),
  HOST: z.string().default("0.0.0.0"),
  DATABASE_PATH: z.string().default("./data/mire.db"),
  // Une valeur vide (docker compose `${ADMIN_TOKEN:-}`) équivaut à « non défini ».
  ADMIN_TOKEN: z.preprocess(v => (v === "" ? undefined : v), z.string().min(16, "ADMIN_TOKEN : 16 caractères minimum").optional()),
  TRUST_PROXY: z.enum(["0", "1"]).default("0"),
  SEED_FILE: z.string().optional(),
  WEB_DIST: z.string().default("../web/dist"),
  AUTO_SEED: z.enum(["0", "1"]).default("1"),
});
export const loadConfig = (env: NodeJS.ProcessEnv = process.env) => Env.parse(env);
export type Config = z.infer<typeof Env>;
