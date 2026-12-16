import * as THREE from "three";
import type { PanelRim, TargetState, Theme } from "../themes/types";
import { canvasSize, EYE_Y, layoutPanels, panelSize, VALIDATE_LAYOUT } from "./layout";
import { SPAWN_Z } from "./player";

export type TargetKind = "option" | "validate";

export interface Target {
  kind: TargetKind;
  /** Index du choix dans la question (-1 pour VALIDER). */
  index: number;
  label: string;
  letter: string;
  /** Face avant : c'est elle qui est positionnée / orientée ; le reste (dos, tranche) est son enfant. */
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  /** Tout ce que le rayon de tir peut toucher pour cette cible (face avant, dos, tranche). */
  pickables: THREE.Mesh[];
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  state: TargetState;
  hitT: number;
}

/** Épaisseur d'un panneau « libre » (arène) et débord de sa tranche sombre autour du texte (contour + ombre propre). */
const DEFAULT_RIM: PanelRim = { color: 0x0b0e14, grow: 0.3, depth: 0.1 };

export interface CreateTargetOptions {
  parent: THREE.Object3D;
  kind: TargetKind;
  index: number;
  label: string;
  letter: string;
  /** Dimensions monde du panneau et de son canvas. */
  w: number; h: number; cw: number; ch: number;
  /**
   * true (arène) : panneau LIBRE dans l'espace, donc visible des deux côtés : un second plan retourné (même texture,
   * texte non miroir vu de derrière) + une tranche sombre qui donne l'épaisseur et le contour.
   * false (labyrinthe) : panneau plaqué contre un mur, face avant seule.
   */
  solid: boolean;
  /** Tranche du panneau libre (couleur, débord autour du canvas, épaisseur). */
  rim?: PanelRim;
}

/** Crée un panneau (faces, texture, canvas) rattaché à `parent`. À libérer avec `disposeTarget`. */
export function createTarget(o: CreateTargetOptions): Target {
  const canvas = document.createElement("canvas");
  canvas.width = o.cw; canvas.height = o.ch;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8; // panneaux vus en biais : 4 rendait le texte pâteux
  const geo = new THREE.PlaneGeometry(o.w, o.h);
  const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false, fog: o.solid }); // labyrinthe : le brouillard noyait les panneaux lointains
  const mesh = new THREE.Mesh(geo, mat);
  const t: Target = { kind: o.kind, index: o.index, label: o.label, letter: o.letter, mesh, pickables: [mesh], canvas, texture, state: "normal", hitT: 0 };
  if (o.solid) {
    // Même géométrie et même matériau : tourné de π autour de Y, le plan regarde vers l'arrière et son texte reste lisible.
    const r = o.rim ?? DEFAULT_RIM;
    const back = new THREE.Mesh(geo, mat);
    back.rotation.y = Math.PI;
    back.position.z = -(r.depth + 0.01);
    const rim = new THREE.Mesh(new THREE.BoxGeometry(o.w + r.grow, o.h + r.grow, r.depth), new THREE.MeshBasicMaterial({ color: r.color }));
    rim.position.z = -(r.depth / 2 + 0.005);
    mesh.add(back, rim);
    t.pickables.push(back, rim);
  }
  for (const m of t.pickables) { m.userData.target = t; m.matrixAutoUpdate = false; m.updateMatrix(); } // matrices figées : le panneau est posé une fois (relayout/impulsion remettent à jour)
  o.parent.add(mesh);
  return t;
}

export function disposeTarget(t: Target) {
  t.mesh.removeFromParent();
  t.mesh.geometry.dispose();
  t.mesh.material.dispose();
  for (const m of t.pickables) if (m !== t.mesh && (m.material as THREE.Material) !== t.mesh.material) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
  t.texture.dispose();
  t.canvas.width = t.canvas.height = 0; // libère la mémoire du bitmap sans attendre le GC
}

/** Peint le panneau avec le thème (VALIDER ou réponse). */
export function paintTargetWith(theme: Theme, t: Target) {
  const g = t.canvas.getContext("2d");
  if (!g) return;
  g.clearRect(0, 0, t.canvas.width, t.canvas.height);
  if (t.kind === "validate") theme.paintValidate({ g, width: t.canvas.width, height: t.canvas.height, enabled: t.state !== "dim" });
  else theme.paintTarget({ g, width: t.canvas.width, height: t.canvas.height, label: t.label, letter: t.letter, state: t.state });
  t.texture.needsUpdate = true;
}

/**
 * Oriente `mesh` (déjà positionné) vers un point. `Object3D.lookAt` lit la position dans `matrixWorld` : or les matrices des
 * panneaux sont figées (matrixAutoUpdate=false), donc sans cette mise à jour préalable il visait depuis l'ancienne position
 * (l'origine à la création) et les panneaux ne se tournaient vers le joueur qu'au relayout suivant.
 */
