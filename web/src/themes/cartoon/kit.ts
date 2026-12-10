import * as THREE from "three";
import { mergeStatic } from "../../gfx/mergeStatic";

/** Bleu nuit : couleur de tous les contours. */
export const INK = 0x2b2d5b;

/** PRNG déterministe : le décor est identique à chaque chargement. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
/** Matrice position / rotation Y / échelle (uniforme ou non). */
export function mat4(x: number, y: number, z: number, sx = 1, sy = sx, sz = sx, ry = 0): THREE.Matrix4 {
  _q.setFromEuler(_e.set(0, ry, 0));
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(sx, sy, sz));
}

/**
 * Fabrique de matériaux/géométries cel-shading avec contours (coque inversée).
 * Tout ce qui est créé ici est tracé pour être libéré par `dispose()`.
 */
export class Kit {
  readonly objs: THREE.Object3D[] = [];
  private readonly geos = new Set<THREE.BufferGeometry>();
  private readonly mats = new Map<string, THREE.Material>();
  private readonly texs = new Set<THREE.Texture>();
  readonly gradient: THREE.DataTexture;

  constructor() {
    // Dégradé 3 tons (ombre / mi-teinte / lumière), sans interpolation : c'est lui qui donne l'aspect « cel ».
    const data = new Uint8Array([110, 190, 255]);
    this.gradient = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
    this.gradient.minFilter = THREE.NearestFilter;
    this.gradient.magFilter = THREE.NearestFilter;
    this.gradient.generateMipmaps = false;
    this.gradient.needsUpdate = true;
    this.texs.add(this.gradient);
  }

  geo<T extends THREE.BufferGeometry>(g: T): T { this.geos.add(g); return g; }
  tex<T extends THREE.Texture>(t: T): T { this.texs.add(t); return t; }

  toon(color: number, extra: Partial<THREE.MeshToonMaterialParameters> = {}): THREE.MeshToonMaterial {
    const key = `t${color}|${JSON.stringify(extra, (_k, v) => (v && v.isTexture ? v.uuid : v))}`;
    let m = this.mats.get(key) as THREE.MeshToonMaterial | undefined;
    if (!m) { m = new THREE.MeshToonMaterial({ color, gradientMap: this.gradient, ...extra }); this.mats.set(key, m); }
    return m;
  }
  basic(color: number, extra: Partial<THREE.MeshBasicMaterialParameters> = {}): THREE.MeshBasicMaterial {
    const key = `b${color}|${JSON.stringify(extra)}`;
    let m = this.mats.get(key) as THREE.MeshBasicMaterial | undefined;
    if (!m) { m = new THREE.MeshBasicMaterial({ color, ...extra }); this.mats.set(key, m); }
    return m;
  }
  outlineMat(color = INK): THREE.MeshBasicMaterial {
    return this.basic(color, { side: THREE.BackSide });
  }

  /** Coque agrandie d'une épaisseur monde `t` (recentrée sur sa boîte englobante). */
  hull(g: THREE.BufferGeometry, t: number): THREE.BufferGeometry {
    g.computeBoundingBox();
    const b = g.boundingBox!, size = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
    const h = g.clone();
    h.translate(-c.x, -c.y, -c.z);
    h.scale((size.x + 2 * t) / Math.max(size.x, 1e-3), (size.y + 2 * t) / Math.max(size.y, 1e-3), (size.z + 2 * t) / Math.max(size.z, 1e-3));
    h.translate(c.x, c.y, c.z);
    return this.geo(h);
  }

  /** Mesh toon + contour. Retourne un Group que l'appelant positionne. */
  prop(g: THREE.BufferGeometry, color: number | THREE.Material, t = 0.1, outline = INK): THREE.Group {
    this.geo(g);
    const grp = new THREE.Group();
    const fill = new THREE.Mesh(g, typeof color === "number" ? this.toon(color) : color);
    grp.add(fill);
    if (t > 0) grp.add(new THREE.Mesh(this.hull(g, t), this.outlineMat(outline)));
    return grp;
  }

  /** Ensemble d'instances (remplissage + contour) : 2 draw calls quelle que soit la quantité. */
  instanced(g: THREE.BufferGeometry, color: number | THREE.Material, ms: THREE.Matrix4[], t = 0.1, outline = INK): THREE.Group {
    this.geo(g);
    const grp = new THREE.Group();
    const fill = new THREE.InstancedMesh(g, typeof color === "number" ? this.toon(color) : color, ms.length);
    ms.forEach((m, i) => fill.setMatrixAt(i, m));
    fill.instanceMatrix.needsUpdate = true;
    grp.add(fill);
    if (t > 0) {
      const o = new THREE.InstancedMesh(this.hull(g, t), this.outlineMat(outline), ms.length);
      ms.forEach((m, i) => o.setMatrixAt(i, m));
      o.instanceMatrix.needsUpdate = true;
      grp.add(o);
    }
    return grp;
  }

  /**
   * Fusionne un groupe STATIQUE (aucune animation sur ses enfants) en un mesh par matériau : remplissages toon par couleur
   * + un seul contour. À appeler avant de poser le groupe (positions locales). Les géométries produites sont suivies.
   */
  bake(g: THREE.Object3D): THREE.Group {
    const out = mergeStatic(g, () => true);
    out.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) this.geo(m.geometry); });
    return out;
  }

  /** Ajoute au suivi (retirés de leur parent à la libération). */
  track<T extends THREE.Object3D>(o: T): T { this.objs.push(o); return o; }

  dispose(): void {
    for (const o of this.objs) {
      o.removeFromParent();
      o.traverse(n => { if ((n as THREE.InstancedMesh).isInstancedMesh) (n as THREE.InstancedMesh).dispose(); });
    }
    this.objs.length = 0;
    this.geos.forEach(g => g.dispose()); this.geos.clear();
    this.mats.forEach(m => m.dispose()); this.mats.clear();
    this.texs.forEach(t => t.dispose()); this.texs.clear();
  }
}
