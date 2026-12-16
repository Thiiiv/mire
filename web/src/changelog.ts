export type ChangeKind = "major" | "minor";
/** Capture WebP de 800×450 px dans web/public/news/ ; `src` est relatif à ce dossier (sans « .. » ni « / » initial). `alt` décrit ce que montre l'image. */
export interface Shot { src: string; alt: string }
export interface Change { kind: ChangeKind; text: string; shot?: Shot }
export interface Release { date: string; title: string; changes: Change[] }

export const KIND_LABEL: Record<ChangeKind, string> = { major: "Majeur", minor: "Mineur" };

/** Ajouter une entrée en TÊTE à chaque livraison visible (date unique, strictement décroissante). Rien ne le force : voir changelog.test.ts pour les garde-fous de forme. */
export const CHANGELOG: readonly Release[] = [
  {
    date: "2026-12-16",
    title: "Questions multiples plus claires, banque enrichie",
    changes: [
      { kind: "major", text: "Banques SI : 75 questions nouvelles (cartographie et inventaire, virtualisation et conteneurs, supervision, sauvegarde, zéro confiance, bastion, MFA, VPN, PKI…), toutes dans le mode Essentiel." },
      { kind: "major", text: "Mode Essentiel : 29 questions de plus y entrent, dont celles qui demandent de reconnaître un rôle, un concept ou une bonne pratique même quand un produit est nommé." },
      { kind: "major", text: "Questions à plusieurs bonnes réponses : un bandeau « Plusieurs bonnes réponses » avec compteur reste affiché, même bandeau de question replié, et les pastilles de lettre sont carrées et se cochent." },
      { kind: "minor", text: "Énoncés longs (tableau, code) : la molette les fait défiler pendant la visée, PgHaut et PgBas aussi, avec une indication à l'écran sur ordinateur." },
      { kind: "minor", text: "Les cartes de réponse sont orientées vers toi dès leur apparition." },
      { kind: "minor", text: "Ambiance Horreur, Arène : plus de plafond, les murs se perdent dans le noir et les longues réponses ne sont plus coupées." },
    ],
  },
  {
    date: "2026-12-13",
    title: "Mode Essentiel pour les révisions SI",
    changes: [
      { kind: "major", text: "Un mode « Essentiel » est actif par défaut pour les banques SI : il ne garde que les questions du cœur du programme, et tu peux basculer vers « Toutes » à tout moment depuis le menu." },
    ],
  },
  {
    date: "2026-12-12",
    title: "Un jeu plus vivant",
    changes: [
      { kind: "major", text: "Labyrinthe : les murs ont de vraies textures dessinées, dans les deux ambiances. Papier peint sombre et abîmé en Horreur, étoiles, nuages et formes pastel en Cartoon.", shot: { src: "labyrinthe-textures-cartoon.webp", alt: "Labyrinthe Cartoon : un mur tapissé d'étoiles, de nuages et de formes pastel, avec trois panneaux de réponse au-dessus de leurs portes." } },
      { kind: "major", text: "Labyrinthe, ambiance Horreur : la torche vacille, l'écran s'assombrit et rougit quand tu perds des vies, et une mauvaise réponse coupe la lumière un instant.", shot: { src: "labyrinthe-horreur-tension.webp", alt: "Labyrinthe Horreur : couloir sombre dont les bords de l'écran rougissent." } },
      { kind: "major", text: "Labyrinthe, ambiance Cartoon : une pluie de confettis fête une bonne réponse, un nuage « boing » sanctionne une mauvaise.", shot: { src: "labyrinthe-cartoon-confettis.webp", alt: "Labyrinthe Cartoon : des confettis colorés retombent devant les panneaux de réponse." } },
      { kind: "major", text: "Enchaîner les bonnes réponses s'entend : le son monte d'un cran à chaque série, et dans le Labyrinthe Cartoon les confettis se multiplient." },
      { kind: "minor", text: "Les tirs et les portes sonnent du côté où tu vises, et tes pas s'entendent quand tu marches." },
      { kind: "minor", text: "Ambiance Cartoon : couleurs plus chaudes et bords légèrement adoucis." },
      { kind: "minor", text: "Ambiance Horreur : les rayons de lune et la poussière en suspension sont enfin visibles.", shot: { src: "horreur-rayons-de-lune.webp", alt: "Pièce en ambiance Horreur : un faisceau bleuté de lune traverse la pièce, avec des grains de poussière." } },
      { kind: "minor", text: "Ambiance Cartoon : des particules flottent dans l'air et le soleil projette ses rayons.", shot: { src: "cartoon-particules-soleil.webp", alt: "Arène Cartoon : de petites particules colorées flottent devant les panneaux, sous un rayon de soleil." } },
    ],
  },
  {
    date: "2026-12-11",
    title: "Quatre réponses au maximum",
    changes: [
      { kind: "major", text: "Chaque question propose au plus 4 réponses : toutes les bonnes réponses sont gardées, complétées par des mauvaises tirées au hasard. Les questions qui ont plus de 4 bonnes réponses ne sont plus posées.", shot: { src: "quatre-reponses-cartoon.webp", alt: "Arène Cartoon : une question et quatre panneaux de réponse, de A à D." } },
    ],
  },
  {
    date: "2026-12-10",
    title: "Mire prend son nom",
    changes: [
      { kind: "major", text: "Mire a maintenant son nom et son logo, visibles dans le menu aux couleurs de chaque ambiance et dans l'onglet de ton navigateur.", shot: { src: "mire-menu-horreur.webp", alt: "Menu de l'ambiance Horreur avec le logo Mire en haut du panneau." } },
      { kind: "major", text: "Le jeu est en ligne : tu peux jouer depuis ton navigateur, sans rien installer, sur ordinateur comme sur téléphone." },
      { kind: "major", text: "Deux nouvelles banques de questions sont disponibles en ligne : SI Administration et SI Sécurité." },
      { kind: "major", text: "Horreur : l'éclairage est plus lisible dans l'Arène et dans le Labyrinthe, on voit mieux où l'on va.", shot: { src: "horreur-eclairage-arene.webp", alt: "Arène en ambiance Horreur : le sol, les bougies et les quatre panneaux de réponse sont lisibles." } },
      { kind: "minor", text: "Mobile : le curseur de volume reste dans le panneau du menu." },
      { kind: "minor", text: "Mobile, ambiance Horreur : la zone où tu glisses le doigt pour viser n'apparaît plus comme un voile gris." },
      { kind: "minor", text: "Labyrinthe : au fond d'un cul-de-sac, tu t'arrêtes à un mètre du mur, ce qui le rend moins flou." },
      { kind: "minor", text: "Labyrinthe : les encadrements de porte sont bien ajustés (le linteau ne dépasse plus)." },
      { kind: "minor", text: "Labyrinthe : les panneaux de réponse du mur de face tiennent entièrement dans ton champ de vision, y compris sur un écran 16:10." },
      { kind: "minor", text: "Labyrinthe : dans les alcôves des questions à réponses multiples, tu ne traverses plus le piédestal." },
      { kind: "minor", text: "Les bords sont plus nets (anticrénelage), aussi sur mobile et sur les machines modestes (qualité réduite)." },
    ],
  },
];

export const SEEN_KEY = "mire:changelog-seen";

export const latestDate = (): string => CHANGELOG[0]!.date;

/** Date ISO valide et réelle, sinon null (jamais d'exception : la valeur vient du stockage). */
export function parseSeen(raw: string | null): string | null {
  if (raw === null || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const d = new Date(raw + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return null; // avant toISOString(), qui lève sur une date invalide
  return d.toISOString().slice(0, 10) === raw ? raw : null; // rejette 2026-02-30, normalisé en mars
}

export const hasUnseen = (seen: string | null): boolean => seen === null || seen < latestDate();

export function readSeen(): string | null {
  try { return parseSeen(localStorage.getItem(SEEN_KEY)); } catch { return null; /* stockage bloqué */ }
}

export function markSeen(): void {
  try { localStorage.setItem(SEEN_KEY, latestDate()); } catch { /* stockage indisponible : on s'en passe */ }
}

/** « 10 décembre 2026 ». UTC pour que le jour ne dépende pas du fuseau. */
export const formatDate = (date: string): string =>
  new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "UTC" }).format(new Date(date + "T00:00:00Z"));
