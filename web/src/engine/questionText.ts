export interface TextPart { code: boolean; text: string }

/** Découpe un énoncé en texte et blocs ```code``` (la banque SI écrit le code en Markdown). Le tag de langage est ignoré. */
export function splitFences(text: string): TextPart[] {
  const parts: TextPart[] = [];
  text.split(/```[^\n]*\n([\s\S]*?)\n?```/).forEach((s, i) => {
    const t = i % 2 ? s : s.trim(); // pas de trim sur le code : l'indentation compte
    if (t) parts.push({ code: i % 2 === 1, text: t });
  });
  return parts;
}

/** Découpe un texte en morceaux et `code en ligne` (un seul niveau, pas de backtick imbriqué). Pas de trim : les espaces comptent. */
export function splitInline(text: string): TextPart[] {
  return text.split(/`([^`\n]+)`/).flatMap((s, i) => (s ? [{ code: i % 2 === 1, text: s }] : []));
}
