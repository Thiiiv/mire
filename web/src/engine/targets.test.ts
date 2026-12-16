import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { faceTo } from "./targets";

describe("faceTo : orientation des panneaux dès la première pose", () => {
  it("un panneau à matrices figées regarde le point visé dès le premier appel (pas au relayout suivant)", () => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1));
    mesh.matrixAutoUpdate = false; // comme les panneaux de targets.ts
    mesh.position.set(-9.78, 2.9, -0.66);
    const eye = new THREE.Vector3(0, 1.7, 12);
    faceTo(mesh, eye.x, eye.y, eye.z);
    const normal = new THREE.Vector3(0, 0, 1).transformDirection(mesh.matrixWorld);
    const toEye = eye.clone().sub(mesh.position).normalize();
    expect(normal.angleTo(toEye)).toBeLessThan(1e-6);
  });
});
