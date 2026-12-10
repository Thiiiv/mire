/**
 * Banc de profilage : joue chaque combinaison thème × mode × qualité dans une iframe (le vrai jeu, vrai chemin de code),
 * laisse tourner N secondes et relève coût JS par image, renderer.info, lumières, mémoire de textures, temps de construction.
 * Les FPS bruts d'un Chrome sans GPU ne sont PAS représentatifs : on juge les grandeurs indépendantes du GPU.
 * Dev uniquement : ce fichier n'est référencé par aucun point d'entrée du build.
 */
type Q = "low" | "high";
interface Row { theme: string; mode: string; quality: Q; frames: number; fps: number; msAvg: number; msP95: number; msP99: number; updAvg: number; calls: number; tris: number; geos: number; texs: number; progs: number; lights: number; texMB: number; allocKBperFrame: number; worldBuildMs: number; roundBuildMs: number }
const q = new URLSearchParams(location.search);
const SECS = Number(q.get("secs") ?? 6);
const THEMES = ["horror", "cartoon"], MODES = ["arena", "maze", "timed"], QS: Q[] = ["high", "low"];
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const pct = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0; };
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

async function runCombo(theme: string, mode: string, quality: Q): Promise<Row> {
  localStorage.setItem("mire:theme", theme);
  localStorage.setItem("mire:settings", JSON.stringify({ mode, count: 10, lives: 5 }));
  const f = document.createElement("iframe");
  const [w, h] = quality === "high" ? [1280, 720] : [390, 844];
  f.style.cssText = `width:${w}px;height:${h}px`;
  f.src = `/?q=${quality}`;
  document.body.append(f);
  await new Promise(r => f.addEventListener("load", r, { once: true }));
  const W = f.contentWindow as unknown as Window & { __arena: any; __perfBuild: number; __perf?: any };
  for (let i = 0; i < 100 && !(W.document.querySelector("#menu .menu__foot > .btn--primary") as HTMLButtonElement | null)?.matches(":not(:disabled)"); i++) await sleep(100);
  const worldBuildMs = W.__perfBuild;
  (W.document.querySelector("#menu .menu__foot > .btn--primary") as HTMLButtonElement).click();
  for (let i = 0; i < 100 && W.__arena.phase() !== "ask"; i++) await sleep(100);
  W.__arena.unlock();
  const t0 = performance.now(); W.__arena.goto(0); const roundBuildMs = performance.now() - t0;
  await sleep(1500);
  W.__perf = { frame: [], update: [], heap: [] };
  const end = performance.now() + SECS * 1000, start = performance.now();
  while (performance.now() < end) { W.__arena.teleport(0, 12, Math.sin((performance.now() - start) / 1500) * 0.8); await sleep(16); }
  const p = W.__perf as { frame: number[]; update: number[]; heap: number[] };
  W.__perf = undefined;
  const info = W.__arena.perfInfo();
  let alloc = 0; for (let i = 1; i < p.heap.length; i++) if (p.heap[i]! > p.heap[i - 1]!) alloc += p.heap[i]! - p.heap[i - 1]!;
  const row: Row = {
    theme, mode: W.__arena.mode() as string, quality, frames: p.frame.length, fps: +(p.frame.length / SECS).toFixed(1), msAvg: +avg(p.frame).toFixed(2), msP95: +pct(p.frame, 0.95).toFixed(2), msP99: +pct(p.frame, 0.99).toFixed(2),
    updAvg: +avg(p.update).toFixed(2), calls: info.calls, tris: info.triangles, geos: info.geometries, texs: info.textures, progs: info.programs, lights: info.lights, texMB: info.texMB,
    allocKBperFrame: +(alloc / 1024 / Math.max(1, p.frame.length)).toFixed(2), worldBuildMs: +worldBuildMs.toFixed(0), roundBuildMs: +roundBuildMs.toFixed(0),
  };
  f.remove();
  return row;
}

async function main() {
  const only = q.get("only")?.split(":");
  const rows: Row[] = [];
  for (const t of THEMES) for (const m of MODES) for (const ql of QS) {
    if (only && (only[0] !== t || only[1] !== m || only[2] !== ql)) continue;
    rows.push(await runCombo(t, m, ql));
    (window as any).__perfResults = rows;
    document.getElementById("out")!.textContent = rows.map(r => JSON.stringify(r)).join("\n");
  }
  (window as any).__perfDone = true;
}
void main();
