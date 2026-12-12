import * as THREE from "three";
import type { DoorState, MazeFx, MazeStyle, TargetState } from "../../themes/types";
import type { Aabb } from "../collision";
import { canvasSize } from "../layout";
import { mergeStatic } from "../../gfx/mergeStatic";
import { createTarget, paintTargetWith, type Target } from "../targets";
import {
  ALCOVE_END_GAP, ALCOVE_PEDESTAL, approachPoint, corridorOf, corridorRect, doorContact, DOOR_H, END_VIEW_DIST, generateRoom, mulberry32, NEXT_LABEL, PLAYER_R, roomBounds, wallOpenings, wallRects,
  type DoorPlacement, type RoomLayout, type WallId,
} from "./mazeGen";
import { loadWallImage, rectUvOffset } from "./mazeTextures";
import type { PickResult, Round, RoundHost, RoundInit } from "./types";

/** Côté (unités monde) d'une répétition de la texture des murs/sols (512 px en repli canvas). */
const TILE = 4;
/** Taille du repli canvas peint par le thème. */
const FALLBACK_PX = 512;
/** Torche reculée derrière la caméra (qui regarde -z) : à 1 m d'un mur elle n'éblouit plus. */
const TORCH_BACK = 1.2;
const CORRIDOR_LEN = { exit: 5, dead: 6, alcove: 3.2 } as const;
type CorridorKind = keyof typeof CORRIDOR_LEN;
const OPEN_GOOD = 1.85; // rad : porte vers la salle suivante grande ouverte
const OPEN_BAD = 1.1;
const OPEN_ALCOVE = 1.6;
const OPEN_SPEED = 3.2; // rad/s
const FADE_S = 0.45;
/** Distance au seuil (m) au-delà de laquelle le joueur est « revenu » dans la salle : la porte se referme dans son dos. */
const RETURN_DIST = 2.6;
/** La tension (0..1) rapproche le brouillard : jusqu'à -35 % de portée à la dernière vie. */
const FOG_TENSION = 0.35;

const PANEL_STATE: Record<DoorState, TargetState> = { closed: "normal", selected: "selected", "open-good": "correct", "open-bad": "wrong", dim: "dim" };
const OUTWARD_YAW: Record<WallId, number> = { front: 0, left: Math.PI / 2, right: -Math.PI / 2 };

interface DoorView {
  pl: DoorPlacement;
  group: THREE.Group;
  pivot: THREE.Group;
  leaf: THREE.Mesh;
  voidMesh: THREE.Mesh;
  panel: Target;
  state: DoorState;
  angle: number;
  targetAngle: number;
  corridor: THREE.Group | null;
  corridorRect: Aabb | null;
  /** Porte ouverte par un verdict : `after` = état de repos une fois refermée (sauf `exit`, qui reste ouverte). */
  opened: { kind: CorridorKind; after: DoorState } | null;
}

interface Leaving {
  pts: Array<{ x: number; z: number }>;
  seg: number[];
  len: number;
  t: number;
  dur: number;
  yaw: number;
  done: () => void;
}

/**
 * Libère le matériau ET toutes ses textures (map, gradientMap, alphaMap… : un décor de thème peut en utiliser n'importe laquelle).
 * Une ressource marquée `userData.shared` (cache de salle, kit de décor) survit à la salle : elle est réutilisée par la suivante.
 */
function disposeMaterial(mat: THREE.Material) {
  if (mat.userData.shared) return;
  for (const v of Object.values(mat)) if (v instanceof THREE.Texture && !v.userData.shared) v.dispose();
  mat.dispose();
}

/** Textures et matériaux identiques d'une salle à l'autre (peints une seule fois par thème, pas à chaque question). */
interface RoomAssets { wall: THREE.MeshLambertMaterial; floor: THREE.MeshLambertMaterial; ceil: THREE.MeshLambertMaterial; edge: THREE.MeshLambertMaterial; faces: Map<DoorState, THREE.Material>; textures: THREE.Texture[] }
let assets: { style: MazeStyle; high: boolean; a: RoomAssets } | null = null;

