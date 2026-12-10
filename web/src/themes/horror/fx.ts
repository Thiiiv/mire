/** Effets DOM du thème : variable CSS --tension et coulures de sang en surimpression. Tout est retiré par dispose(). */
export interface HorrorFx {
  setTension(t: number): void;
  /** Fait couler quelques traînées de sang sur l'écran (statique si mouvement réduit). */
  bleed(): void;
  dispose(): void;
}

export function createHorrorFx(reducedMotion: boolean): HorrorFx {
  const root = document.documentElement;
  const layer = document.createElement("div");
  layer.className = "h-fx"; layer.setAttribute("aria-hidden", "true");
  document.body.append(layer);
  let last = -1; const timers = new Set<number>();
  return {
    setTension(t) {
      const v = Math.max(0, Math.min(1, t));
      if (Math.abs(v - last) < 0.004) return;
      last = v;
      root.style.setProperty("--tension", v.toFixed(3));
      root.classList.toggle("h-tense", v > 0.04);
    },
    bleed() {
      const n = 5 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const d = document.createElement("span");
        d.className = "h-fx__drip";
        d.style.left = `${6 + Math.random() * 88}%`;
        d.style.setProperty("--w", `${5 + Math.random() * 9}px`);
        d.style.setProperty("--len", `${14 + Math.random() * 30}vh`);
        d.style.setProperty("--delay", `${reducedMotion ? 0 : Math.random() * 0.5}s`);
        d.style.setProperty("--dur", `${2.2 + Math.random() * 1.8}s`);
        if (reducedMotion) d.classList.add("is-still");
        layer.append(d);
        const id = window.setTimeout(() => { d.remove(); timers.delete(id); }, reducedMotion ? 1600 : 6500);
        timers.add(id);
      }
    },
    dispose() {
      timers.forEach((id) => clearTimeout(id)); timers.clear();
      layer.remove();
      root.style.setProperty("--tension", "0");
      root.classList.remove("h-tense");
    },
  };
}
