import type { MazeFx, MazeFxCtx } from "../types";
import { flareGain } from "../combo";
import { createHorrorFx } from "./fx";
import { blackoutK, torchK, torchLevel } from "./flicker";

const BLACKOUT_LEN = 1.3;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** Réactions du Labyrinthe Horreur : tension (vignette, torche), blackout sur mauvaise réponse, éclat sur bonne réponse. Aucune lumière ni objet 3D ajouté. */
export function createHorrorMazeFx(
  ctx: MazeFxCtx,
  opts: { rng?: () => number; flicker?: (t: number, tm: number) => number } = {},
): MazeFx {
  const rng = opts.rng ?? Math.random, flicker = opts.flicker ?? torchK;
  const fx = createHorrorFx(ctx.reduced());
  const { torch, hemi, ceilLight } = ctx;
  const torchBase = torch?.intensity ?? 0, hemiBase = hemi.intensity, ceilBase = ceilLight?.intensity ?? 0;
  let tension = 0, target = 0, snapped = false, relief = 0, blackout = 0, flare = 0, gain = 1, dip = 0, nextDip = 3 + rng() * 4;

  const restore = () => { if (torch) torch.intensity = torchBase; hemi.intensity = hemiBase; if (ceilLight) ceilLight.intensity = ceilBase; };

  return {
    setTension(t) {
      target = clamp01(t);
      // un round est reconstruit à chaque question : sans cela la vignette repartirait de zéro
      if (!snapped) { snapped = true; tension = target; fx.setTension(tension); }
    },
    onAnswer(correct, streak) {
      if (correct) { flare = 1; gain = flareGain(streak); relief = Math.min(0.5, relief + 0.3); }
      else { blackout = BLACKOUT_LEN; fx.bleed(); }
    },
    update(dt, t) {
      const reduced = ctx.reduced();
      tension += (target - tension) * Math.min(1, dt * 1.4);
      fx.setTension(tension);
      relief = Math.max(0, relief - dt * 0.05); flare = Math.max(0, flare - dt * 0.8);
      const tm = Math.max(0, tension - relief);

      let k = reduced ? 1 : flicker(t, tm);
      if (!reduced) {
        nextDip -= dt;
        if (tm > 0.35 && nextDip <= 0 && dip <= 0) { dip = 0.45; nextDip = (7 - 4.5 * tm) + rng() * 5; }
      }
      if (dip > 0) { dip -= dt; k *= 1 - 0.55 * Math.sin(Math.PI * (1 - dip / 0.45)); }
      let kb = 1;
      if (blackout > 0) {
        blackout = Math.max(0, blackout - dt);
        kb = blackoutK(1 - blackout / BLACKOUT_LEN, reduced); k *= kb;
      }
      if (torch) torch.intensity = torchBase * torchLevel(k, tm, flare, gain);
      hemi.intensity = hemiBase * (0.3 + 0.7 * kb) * (1 - 0.1 * tm);
      if (ceilLight) ceilLight.intensity = ceilBase * kb;
    },
    dispose() { fx.dispose(); restore(); },
    debug: () => ({
      tension, blackout, torch: torch?.intensity ?? null, hemi: hemi.intensity,
      hFxLayers: document.querySelectorAll(".h-fx").length,
    }),
  };
}
