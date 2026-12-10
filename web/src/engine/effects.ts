import * as THREE from "three";

interface Fx { obj: THREE.Mesh | THREE.Line; life: number; max: number; v?: THREE.Vector3 }

/** Traceur et éclats d'impact : génériques, seules les couleurs viennent du thème (particleColors / tracerColor). */
export class Effects {
  private items: Fx[] = [];
  private readonly puff = new THREE.BoxGeometry(0.14, 0.14, 0.14);

  constructor(private scene: THREE.Scene, private particleColors: number[], private tracerColor: number, private reduced: boolean) {}

  setPalette(particleColors: number[], tracerColor: number) { this.particleColors = particleColors; this.tracerColor = tracerColor; }

  tracer(from: THREE.Vector3, to: THREE.Vector3) {
    const g = new THREE.BufferGeometry().setFromPoints([from, to]);
    const m = new THREE.LineBasicMaterial({ color: this.tracerColor, transparent: true });
    const line = new THREE.Line(g, m);
    this.scene.add(line);
    this.items.push({ obj: line, life: 0.12, max: 0.12 });
  }

  burst(at: THREE.Vector3) {
    const n = this.reduced ? 4 : 10;
    for (let i = 0; i < n; i++) {
      const color = this.particleColors[i % this.particleColors.length] ?? 0xffffff;
      const m = new THREE.Mesh(this.puff, new THREE.MeshBasicMaterial({ color, transparent: true }));
      m.position.copy(at);
      const v = new THREE.Vector3((Math.random() - 0.5) * 6, Math.random() * 5, (Math.random() - 0.5) * 6);
      this.scene.add(m);
      this.items.push({ obj: m, life: 0.5, max: 0.5, v });
    }
  }

  update(dt: number) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const f = this.items[i]!;
      f.life -= dt;
      if (f.v) { f.v.y -= 14 * dt; f.obj.position.addScaledVector(f.v, dt); }
      (f.obj.material as THREE.Material).opacity = Math.max(0, Math.min(1, (f.life / f.max) * 2));
      if (f.life <= 0) { this.remove(f); this.items.splice(i, 1); }
    }
  }

  private remove(f: Fx) {
    this.scene.remove(f.obj);
    if (f.obj instanceof THREE.Line) f.obj.geometry.dispose(); // le cube est partagé : libéré dans dispose()
    (f.obj.material as THREE.Material).dispose();
  }

  dispose() {
    this.items.forEach(f => this.remove(f));
    this.items = [];
    this.puff.dispose();
  }
}