export function faceTo(mesh: THREE.Object3D, x: number, y: number, z: number) {
  mesh.updateMatrix();
  mesh.updateMatrixWorld();
  mesh.lookAt(x, y, z);
  mesh.updateMatrix();
  mesh.updateMatrixWorld(true);
}

const LETTERS = "ABCDEFGHIJKL";

export interface TargetSetOptions {
  scene: THREE.Scene;
  theme: Theme;
  labels: string[];
  withValidate: boolean;
  aspect: number;
  quality: "low" | "high";
}

/**
 * Les panneaux-réponses d'UNE question : création, disposition (layout.ts), peinture (theme.paintTarget), tir.
 * Possède toutes ses ressources GPU : `dispose()` doit être appelé à chaque changement de question ou de thème.
 */
export class TargetSet {
  readonly targets: Target[] = [];
  private validate: Target | null = null;
  private disposed = false;

  constructor(private o: TargetSetOptions) {
    // 1024 px de large = référence de lisibilité du contrat (police >= 22 px) ; 768 en « low » pour économiser la mémoire.
    const cw = o.quality === "low" ? 768 : 1024;
    o.labels.forEach((label, index) => {
      const size = panelSize([...label].length);
      const { width, height } = canvasSize(size, cw);
      this.targets.push(this.make("option", index, label, LETTERS[index] ?? String(index + 1), size.w, size.h, width, height));
    });
    if (o.withValidate) {
      const v = VALIDATE_LAYOUT;
      this.validate = this.make("validate", -1, "VALIDER", "V", v.w, v.h, 512, Math.round((512 * v.h) / v.w));
      this.validate.state = "dim";
      this.targets.push(this.validate);
    }
    this.relayout(o.aspect);
    this.repaintAll();
  }

  private make(kind: TargetKind, index: number, label: string, letter: string, w: number, h: number, cw: number, ch: number): Target {
    return createTarget({ parent: this.o.scene, kind, index, label, letter, w, h, cw, ch, solid: true, rim: this.o.theme.panelRim });
  }

  /** Recalcule positions et orientation (changement d'aspect : portrait/paysage). Les canvas ne changent pas. */
  relayout(aspect: number) {
    const options = this.targets.filter(t => t.kind === "option");
    const lay = layoutPanels(options.map(t => [...t.label].length), { aspect });
    lay.panels.forEach((p, i) => {
      const t = options[i]!;
      t.mesh.position.set(p.x, p.y, SPAWN_Z + p.z);
      faceTo(t.mesh, 0, EYE_Y, SPAWN_Z); // fait face aux yeux du joueur : la rangée haute penche vers lui au lieu de se lire en contre-plongée
    });
    if (this.validate) {
      const v = VALIDATE_LAYOUT;
      this.validate.mesh.position.set(0, v.y, SPAWN_Z - v.distance);
      faceTo(this.validate.mesh, 0, v.y, SPAWN_Z);
    }
  }

  paint(t: Target) { paintTargetWith(this.o.theme, t); }

  /** À rappeler quand la police du thème est chargée : la première peinture utilisait une police de repli. */
  repaintAll() { this.targets.forEach(t => this.paint(t)); }

  setState(t: Target, state: TargetState) {
    if (t.state === state) return;
    t.state = state;
    this.paint(t);
  }

  /** VALIDER est « actif » (peint comme activé) dès qu'au moins un choix est coché. */
  setValidateEnabled(enabled: boolean) { if (this.validate) this.setState(this.validate, enabled ? "normal" : "dim"); }

  private pickList: THREE.Object3D[] | null = null;
  /** Liste mise en cache (les cibles ne changent pas pendant la vie d'un TargetSet) : aucune allocation par image. */
  meshes(): THREE.Object3D[] { return (this.pickList ??= this.targets.flatMap(t => t.pickables)); }

  /** Impact le plus proche sur une cible, ou null. Les matrices monde doivent être à jour (cf. appelant). */
  pick(ray: THREE.Raycaster): { target: Target; point: THREE.Vector3 } | null {
    const hit = ray.intersectObjects(this.meshes(), false)[0];
    const target = hit?.object.userData.target as Target | undefined;
    return hit && target ? { target, point: hit.point } : null;
  }

  /** Petit « coup » visuel sur la cible touchée (désactivé en reducedMotion par l'appelant). */
  update(dt: number, pulse: boolean) {
    for (const t of this.targets) {
      // Panneau au repos : matrice figée (aucun recalcul par image) ; seule une impulsion en cours la met à jour.
      if (t.hitT <= 0 && t.mesh.scale.x === 1) continue;
      t.hitT = Math.max(0, t.hitT - dt);
      const s = pulse ? 1 + t.hitT * 0.2 : 1;
      t.mesh.scale.set(s, s, 1);
      t.mesh.updateMatrix();
      t.mesh.matrixWorldNeedsUpdate = true;
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const t of this.targets) disposeTarget(t);
    this.targets.length = 0;
    this.validate = null;
  }
}