/** Libère le cache (changement de thème ou de qualité). */
export function clearMazeAssets() {
  if (!assets) return;
  const { a } = assets;
  for (const t of a.textures) t.dispose();
  for (const m of [a.wall, a.floor, a.ceil, a.edge, ...a.faces.values()]) m.dispose();
  assets = null;
}

const smooth = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
function angleDelta(from: number, to: number): number { return Math.atan2(Math.sin(to - from), Math.cos(to - from)); }

/**
 * Round « Labyrinthe » : une salle à portes par question. La GÉOMÉTRIE est construite ici (murs découpés autour des
 * portes, sol, plafond, encadrements, battants, couloirs) ; l'APPARENCE vient de `theme.maze` (MazeStyle).
 * Aucune arme : on répond en MARCHANT dans les portes (la logique des verdicts est dans mazeLogic.ts, appelée par le jeu).
 * Tout ce qui est créé est rattaché à `this.group` et libéré par `dispose()` (parcours du graphe de scène).
 */
export class MazeRound implements Round {
  private readonly style: MazeStyle;
  private readonly room: RoomLayout;
  private readonly labels: string[];
  private readonly group = new THREE.Group();
  private readonly doors: DoorView[] = [];
  private readonly lights: THREE.Light[] = [];
  private hemi!: THREE.HemisphereLight;
  private torch: THREE.PointLight | null = null;
  private ceilLight: THREE.PointLight | null = null;
  private fx: MazeFx | null = null;
  private elapsed = 0;
  private readonly framesRoot = new THREE.Group();
  private pickList: THREE.Object3D[] | null = null;
  private readonly faceMats: Map<DoorState, THREE.Material>;
  private readonly edgeMat: THREE.MeshLambertMaterial;
  private readonly wallMat: THREE.MeshLambertMaterial;
  private readonly floorMat: THREE.MeshLambertMaterial;
  private readonly ceilMat: THREE.MeshLambertMaterial;
  private readonly fog: THREE.Fog;
  private readonly fogBase: { near: number; far: number };
  private readonly fogMin: number;
  private readonly high: boolean;
  private doorLight: THREE.PointLight | null = null;
  private exit = -1;
  private leaving: Leaving | null = null;
  private fade = 1;
  private disposed = false;
  autopilot = false;

