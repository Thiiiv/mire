/**
 * Mesure de raccord d'une texture répétable (niveaux de gris 8 bits, ligne par ligne).
 * h/v : saut moyen entre bords opposés / saut moyen entre voisins intérieurs (≈ 1 = raccord parfait).
 * winH/winV : pire moyenne absolue du saut sur une fenêtre de 32 px le long du bord (repère les cassures locales).
 * Seuils d'acceptation : h, v ≤ 1,5 et winH, winV ≤ 30. Copie volontaire dans scripts/seamless-check.mjs.
 */
export interface EdgeRatios { h: number; v: number; winH: number; winV: number }

const WIN = 32;

export function edgeRatios(gray: Uint8Array, w: number, h: number): EdgeRatios {
  const at = (x: number, y: number) => gray[y * w + x]!;
  const seam = (n: number, a: (i: number) => number, b: (i: number) => number) => {
    let sum = 0, worst = 0, win = 0;
    const d: number[] = [];
    for (let i = 0; i < n; i++) { const v = Math.abs(a(i) - b(i)); d.push(v); sum += v; }
    for (let i = 0; i < n; i++) { win += d[i]!; if (i >= WIN) win -= d[i - WIN]!; if (i >= WIN - 1) worst = Math.max(worst, win / WIN); }
    return { mean: sum / n, worst: n >= WIN ? worst : sum / n };
  };
  let nh = 0, ch = 0, nv = 0, cv = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w - 1; x++) { nh += Math.abs(at(x, y) - at(x + 1, y)); ch++; }
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w; x++) { nv += Math.abs(at(x, y) - at(x, y + 1)); cv++; }
  const sh = seam(h, y => at(w - 1, y), y => at(0, y));
  const sv = seam(w, x => at(x, h - 1), x => at(x, 0));
  return { h: sh.mean / (nh / ch || 1), v: sv.mean / (nv / cv || 1), winH: sh.worst, winV: sv.worst };
}
