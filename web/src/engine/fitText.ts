export interface FitOptions {
  maxW: number;
  maxH: number;
  fontFamily: string;
  weight?: string | number;
  /** Tailles en pixels canvas. */
  minPx: number;
  maxPx: number;
  /** Multiplicateur d'interligne, défaut 1.15. */
  lineHeight?: number;
}
export interface FitResult { lines: string[]; fontPx: number; lineHeightPx: number; truncated: boolean }

/** Découpe un mot trop long pour tenir sur une ligne. */
function breakWord(g: CanvasRenderingContext2D, word: string, maxW: number): string[] {
  const out: string[] = []; let cur = "";
  for (const ch of word) {
    if (g.measureText(cur + ch).width > maxW && cur) { out.push(cur); cur = ch; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

export function wrapLines(g: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const lines: string[] = []; let cur = "";
  for (const raw of text.split(/\s+/).filter(Boolean)) {
    const words = g.measureText(raw).width > maxW ? breakWord(g, raw, maxW) : [raw];
    for (const w of words) {
      const t = cur ? cur + " " + w : w;
      if (g.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/**
 * Trouve la plus grande taille de police qui fait tenir `text` dans maxW × maxH.
 * Si même minPx déborde, tronque avec « … » (truncated = true) : ne déborde JAMAIS.
 * Laisse g.font réglé sur la taille retenue.
 */
export function fitText(g: CanvasRenderingContext2D, text: string, o: FitOptions): FitResult {
  const lh = o.lineHeight ?? 1.15, weight = o.weight ?? 400;
  let size = o.maxPx, lines: string[] = [];
  for (; size >= o.minPx; size -= 2) {
    g.font = `${weight} ${size}px ${o.fontFamily}`;
    // Un mot qui ne tient pas sur une ligne ne doit pas être coupé au milieu tant qu'une police plus petite le ferait tenir.
    if (text.split(/\s+/).some(w => g.measureText(w).width > o.maxW)) continue;
    lines = wrapLines(g, text, o.maxW);
    if (lines.length * size * lh <= o.maxH) return { lines, fontPx: size, lineHeightPx: size * lh, truncated: false };
  }
  size = o.minPx; g.font = `${weight} ${size}px ${o.fontFamily}`;
  lines = wrapLines(g, text, o.maxW);
  const maxLines = Math.max(1, Math.floor(o.maxH / (size * lh)));
  const kept = lines.slice(0, maxLines);
  let last = kept[kept.length - 1] ?? "";
  while (last && g.measureText(last + "…").width > o.maxW) last = last.slice(0, -1);
  kept[kept.length - 1] = last.trimEnd() + "…";
  return { lines: kept, fontPx: size, lineHeightPx: size * lh, truncated: true };
}