  constructor(private host: RoundHost, init: RoundInit) {
    const { stage } = host;
    this.style = stage.theme.maze;
    this.high = stage.quality === "high";
    // Multi : une porte supplémentaire « Prochaine question » (index = nombre de choix) sert à valider la sélection.
    this.room = generateRoom(init.seed, init.labels.map(l => [...l].length), init.multi);
    this.labels = init.multi ? [...init.labels, NEXT_LABEL] : init.labels;
    const { scene } = stage;

    // Garde-fou de lisibilité : quel que soit le MazeStyle, le brouillard ne doit pas masquer les panneaux du mur d'en face
    // (portée mini = diagonale de la salle, y compris à pleine tension).
    const diag = Math.hypot(this.room.w, this.room.d);
    this.fogMin = diag * 1.05;
    this.fogBase = { near: Math.min(this.style.fog.near, diag * 0.3), far: Math.max(this.style.fog.far, this.fogMin) };
    this.fog = new THREE.Fog(this.style.fog.color, this.fogBase.near, this.fogBase.far);
    scene.background = new THREE.Color(this.style.background);
    scene.fog = this.fog;

    if (assets && (assets.style !== this.style || assets.high !== this.high)) clearMazeAssets();
    if (!assets) {
      const mk = (paint: (g: CanvasRenderingContext2D) => void) => this.paintedTexture(paint);
      const paintCeil = this.style.paintCeiling ?? this.style.paintWall;
      const wallT = mk(g => this.style.paintWall(g, FALLBACK_PX)), floorT = mk(g => this.style.paintFloor(g, FALLBACK_PX)), ceilT = mk(g => paintCeil(g, FALLBACK_PX));
      const a: RoomAssets = {
        wall: new THREE.MeshLambertMaterial({ map: wallT }), floor: new THREE.MeshLambertMaterial({ map: floorT }), ceil: new THREE.MeshLambertMaterial({ map: ceilT }),
        edge: new THREE.MeshLambertMaterial({ color: this.style.doorFrameColor }), faces: new Map(), textures: [wallT, floorT, ceilT],
      };
      for (const m of [a.wall, a.floor, a.ceil, a.edge]) m.userData.shared = true;
      for (const t of a.textures) t.userData.shared = true;
      assets = { style: this.style, high: this.high, a };
      if (this.style.wallImage) {
        const cache = assets;
        const aniso = this.high ? Math.min(16, host.stage.renderer.capabilities.getMaxAnisotropy()) : 1;
        void loadWallImage(this.style.wallImage, location.protocol, aniso, a.wall, a.textures, () => assets === cache);
      }
    }
    const a = assets.a;
    this.wallMat = a.wall; this.floorMat = a.floor; this.ceilMat = a.ceil; this.edgeMat = a.edge; this.faceMats = a.faces;

    this.buildShell();
    this.labels.forEach((label, i) => this.buildDoor(label, i));
    this.group.add(mergeStatic(this.framesRoot));
    this.buildLights();
    scene.add(this.group);

    // Décor du thème (salle centrée sur l'origine, sol en y = 0) : un thème défaillant ne doit jamais empêcher de jouer.
    try {
      const before = this.group.children.length;
      this.style.decorateRoom?.(this.group, mulberry32(init.seed ^ 0x5bd1e995), { w: this.room.w, d: this.room.d, h: this.room.h });
      // Le décor est statique : ses meshes sont fusionnés par matériau (quelques draw calls au lieu de dizaines).
      const decor = new THREE.Group();
      for (const o of this.group.children.slice(before)) decor.add(o);
      this.group.add(mergeStatic(decor, g => !!g.userData.shared), decor);
    } catch (e) {
      console.warn("decorateRoom a échoué :", e);
    }

    try {
      this.fx = this.style.createFx?.({
        group: this.group, camera: host.stage.camera, hemi: this.hemi, torch: this.torch, ceilLight: this.ceilLight,
        high: this.high, reduced: () => host.reduced(),
      }) ?? null;
    } catch (e) {
      console.warn("createFx a échoué :", e);
    }

    // Arrivée : fondu depuis le noir (sans animation si mouvement réduit).
    this.fade = host.reduced() ? 0 : 1;
    host.hud.setFade(this.fade);
  }

  // --- construction ---------------------------------------------------------------------------

  private paintedTexture(paint: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = c.height = FALLBACK_PX;
    const g = c.getContext("2d");
    if (g) paint(g);
    const tx = new THREE.CanvasTexture(c);
    tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
    tx.colorSpace = THREE.SRGBColorSpace;
    tx.anisotropy = this.high ? Math.min(16, this.host.stage.renderer.capabilities.getMaxAnisotropy()) : 1;
    return tx;
  }

