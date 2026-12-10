export interface MdTable { head: string[]; rows: string[][] }

const splitRow = (line: string): string[] => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(c => c.trim());
const isSeparator = (line: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);

/**
 * Lit un tableau markdown simple (en-tête, ligne `---`, lignes). Renvoie null si ce n'en est pas un : l'appelant
 * affiche alors le texte brut. On construit ensuite le DOM avec textContent (jamais innerHTML) : le contenu vient de l'API.
 */
export function parseMarkdownTable(md: string): MdTable | null {
  const lines = md.split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2 || !lines[0]!.includes("|") || !isSeparator(lines[1]!)) return null;
  return { head: splitRow(lines[0]!), rows: lines.slice(2).map(splitRow) };
}
