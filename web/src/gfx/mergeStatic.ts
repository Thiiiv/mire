import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Fusionne les meshes STATIQUES d'un sous-arbre : un seul mesh (donc un seul draw call) par matériau, géométrie cuite
 * dans le repère de `root`. Les meshes instanciés, skinnés, à matériau multiple ou sans géométrie sont laissés tels quels.
 * Retourne le groupe des meshes fusionnés (à ajouter à la scène) et libère les géométries sources ; `keep` (ex. prédicat
 * de ressources partagées) empêche de libérer une géométrie qui sert encore ailleurs.
 */
export function mergeStatic(root: THREE.Object3D, isShared: (g: THREE.BufferGeometry) => boolean = () => false): THREE.Group {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const sources: THREE.Mesh[] = [];
  root.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || (m as THREE.SkinnedMesh).isSkinnedMesh || Array.isArray(m.material) || !m.geometry) return;
    const g = m.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    let list = byMat.get(m.material);
    if (!list) byMat.set(m.material, (list = []));
    list.push(g);
    sources.push(m);
  });
  const out = new THREE.Group();
  for (const [material, geos] of byMat) {
    // Seuls les attributs communs à toutes les géométries peuvent être fusionnés ; l'indexation doit être homogène.
    const names = [...geos[0]!.attributes ? Object.keys(geos[0]!.attributes) : []].filter(n => geos.every(g => g.attributes[n]));
    for (const g of geos) {
      for (const n of Object.keys(g.attributes)) if (!names.includes(n)) g.deleteAttribute(n);
    }
    const allIndexed = geos.every(g => g.index);
    const list = allIndexed ? geos : geos.map(g => (g.index ? g.toNonIndexed() : g));
    const merged = list.length === 1 ? list[0]! : mergeGeometries(list, false);
    if (!merged) { for (const g of geos) g.dispose(); continue; }
    merged.userData = {};
    merged.computeBoundingSphere();
    out.add(new THREE.Mesh(merged, material));
    if (list !== geos) for (const g of geos) g.dispose();
    if (list.length > 1) for (const g of list) g.dispose();
  }
  // Les sources ne sont plus utilisées : on les retire de leur parent et on libère leurs géométries propres.
  for (const m of sources) {
    m.removeFromParent();
    if (!isShared(m.geometry)) m.geometry.dispose();
  }
  return out;
}
