import * as THREE from "three";

/**
 * Matériau Lambert (diffus seul) avec les mêmes paramètres qu'un Standard : à roughness 0,8-1 et metalness 0 le terme
 * spéculaire PBR est imperceptible, mais il coûte (BRDF GGX + IBL) à chaque fragment et à chaque lumière.
 */
export const lam = (p: THREE.MeshStandardMaterialParameters): THREE.Material => {
  // Dev : `?std=1` rend les matériaux d'origine (Standard), pour comparer les captures (docs/PERFORMANCE.md).
  if (import.meta.env.DEV && new URLSearchParams(location.search).has("std")) return new THREE.MeshStandardMaterial(p) as unknown as THREE.MeshLambertMaterial;
  // Un matériau un peu brillant (roughness < 0,85) ou métallique garde son reflet de torche : on ne remplace que les surfaces mates.
  if ((p.roughness ?? 1) < 0.85 || (p.metalness ?? 0) > 0.05) return new THREE.MeshStandardMaterial(p) as unknown as THREE.MeshLambertMaterial;
  const { roughness: _r, metalness: _m, ...rest } = p;
  void _r; void _m;
  return new THREE.MeshLambertMaterial(rest as THREE.MeshLambertMaterialParameters);
};
