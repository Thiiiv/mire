import { viteSingleFile } from "vite-plugin-singlefile";
import { defineConfig } from "vitest/config";

// `vite build --mode static` : un seul fichier HTML autonome (JS/CSS inline, banques embarquées), voir src/api/client.ts.
export default defineConfig(({ mode }) => ({
  // Chemins relatifs : le site peut être servi sous un sous-chemin (GitHub Pages : /mire/).
  base: "./",
  plugins: mode === "static" ? [viteSingleFile()] : [],
  server: { port: 5173, proxy: { "/api": "http://localhost:3000" } },
  build: mode === "static"
    ? { outDir: "dist-static", sourcemap: false, chunkSizeWarningLimit: 4000 }
    : {
      outDir: "dist", sourcemap: true, chunkSizeWarningLimit: 900,
      // three (≈ 80 % du JS) change rarement : chunk séparé = mis en cache entre deux déploiements de l'application.
      rollupOptions: { output: { manualChunks: (id: string) => (id.includes("/node_modules/three/") ? "three" : undefined) } },
    },
  test: { environment: "jsdom" },
}));
