import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { configureImageTexture, loadImageTexture, loadWallImage, rectUvOffset, swapMap, wallImageAllowed } from "./mazeTextures";

const okLoader = (tx: THREE.Texture) => ({ load: (_u: string, onLoad?: (t: THREE.Texture) => void) => { onLoad?.(tx); return tx; } }) as unknown as Pick<THREE.TextureLoader, "load">;
const failLoader = { load: (_u: string, _l?: unknown, _p?: unknown, onError?: (e: unknown) => void) => { onError?.(new Error("404")); return new THREE.Texture(); } } as unknown as Pick<THREE.TextureLoader, "load">;
const setup = () => {
  const prev = new THREE.Texture();
  const mat = new THREE.MeshLambertMaterial({ map: prev });
  return { prev, mat, owned: [prev, new THREE.Texture()] };
};

describe("mazeTextures", () => {
  it("configureImageTexture règle Repeat, sRGB et l'anisotropie demandée", () => {
    const tx = configureImageTexture(new THREE.Texture(), 8);
    expect(tx.wrapS).toBe(THREE.RepeatWrapping);
    expect(tx.wrapT).toBe(THREE.RepeatWrapping);
    expect(tx.colorSpace).toBe(THREE.SRGBColorSpace);
    expect(tx.anisotropy).toBe(8);
  });

  it("loadImageTexture résout null sans lever quand le loader échoue", async () => {
    await expect(loadImageTexture("textures/x.webp", failLoader)).resolves.toBeNull();
  });

  it("loadImageTexture résout la texture quand le loader réussit", async () => {
    const tx = new THREE.Texture();
    await expect(loadImageTexture("textures/x.webp", okLoader(tx))).resolves.toBe(tx);
  });

  it("swapMap remplace la map, libère l'ancienne et la retire de la liste", () => {
    const { prev, mat, owned } = setup();
    const next = new THREE.Texture();
    const disposed = vi.fn();
    prev.addEventListener("dispose", disposed);
    expect(swapMap(mat, owned, next, () => true)).toBe(true);
    expect(mat.map).toBe(next);
    expect(next.userData.shared).toBe(true);
    expect(owned).not.toContain(prev);
    expect(owned).toContain(next);
    expect(disposed).toHaveBeenCalledOnce();
  });

  it("swapMap libère la nouvelle texture si le cache a été vidé (alive=false)", () => {
    const { prev, mat, owned } = setup();
    const next = new THREE.Texture();
    const disposed = vi.fn();
    next.addEventListener("dispose", disposed);
    expect(swapMap(mat, owned, next, () => false)).toBe(false);
    expect(mat.map).toBe(prev);
    expect(disposed).toHaveBeenCalledOnce();
  });

  it("swapMap répété 50 fois garde une liste de 1 texture (pas de fuite)", () => {
    const { mat } = setup();
    const owned = [mat.map!];
    for (let i = 0; i < 50; i++) swapMap(mat, owned, new THREE.Texture(), () => true);
    expect(owned).toHaveLength(1);
    expect(owned[0]).toBe(mat.map);
  });

  it("wallImageAllowed refuse file: et accepte http: et https:", () => {
    expect(wallImageAllowed("file:")).toBe(false);
    expect(wallImageAllowed("http:")).toBe(true);
    expect(wallImageAllowed("https:")).toBe(true);
  });

  it("loadWallImage ne lance aucun chargement quand le protocole est file:", async () => {
    const { mat, owned } = setup();
    const load = vi.fn();
    await expect(loadWallImage("textures/x.webp", "file:", 1, mat, owned, () => true, { load })).resolves.toBe(false);
    expect(load).not.toHaveBeenCalled();
    await expect(loadWallImage("textures/x.webp", "http:", 1, mat, owned, () => true, okLoader(new THREE.Texture()))).resolves.toBe(true);
  });

  it("rectUvOffset décale V du linteau de v0/tile (porte) et de 0 pour un morceau pleine hauteur", () => {
    expect(rectUvOffset({ u0: 2, v0: 0 }, 4)).toEqual([0.5, 0]);
    expect(rectUvOffset({ u0: 2, v0: 2 }, 4)).toEqual([0.5, 0.5]);
    expect(rectUvOffset({ u0: 3, v0: 2 }, 3)).toEqual([1, 2 / 3]);
  });
});
