import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { edgeRatios } from "./seamless";

const N = 256;
const sine = () => {
  const g = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) g[y * N + x] = Math.round(128 + 100 * Math.sin((2 * Math.PI * 3 * x) / N + 1) * Math.cos((2 * Math.PI * 2 * y) / N + 1));
  return g;
};

describe("seamless", () => {
  it("edgeRatios vaut ≈ 1 sur une image qui se raccorde (sinusoïde périodique)", () => {
    const r = edgeRatios(sine(), N, N);
    expect(r.h).toBeLessThan(1.5);
    expect(r.v).toBeLessThan(1.5);
  });

  it("edgeRatios dépasse 5 sur un dégradé non périodique", () => {
    const g = new Uint8Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) g[y * N + x] = Math.round(((x + y) / (2 * N - 2)) * 255);
    const r = edgeRatios(g, N, N);
    expect(r.h).toBeGreaterThan(5);
    expect(r.v).toBeGreaterThan(5);
  });

  it("edgeRatios détecte via winV une cassure locale de 3 % (bande inversée de 31 px sur le bord) : winV > 30", () => {
    const g = sine();
    for (let x = 0; x < 31; x++) g[x] = 255 - g[x]!; // ligne 0 : bande inversée
    expect(edgeRatios(g, N, N).winV).toBeGreaterThan(30);
  });

  it("edgeRatios ne dépasse pas winV 30 sur l'image seamless sans la bande", () => {
    const r = edgeRatios(sine(), N, N);
    expect(r.winV).toBeLessThanOrEqual(30);
    expect(r.winH).toBeLessThanOrEqual(30);
  });

  it("chaque .webp de public/textures respecte ratio ≤ 1,5, winH/winV ≤ 30 et mesure 1024×1024", () => {
    if (process.env.SKIP_TEXTURE_DECODE === "1") return;
    const dir = resolve(__dirname, "../../public/textures");
    const files = existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith(".webp")) : [];
    // Pas de skip silencieux : sans magick la barrière disparaîtrait (SKIP_TEXTURE_DECODE=1 pour l'accepter explicitement).
    execFileSync("magick", ["-version"]);
    for (const f of files) {
      const p = resolve(dir, f);
      expect(execFileSync("magick", ["identify", "-format", "%wx%h", p]).toString(), f).toBe("1024x1024");
      const gray = execFileSync("magick", [p, "-colorspace", "Gray", "-depth", "8", "gray:-"], { maxBuffer: 1 << 26 });
      const r = edgeRatios(new Uint8Array(gray), 1024, 1024);
      expect(r.h, `${f} ratioH`).toBeLessThanOrEqual(1.5);
      expect(r.v, `${f} ratioV`).toBeLessThanOrEqual(1.5);
      expect(r.winH, `${f} winH`).toBeLessThanOrEqual(30);
      expect(r.winV, `${f} winV`).toBeLessThanOrEqual(30);
    }
  });
});
