import type * as THREE from "three";

/**
 * CONTRAT DE THÈME. Le moteur (web/src/engine) ne connaît que cette interface.
 * Un thème = un monde 3D + une arme + la peinture des panneaux-réponses + des sons + un habillage CSS.
 */

export type ThemeId = "horror" | "cartoon";
export type TargetState = "normal" | "selected" | "correct" | "wrong" | "dim";

export interface PaintTargetArgs {
  g: CanvasRenderingContext2D;
  /** Taille du canvas en pixels (le moteur choisit un ratio selon la longueur du texte). */
  width: number;
  height: number;
  label: string;
  /** « A », « B »… */
  letter: string;
  state: TargetState;
}
export interface PaintValidateArgs { g: CanvasRenderingContext2D; width: number; height: number; enabled: boolean }

export interface WorldCtx {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Demi-côté de la zone jouable carrée (le joueur est borné à ±halfSize). */
  halfSize: number;
  reducedMotion: boolean;
  /** « low » : mobile / GPU faible → moins de lumières, d'instances, pas d'ombres. */
  quality: "low" | "high";
}
export interface WorldHandle {
  update(dt: number, elapsed: number): void;
  /** Tension du jeu, 0 (calme) → 1 (dernier point de vie). Le thème l'utilise pour monter l'angoisse / l'énergie. */
  setTension?(t: number): void;
  /** Événement de réponse : le monde peut réagir (apparition, confettis, flash de bougie…). */
  onAnswer?(correct: boolean, streak?: number): void;
  /** Doit retirer TOUT ce que buildWorld a ajouté à la scène et libérer géométries/matériaux/textures. */
  dispose(): void;
}
export interface WeaponHandle {
  /** Objet ajouté à la caméra par le thème lui-même (camera.add). */
  root: THREE.Object3D;
  fire(): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}
export interface Sfx {
  shoot(): void; hit(pan?: number): void; select(pan?: number): void; correct(streak?: number): void; wrong(): void; ui(): void;
  /** Pas du joueur, optionnel. */
  step?(): void;
  startAmbience(): void; stopAmbience(): void;
  /** Même échelle que WorldHandle.setTension : la musique/ambiance s'intensifie avec la tension. */
  setTension?(t: number): void;
  /** Volume maître 0..1 (le moteur le règle selon le curseur de volume du menu). */
  setVolume?(v: number): void;
}

export type DoorState = "closed" | "selected" | "open-good" | "open-bad" | "dim";
export interface PaintDoorArgs { g: CanvasRenderingContext2D; width: number; height: number; state: DoorState }

export interface MazeFxCtx {
  group: THREE.Group; camera: THREE.PerspectiveCamera;
  hemi: THREE.HemisphereLight; torch: THREE.PointLight | null; ceilLight: THREE.PointLight | null;
  high: boolean; reduced(): boolean;
}
export interface MazeFx {
  setTension(t: number): void;
  onAnswer(correct: boolean, streak: number): void;
  update(dt: number, elapsed: number): void;
  dispose(): void;
  /** Mesures pour `__arena.round()` (dev uniquement). */
  debug?(): Record<string, unknown>;
}

/**
 * Habillage du mode LABYRINTHE (le moteur construit la géométrie : salles, murs, portes ; le thème fournit l'apparence).
 * Les panneaux de texte au-dessus des portes réutilisent paintTarget.
 */
export interface MazeStyle {
  background: number;
  fog: { color: number; near: number; far: number };
  ambient: { sky: number; ground: number; intensity: number };
  /** Lumière portée par le joueur (torche) ou null. */
  playerLight: { color: number; intensity: number; distance: number } | null;
  /** Repli canvas de 512×512 px, répétable (mosaïque) : le moteur l'applique aux murs, sols, plafonds. */
  paintWall(g: CanvasRenderingContext2D, size: number): void;
  paintFloor(g: CanvasRenderingContext2D, size: number): void;
  paintCeiling?(g: CanvasRenderingContext2D, size: number): void;
  /** URL relative (« textures/x.webp », comme brand/ et news/) d'une image répétable 1024² qui remplace paintWall une fois chargée. */
  wallImage?: string;
  /** Mètres par répétition du mur (défaut 4). */
  wallTile?: number;
  /** Peint le battant d'une porte (sans texte), width×height pixels, selon l'état. */
  paintDoor(a: PaintDoorArgs): void;
  /** Couleur (hex) de l'encadrement des portes. */
  doorFrameColor: number;
  /** Décor optionnel posé dans chaque salle (moteur : `place` retourne la position monde d'un point de la salle). */
  decorateRoom?(room: THREE.Group, rng: () => number, size: { w: number; d: number; h: number }): void;
  /** Effets vivants du round (réactions, tension) : absent = aucun. */
  createFx?(ctx: MazeFxCtx): MazeFx;
}

/** Textes de l'interface qui changent de ton selon le thème. Tout en français. */
export interface ThemeLabels {
  title: string; tagline: string; play: string;
  lives: string; score: string; streak: string; remaining: string;
  correct: string; wrong: string;
  win: string; lose: string; retry: string; backToMenu: string;
  pause: string; resume: string;
}

/** Tranche d'un panneau libre de l'arène : `grow` < 0 la rentre sous la carte peinte (elle ne déborde plus en cadre). */
export interface PanelRim { color: number; grow: number; depth: number }

export interface Theme {
  id: ThemeId;
  name: string;
  description: string;
  /** URL Google Fonts (css2) chargée par le moteur à l'activation du thème. */
  fontsHref: string;
  /** Famille CSS à utiliser dans les canvas (doit correspondre à fontsHref). */
  canvasFont: string;
  labels: ThemeLabels;
  /** Logo du menu (chemin RELATIF : le site peut être servi sous un sous-chemin) ; absent = titre texte seul. */
  logo?: string;
  /** Couleurs (hex numériques) des particules d'impact et du tracer. */
  particleColors: number[];
  tracerColor: number;
  buildWorld(ctx: WorldCtx): WorldHandle;
  createWeapon(camera: THREE.PerspectiveCamera): WeaponHandle;
  /** Peint TOUT le panneau (fond, cadre, lettre, texte). Doit utiliser fitText : jamais de débordement. */
  paintTarget(a: PaintTargetArgs): void;
  paintValidate(a: PaintValidateArgs): void;
  /** Tranche des panneaux de l'arène ; défaut : cadre sombre de 0,3 m. */
  panelRim?: PanelRim;
  /** Apparence du mode labyrinthe. */
  maze: MazeStyle;
  createSfx(getAudio: () => AudioContext): Sfx;
}
