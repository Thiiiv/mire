import * as THREE from "three";

/** Répétable, sRGB, anisotropie demandée ; mipmaps et filtres : défauts de three, volontairement intacts. */
export function configureImageTexture(tx: THREE.Texture, anisotropy: number): THREE.Texture {
  tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
  tx.colorSpace = THREE.SRGBColorSpace;
  tx.anisotropy = anisotropy;
  return tx;
}

/** Charge une image ; résout `null` (jamais de rejet) si le chargement ou le décodage échoue : l'appelant garde son repli. */
export function loadImageTexture(url: string, loader: Pick<THREE.TextureLoader, "load"> = new THREE.TextureLoader()): Promise<THREE.Texture | null> {
  return new Promise(resolve => {
    try {
      loader.load(url, tx => resolve(tx), undefined, () => resolve(null));
    } catch {
      resolve(null);
    }
  });
}

/**
 * Remplace la map d'un matériau partagé par `next` (marquée partagée, suivie dans `owned`).
 * L'ancienne texture n'est libérée qu'après l'échange. `alive()` faux (cache vidé entre-temps) : `next` est libérée sans être appliquée.
 */
export function swapMap(mat: THREE.MeshLambertMaterial, owned: THREE.Texture[], next: THREE.Texture, alive: () => boolean): boolean {
  if (!alive()) { next.dispose(); return false; }
  const prev = mat.map;
  mat.map = next;
  next.userData.shared = true;
  const i = prev ? owned.indexOf(prev) : -1;
  if (i >= 0) owned[i] = next; else owned.push(next);
  mat.needsUpdate = true;
  prev?.dispose();
  return true;
}

/** En `file://` l'upload WebGL d'une image lève SecurityError (cross-origin) : on garde alors le repli canvas. */
export function wallImageAllowed(protocol: string): boolean {
  return protocol !== "file:";
}

/** Décalage UV d'un morceau de mur : U = u0/tile, V = v0/tile (un linteau de porte démarre à v0 = DOOR_H, pas à 0). */
export function rectUvOffset(r: { u0: number; v0: number }, tile: number): [number, number] {
  return [r.u0 / tile, r.v0 / tile];
}

/**
 * Lance le chargement de l'image de mur et l'échange sur `mat` à l'arrivée.
 * Aucun chargement en `file://`. Retourne la promesse (pour les tests), qui ne rejette jamais.
 */
export function loadWallImage(
  url: string, protocol: string, anisotropy: number,
  mat: THREE.MeshLambertMaterial, owned: THREE.Texture[], alive: () => boolean,
  loader?: Pick<THREE.TextureLoader, "load">,
): Promise<boolean> {
  if (!wallImageAllowed(protocol)) return Promise.resolve(false);
  return loadImageTexture(url, loader).then(tx => (tx ? swapMap(mat, owned, configureImageTexture(tx, anisotropy), alive) : false));
}
