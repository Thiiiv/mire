import type { Theme } from "../types";
import "./theme.css";
import { CANVAS_FONT, paintHorrorTarget, paintHorrorValidate } from "./paint";
import { HORROR_MAZE } from "./maze";
import { createHorrorSfx } from "./sfx";
import { createHorrorWeapon } from "./weapon";
import { buildHorrorWorld } from "./world";

/** Thème Horreur : manoir hanté de nuit, équipement d'enquêteur (voir docs/ARCHITECTURE.md §6). */
export const horror: Theme = {
  id: "horror",
  name: "Horreur",
  description: "Manoir hanté de nuit : lampe torche, brouillard, bougies et carnet de preuves.",
  fontsHref: "https://fonts.googleapis.com/css2?family=Special+Elite&family=Creepster&family=Reenie+Beanie&display=swap",
  canvasFont: CANVAS_FONT,
  logo: "brand/logo-horreur.png",
  labels: {
    title: "MIRE", tagline: "Enquête de nuit au manoir. Réponds juste, ou la nuit t'avalera.", play: "Ouvrir le dossier",
    lives: "Santé mentale", score: "Preuves", streak: "Sang-froid", remaining: "À élucider",
    correct: "Preuve validée. L'esprit se calme…", wrong: "Fausse piste… quelque chose se rapproche.",
    win: "Enquête bouclée : tu as survécu à la nuit.", lose: "Santé mentale épuisée. Le manoir t'a gardé.",
    retry: "Retourner enquêter", backToMenu: "Quitter les lieux", pause: "Souffle coupé : pause", resume: "Reprendre l'enquête",
  },
  particleColors: [0xff3b2a, 0xff9a3c, 0x9affc0, 0xcfc7b0],
  tracerColor: 0xffc46b,
  buildWorld: buildHorrorWorld,
  createWeapon: createHorrorWeapon,
  paintTarget: paintHorrorTarget,
  paintValidate: paintHorrorValidate,
  panelRim: { color: 0x2a2017, grow: -0.02, depth: 0.22 }, // planche de bois = fond peint : le panneau devient un bloc épais, sans cadre qui déborde
  maze: HORROR_MAZE,
  createSfx: createHorrorSfx,
};