  /** Plan w×h dont les UV sont mis à l'échelle : la texture se répète tous les `tile` mètres (pas d'étirement). */
  private plane(w: number, h: number, mat: THREE.Material, uOffset = 0, vOffset = 0, tile = TILE): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(w, h);
    const uv = geo.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / tile) + uOffset, uv.getY(i) * (h / tile) + vOffset);
    return new THREE.Mesh(geo, mat);
  }

  private buildShell() {
    const { w, d, h } = this.room;
    const wallTile = this.style.wallTile ?? TILE;
    // Coque statique : tout est construit dans `shell` puis fusionné (1 draw call par matériau : sol, plafond, murs).
    const shell = new THREE.Group();
    const floor = this.plane(w, d, this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    const ceil = this.plane(w, d, this.ceilMat);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = h;
    const back = this.plane(w, h, this.wallMat, 0, 0, wallTile);
    back.rotation.y = Math.PI;
    back.position.set(0, h / 2, d / 2);
    shell.add(floor, ceil, back);

    const frames: Record<WallId, { pos: [number, number, number]; rotY: number }> = {
      front: { pos: [0, 0, -d / 2], rotY: 0 },
      left: { pos: [-w / 2, 0, 0], rotY: Math.PI / 2 },
      right: { pos: [w / 2, 0, 0], rotY: -Math.PI / 2 },
    };
    for (const wall of ["front", "left", "right"] as WallId[]) {
      const { length, openings } = wallOpenings(this.room, wall);
      const g = new THREE.Group();
      g.position.set(...frames[wall].pos);
      g.rotation.y = frames[wall].rotY;
      for (const r of wallRects(length, h, DOOR_H, openings)) {
        const m = this.plane(r.u1 - r.u0, r.v1 - r.v0, this.wallMat, ...rectUvOffset(r, wallTile), wallTile);
        m.position.set((r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2, 0);
        g.add(m);
      }
      shell.add(g);
    }
    this.group.add(mergeStatic(shell));
  }

  /**
   * Texture du battant selon l'état. La porte « Prochaine question » garde en permanence le style « ouverte / lumière
   * verte » du thème tant qu'elle n'est pas franchie : elle se repère au premier coup d'œil parmi les portes de réponse.
   */
  private faceMaterial(v: DoorView, state: DoorState): THREE.Material {
    const st: DoorState = v.pl.kind === "next" && (state === "closed" || state === "selected") ? "open-good" : state;
    let m = this.faceMats.get(st);
    if (!m) {
      const W = 256, H = 384;
      const c = document.createElement("canvas");
      c.width = W; c.height = H;
      const g = c.getContext("2d");
      if (g) this.style.paintDoor({ g, width: W, height: H, state: st });
      const tx = new THREE.CanvasTexture(c);
      tx.colorSpace = THREE.SRGBColorSpace;
      m = new THREE.MeshLambertMaterial({ map: tx });
      m.userData.shared = true; tx.userData.shared = true;
      assets?.a.textures.push(tx);
      this.faceMats.set(st, m);
    }
    return m;
  }

  private panelState(v: DoorView, state: DoorState): TargetState {
    return v.pl.kind === "next" ? "correct" : PANEL_STATE[state];
  }

  private buildDoor(label: string, i: number) {
    const pl = this.room.doors[i]!;
    const group = new THREE.Group();
    group.position.set(pl.x, 0, pl.z);
    group.rotation.y = pl.rotY;

    // Encadrement : deux montants + linteau, en `doorFrameColor`.
    const post = (x: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.3, pl.h + 0.3, 0.5), this.edgeMat);
      m.position.set(x, (pl.h + 0.3) / 2, 0);
      return m;
    };
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(pl.w + 0.6, 0.3, 0.5), this.edgeMat);
    lintel.position.set(0, pl.h + 0.15, 0);
    const frame = new THREE.Group(); // fusionné avec les encadrements des autres portes (cf. constructeur)
    frame.position.copy(group.position); frame.rotation.y = group.rotation.y;
    frame.add(post(-(pl.w / 2 + 0.15)), post(pl.w / 2 + 0.15), lintel);
    this.framesRoot.add(frame);

    // Fond noir derrière le battant, visible tant qu'aucun couloir n'est construit derrière la porte.
    const voidMesh = new THREE.Mesh(new THREE.PlaneGeometry(pl.w, pl.h), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    voidMesh.position.set(0, pl.h / 2, -0.25);
    group.add(voidMesh);

    // Battant articulé sur son bord gauche ; il s'ouvre VERS L'INTÉRIEUR de la salle (le couloir reste dégagé).
    const pivot = new THREE.Group();
    pivot.position.set(-pl.w / 2, 0, 0);
    const leafGeo = new THREE.BoxGeometry(pl.w - 0.04, pl.h - 0.04, 0.08);
    // Box = 6 groupes (+x -x +y -y +z -z) : on regroupe les 4 tranches (matériau 0) et les 2 faces (matériau 1) → 2 draw calls au lieu de 6.
    leafGeo.clearGroups(); leafGeo.addGroup(0, 24, 0); leafGeo.addGroup(24, 12, 1);
    const leaf = new THREE.Mesh(leafGeo, this.edgeMat);
    leaf.position.set(pl.w / 2, (pl.h - 0.04) / 2, 0);
    leaf.userData.doorIndex = i;
    pivot.add(leaf);
    group.add(pivot);

    const { width, height } = canvasSize(pl.panel, this.high ? 1024 : 768);
    const panel = createTarget({ parent: group, kind: "option", index: i, label, letter: pl.letter, w: pl.panel.w, h: pl.panel.h, cw: width, ch: height, solid: false });
    panel.mesh.position.set(0, pl.panelY, 0.06);
    panel.mesh.updateMatrix();

    const v: DoorView = { pl, group, pivot, leaf, voidMesh, panel, state: "closed", angle: 0, targetAngle: 0, corridor: null, corridorRect: null, opened: null };
    this.group.add(group);
    this.doors.push(v);
    this.applyState(v, "closed");
  }

  private buildLights() {
    const { stage } = this.host;
    const a = this.style.ambient;
    const hemi = new THREE.HemisphereLight(a.sky, a.ground, a.intensity);
    this.hemi = hemi;
    this.group.add(hemi);
    this.lights.push(hemi);
    const pl = this.style.playerLight;
    if (pl) {
      const light = new THREE.PointLight(pl.color, pl.intensity, pl.distance, 2);
      light.position.z = TORCH_BACK;
      stage.camera.add(light); // la torche suit la tête du joueur
      this.torch = light;
      this.lights.push(light);
    }
    // Qualité « low » : au plus 2 lumières (hémisphère + torche). « high » : + lustre et lumière de porte (intensité 0 tant
    // qu'aucune porte n'est ouverte : le NOMBRE de lumières ne change jamais, donc aucun recompilage de shader en jeu).
    if (this.high) {
      const { w, d, h } = this.room;
      const ceilLight = new THREE.PointLight(a.sky, a.intensity * 0.6, Math.max(w, d) * 1.6, 2);
      ceilLight.position.set(0, h - 0.8, 0);
      this.doorLight = new THREE.PointLight(0x6dff9c, 0, 11, 2);
      this.ceilLight = ceilLight;
      this.group.add(ceilLight, this.doorLight);
      this.lights.push(ceilLight, this.doorLight);
    }
  }

  /**
   * Couloir derrière une porte. `exit` : lumineux, mène à la salle suivante. `dead` : cul-de-sac sombre, mur au fond.
   * `alcove` : courte niche avec un piédestal ; un repère jaune y signale une réponse retenue.
   */
  private buildCorridor(v: DoorView, kind: CorridorKind, retained: boolean) {
    this.disposeCorridor(v);
    const L = CORRIDOR_LEN[kind], W = v.pl.w, H = DOOR_H;
    const wallTile = this.style.wallTile ?? TILE;
    const g = new THREE.Group();
    const floor = this.plane(W, L, this.floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, -L / 2);
    const ceil = this.plane(W, L, this.ceilMat);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, H, -L / 2);
    // Murs raccourcis de 0,25 m côté porte : les montants (profondeur 0,5 centrée sur le seuil) les recouvraient en coplanaire.
    const left = this.plane(L - 0.25, H, this.wallMat, 0, 0, wallTile);
    left.rotation.y = Math.PI / 2;
    left.position.set(-W / 2, H / 2, -(L + 0.25) / 2);
    const right = this.plane(L - 0.25, H, this.wallMat, 0, 0, wallTile);
    right.rotation.y = -Math.PI / 2;
    right.position.set(W / 2, H / 2, -(L + 0.25) / 2);
    g.add(floor, ceil, left, right);
    if (kind === "exit") {
      // Bout du couloir : surface lumineuse (indépendante de l'éclairage) = « la sortie est par là ».
      const end = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ color: 0xd8ffe4, fog: false }));
      end.position.set(0, H / 2, -L);
      g.add(end);
      if (this.doorLight) {
        g.add(this.doorLight);
        this.doorLight.position.set(0, 2.2, -L * 0.45);
        this.doorLight.intensity = 2.4;
      }
    } else {
      // Cul-de-sac / alcôve : mur plein au fond, même matière que la salle (aucun éclairage spécial = ambiance du thème).
      const end = this.plane(W, H, this.wallMat, 0, 0, wallTile);
      end.position.set(0, H / 2, -L);
      g.add(end);
      if (kind === "alcove") {
        const pedestal = new THREE.Mesh(new THREE.BoxGeometry(ALCOVE_PEDESTAL.size, ALCOVE_PEDESTAL.size, ALCOVE_PEDESTAL.size), this.edgeMat);
        pedestal.position.set(0, ALCOVE_PEDESTAL.size / 2, -L + ALCOVE_PEDESTAL.offset);
        g.add(pedestal);
        if (retained) {
          const mark = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), new THREE.MeshBasicMaterial({ color: 0xffd84a, fog: false }));
          mark.position.set(0, 1.35, -L + ALCOVE_PEDESTAL.offset);
          g.add(mark);
        }
      }
    }
    v.group.add(g);
    v.corridor = g;
    v.corridorRect = corridorRect(this.room, v.pl, L, PLAYER_R, kind === "exit" ? PLAYER_R : kind === "dead" ? END_VIEW_DIST : ALCOVE_END_GAP);
  }

  private disposeCorridor(v: DoorView) {
    if (!v.corridor) return;
    if (this.doorLight && this.doorLight.parent === v.corridor) { this.group.add(this.doorLight); this.doorLight.intensity = 0; }
    const shared = new Set<THREE.Material>([this.wallMat, this.floorMat, this.ceilMat, this.edgeMat]);
    v.corridor.removeFromParent();
    v.corridor.traverse(o => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | undefined;
      if (mat && !shared.has(mat)) disposeMaterial(mat);
    });
    v.corridor = null;
    v.corridorRect = null;
  }

  // --- état des portes ------------------------------------------------------------------------

  /** Applique l'apparence d'un état (battant, panneau) ; `openAngle` force l'angle d'ouverture (alcôve). */
  private applyState(v: DoorView, state: DoorState, openAngle?: number) {
    v.state = state;
    const face = this.faceMaterial(v, state);
    v.leaf.material = [this.edgeMat, face];
    v.panel.state = this.panelState(v, state);
    paintTargetWith(this.host.stage.theme, v.panel);
    v.targetAngle = openAngle ?? (state === "open-good" ? OPEN_GOOD : state === "open-bad" ? OPEN_BAD : 0);
    if (this.host.reduced()) { v.angle = v.targetAngle; v.pivot.rotation.y = -v.angle; }
  }

  /** Zone marchable : la salle + le couloir de chaque porte actuellement ouverte (une porte fermée est un mur). */
  private syncWalkable() {
    this.host.player.walkable = [roomBounds(this.room), ...this.doors.flatMap(v => v.opened && v.corridorRect ? [v.corridorRect] : [])];
  }

  setDoorState(index: number, state: DoorState) {
    const v = this.doors[index];
    if (v) this.applyState(v, state);
  }

  openDoor(index: number, kind: CorridorKind, after: DoorState, retained = false) {
    const v = this.doors[index];
    if (!v) return;
    this.buildCorridor(v, kind, retained);
    v.opened = { kind, after };
    v.voidMesh.visible = false;
    this.applyState(v, kind === "exit" ? "open-good" : kind === "dead" ? "open-bad" : retained ? "selected" : "closed", kind === "alcove" ? OPEN_ALCOVE : undefined);
    this.syncWalkable();
  }

  solve(exit: number) {
    this.exit = exit;
    const e = this.doors[exit];
    if (e && e.opened?.kind !== "exit") this.openDoor(exit, "exit", "open-good");
    // Les portes de réponse encore fermées s'éteignent ; celles retenues (selected) et celles ouvertes gardent leur état.
    for (const v of this.doors) if (v.pl.index !== exit && !v.opened && v.state === "closed" && v.pl.kind === "answer") this.applyState(v, "dim");
  }

  /** Le joueur est revenu dans la salle : la porte se referme derrière lui et prend son état de repos (retenue, bloquée…). */
  private closeReturned() {
    const p = this.host.player;
    if (corridorOf(this.room, p.x, p.z)) return;
    for (const v of this.doors) {
      if (!v.opened || v.opened.kind === "exit") continue;
      if (Math.hypot(p.x - v.pl.x, p.z - v.pl.z) <= RETURN_DIST) continue;
      const after = v.opened.after;
      v.opened = null;
      this.disposeCorridor(v);
      v.voidMesh.visible = true;
      this.applyState(v, after);
      this.syncWalkable();
    }
  }

  // --- Round ----------------------------------------------------------------------------------

  placePlayer() {
    const p = this.host.player;
    p.colliders = [];
    p.radius = PLAYER_R;
    this.syncWalkable();
    p.reset(this.room.spawn);
  }

  raycast(ray: THREE.Raycaster): PickResult | null {
    // Visée pour le panneau « inspect » uniquement (aucun tir dans ce mode).
    if (!this.pickList) { this.pickList = []; for (const v of this.doors) this.pickList.push(v.leaf, ...v.panel.pickables); }
    const hit = ray.intersectObjects(this.pickList, false)[0];
    if (!hit) return null;
    const t = hit.object.userData.target as Target | undefined;
    if (t) return { kind: t.kind, index: t.index, point: hit.point };
    const di = hit.object.userData.doorIndex as number | undefined;
    return di === undefined ? null : { kind: "option", index: di, point: hit.point };
  }

  update(dt: number, interactive: boolean) {
    this.fx?.update(dt, (this.elapsed += dt)); // avant stepLeaving : les effets continuent pendant la sortie
    const reduced = this.host.reduced();
    for (const v of this.doors) {
      if (v.angle !== v.targetAngle) {
        const step = OPEN_SPEED * dt;
        v.angle = reduced || Math.abs(v.targetAngle - v.angle) <= step ? v.targetAngle : v.angle + Math.sign(v.targetAngle - v.angle) * step;
        v.pivot.rotation.y = -v.angle;
      }
    }
    if (this.fade > 0 && !this.leaving) {
      this.fade = reduced ? 0 : Math.max(0, this.fade - dt / FADE_S);
      this.host.hud.setFade(this.fade);
    }
    if (this.leaving) { this.stepLeaving(dt); return; }
    this.closeReturned();
    if (!interactive) return;
    // Contact : le joueur pousse une porte FERMÉE (retenue ou non) dans son encadrement. Les portes ouvertes / bloquées sont ignorées.
    const p = this.host.player;
    const touchable = this.doors.filter(v => !v.opened && (v.state === "closed" || v.state === "selected")).map(v => v.pl);
    const door = doorContact({ w: this.room.w, d: this.room.d, doors: touchable }, p.x, p.z);
    if (door) this.host.contact(door.index);
  }

  /** Marche automatique vers la porte de sortie (puis le couloir) et fondu au noir sur la fin : transition fluide. */
  private stepLeaving(dt: number) {
    const L = this.leaving!;
    L.t += dt;
    const k = smooth(L.t / L.dur);
    let dist = k * L.len;
    const p = this.host.player;
    for (let i = 0; i < L.seg.length; i++) {
      const s = L.seg[i]!;
      if (dist <= s || i === L.seg.length - 1) {
        const a = L.pts[i]!, b = L.pts[i + 1]!, f = s > 0 ? Math.min(1, dist / s) : 1;
        p.x = a.x + (b.x - a.x) * f; p.z = a.z + (b.z - a.z) * f;
        break;
      }
      dist -= s;
    }
    const turn = Math.min(1, dt * 6);
    p.yaw += angleDelta(p.yaw, L.yaw) * turn;
    p.pitch += (0 - p.pitch) * turn;
    p.y = 0;
    this.fade = Math.max(0, Math.min(1, (L.t - (L.dur - FADE_S)) / FADE_S));
    this.host.hud.setFade(this.fade);
    if (L.t >= L.dur) {
      this.leaving = null;
      this.autopilot = false;
      L.done();
    }
  }

  leave(done: () => void) {
    if (this.leaving) return;
    const door = this.doors[this.exit] ?? this.doors.find(v => v.opened?.kind === "exit");
    // Mouvement réduit : pas de marche ni de fondu, coupe franche.
    if (!door || this.host.reduced()) { done(); return; }
    const p = this.host.player;
    const inCorridor = corridorOf(this.room, p.x, p.z);
    const at = (d: DoorPlacement, dist: number) => approachPoint(this.room, d, dist);
    const end = at(door.pl, -(CORRIDOR_LEN.exit - 1));
    // Depuis un autre couloir (alcôve, cul-de-sac) : on ressort d'abord par SA porte, jamais à travers un mur.
    const pts: Array<{ x: number; z: number }> = [{ x: p.x, z: p.z }];
    if (inCorridor && inCorridor.index === door.pl.index) pts.push(end);
    else {
      if (inCorridor) pts.push(at(inCorridor, -0.4), at(inCorridor, 1.4));
      pts.push(at(door.pl, 1.4), at(door.pl, -0.4), end);
    }
    const seg = pts.slice(1).map((b, i) => Math.hypot(b.x - pts[i]!.x, b.z - pts[i]!.z));
    const len = seg.reduce((s, v) => s + v, 0);
    this.leaving = { pts, seg, len, t: 0, dur: Math.max(0.8, Math.min(2.6, len / 5)), yaw: OUTWARD_YAW[door.pl.wall], done };
    this.autopilot = true;
  }

  relayout() { /* la salle ne dépend pas du ratio d'écran */ }

  repaint() { for (const v of this.doors) paintTargetWith(this.host.stage.theme, v.panel); }

  setTension(t: number) {
    const k = 1 - FOG_TENSION * Math.max(0, Math.min(1, t));
    this.fog.near = this.fogBase.near * k;
    this.fog.far = Math.max(this.fogMin, this.fogBase.far * k);
    this.fx?.setTension(t);
  }

  onAnswer(correct: boolean, streak: number) { this.fx?.onAnswer(correct, streak); }

  aimPoint(kind: "option" | "validate", index: number): THREE.Vector3 | null {
    if (kind === "validate") return null;
    this.group.updateMatrixWorld(true);
    const v = this.doors[index];
    return v ? v.leaf.getWorldPosition(new THREE.Vector3()) : null;
  }

  debugInfo(): Record<string, unknown> {
    const r = this.room, p = this.host.player;
    return {
      kind: "maze", seed: r.seed, w: r.w, d: r.d, h: r.h, fade: this.fade, leaving: !!this.leaving, quality: this.high ? "high" : "low",
      lights: this.lights.length, fog: [this.fog.near, this.fog.far], spawn: r.spawn, exit: this.exit, walkable: p.walkable.length,
      inCorridor: corridorOf(r, p.x, p.z)?.index ?? null, fx: this.fx?.debug?.() ?? null,
      doors: this.doors.map(v => ({
        index: v.pl.index, kind: v.pl.kind, letter: v.pl.letter, wall: v.pl.wall, u: +v.pl.u.toFixed(2), x: +v.pl.x.toFixed(2), z: +v.pl.z.toFixed(2),
        state: v.state, angle: +v.angle.toFixed(2), panel: [v.pl.panel.w, v.pl.panel.h], opened: v.opened?.kind ?? null, corridor: !!v.corridor,
      })),
    };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    const { scene, camera } = this.host.stage;
    try { this.fx?.dispose(); } catch (e) { console.warn("fx.dispose a échoué :", e); }
    scene.remove(this.group);
    for (const l of this.lights) if (l.parent === camera) camera.remove(l);
    scene.background = null;
    scene.fog = null;
    // Le décor du thème peut exposer son propre nettoyage (ressources partagées, kit de géométries…).
    try { (this.group.userData.dispose as (() => void) | undefined)?.(); } catch (e) { console.warn("room.userData.dispose a échoué :", e); }
    this.group.traverse(o => {
      const m = o as THREE.Mesh;
      if (!m.geometry?.userData.shared) m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats) disposeMaterial(mat);
    });
    // Matériaux et textures de salle / de portes : partagés d'une salle à l'autre (cache `assets`), libérés par clearMazeAssets().
    for (const v of this.doors) v.panel.canvas.width = v.panel.canvas.height = 0;
    this.doors.length = 0;
    this.host.player.colliders = [];
  }
}
