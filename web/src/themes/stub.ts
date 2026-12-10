import * as THREE from "three";
import { fitText } from "../engine/fitText";
import type { Theme, ThemeId } from "./types";

/** Thème de secours minimal : sert de base au développement avant les vrais thèmes. À ne pas livrer en prod. */
export function createStubTheme(id: ThemeId, name: string): Theme {
  const COLORS = { normal: "#3b4252", selected: "#c9a227", correct: "#2e8b57", wrong: "#a33", dim: "#22252d" } as const;
  return {
    id, name, description: "Thème provisoire", fontsHref: "", canvasFont: "system-ui, sans-serif",
    labels: { title: "MIRE", tagline: "Quiz FPS", play: "Jouer", lives: "Vies", score: "Score", streak: "Série", remaining: "Reste", correct: "Bonne réponse !", wrong: "Mauvaise réponse", win: "Terminé !", lose: "Perdu", retry: "Rejouer", backToMenu: "Menu", pause: "Pause", resume: "Reprendre" },
    particleColors: [0xffffff], tracerColor: 0xffffff,
    buildWorld({ scene, halfSize }) {
      scene.background = new THREE.Color(0x202530);
      const hemi = new THREE.HemisphereLight(0xffffff, 0x445566, 1.5);
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(halfSize * 2, halfSize * 2).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x333a46 }));
      scene.add(hemi, floor);
      return { update() {}, dispose() { scene.remove(hemi, floor); floor.geometry.dispose(); (floor.material as THREE.Material).dispose(); } };
    },
    createWeapon(camera) {
      const root = new THREE.Mesh(new THREE.BoxGeometry(.1, .1, .5), new THREE.MeshBasicMaterial({ color: 0x888888 }));
      root.position.set(.25, -.2, -.5); camera.add(root);
      return { root, fire() {}, update() {}, dispose() { camera.remove(root); root.geometry.dispose(); (root.material as THREE.Material).dispose(); } };
    },
    paintTarget({ g, width, height, label, letter, state }) {
      g.clearRect(0, 0, width, height); g.fillStyle = COLORS[state]; g.fillRect(0, 0, width, height);
      g.fillStyle = "#fff"; g.textBaseline = "middle"; g.textAlign = "center"; g.font = `700 ${height * .25}px system-ui`; g.fillText(letter, height * .2, height / 2);
      const f = fitText(g, label, { maxW: width - height * .5, maxH: height * .8, fontFamily: "system-ui", minPx: 18, maxPx: height * .3 });
      f.lines.forEach((l, i) => g.fillText(l, height * .4 + (width - height * .4) / 2, height / 2 + (i - (f.lines.length - 1) / 2) * f.lineHeightPx));
    },
    paintValidate({ g, width, height, enabled }) {
      g.fillStyle = enabled ? "#2e8b57" : "#22252d"; g.fillRect(0, 0, width, height);
      g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `700 ${height * .4}px system-ui`; g.fillText("VALIDER", width / 2, height / 2);
    },
    maze: STUB_MAZE,
    createSfx() { const n = () => {}; return { shoot: n, hit: n, select: n, correct: n, wrong: n, ui: n, startAmbience: n, stopAmbience: n }; },
  };
}

/** Style de labyrinthe provisoire (à remplacer par chaque vrai thème). */
export const STUB_MAZE: import("./types").MazeStyle = {
  background: 0x202530, fog: { color: 0x202530, near: 6, far: 40 }, ambient: { sky: 0xffffff, ground: 0x445566, intensity: 1.2 },
  playerLight: null, doorFrameColor: 0x555555,
  paintWall(g, s) { g.fillStyle = "#4a5160"; g.fillRect(0, 0, s, s); g.strokeStyle = "#333"; g.strokeRect(0, 0, s, s); },
  paintFloor(g, s) { g.fillStyle = "#2f3541"; g.fillRect(0, 0, s, s); },
  paintDoor({ g, width, height, state }) { g.fillStyle = state === "open-good" ? "#2e8b57" : state === "open-bad" ? "#a33" : "#7a5a3a"; g.fillRect(0, 0, width, height); },
};
