import type { Theme } from "../types";
import { CANVAS_FONT, paintCartoonTarget, paintCartoonValidate } from "./paint";
import { CARTOON_MAZE } from "./maze";
import { createCartoonSfx } from "./sfx";
import { createCartoonWeapon } from "./weapon";
import { buildCartoonWorld } from "./world";
import "./theme.css";

/** Thème « Cartoon pastel » : île low-poly lumineuse, cel-shading, HUD battle-royale en pastel. */
export const cartoon: Theme = {
  id: "cartoon",
  name: "Cartoon pastel",
  description: "Île flottante lumineuse, couleurs pastel, ambiance battle royale rigolote.",
  // Police variable (400-700) : un seul fichier, le moteur peut donc la précharger pour les canvas.
  fontsHref: "https://fonts.googleapis.com/css2?family=Fredoka:wght@400..700&family=Lilita+One&display=swap",
  canvasFont: CANVAS_FONT,
  logo: "brand/logo-cartoon.png",
  labels: {
    title: "MIRE", tagline: "Atterris, vise juste et décroche la couronne !", play: "C'est parti !",
    lives: "Santé", score: "Butin", streak: "Combo", remaining: "Restantes",
    correct: "Bien joué, champion !", wrong: "Oups, raté !",
    win: "Victoire ! Couronne dorée !", lose: "Éliminé... Retente ta chance !", retry: "Rejouer", backToMenu: "Retour au lobby",
    pause: "Pause", resume: "Reprendre",
  },
  particleColors: [0xfff0a0, 0xffc9a8, 0xcdb8ff, 0xa8d8ff, 0x9be3c4, 0xff9a9a],
  tracerColor: 0xffffff,
  buildWorld: buildCartoonWorld,
  createWeapon: createCartoonWeapon,
  paintTarget: paintCartoonTarget,
  paintValidate: paintCartoonValidate,
  panelRim: { color: 0x2b2d5b, grow: -0.2, depth: 0.32 }, // même indigo que le contour peint : la carte a une vraie épaisseur
  maze: CARTOON_MAZE,
  createSfx: createCartoonSfx,
};
