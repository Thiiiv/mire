import { defineConfig } from "tsup";
export default defineConfig({ entry: ["src/index.ts"], format: ["esm"], target: "node22", outDir: "dist", clean: true, noExternal: ["@mire/shared"], external: ["better-sqlite3"], sourcemap: true });
