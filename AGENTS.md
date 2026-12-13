# Mire : règles de travail pour les agents

Quiz de révision en FPS 3D. Monorepo npm : `shared` (Zod), `server` (Fastify + SQLite), `web` (Vite + Three.js, HUD en DOM). Deux thèmes (Horreur, Cartoon), trois modes (Arène, Labyrinthe, Contre-la-montre). Site : https://thiiiv.github.io/mire/ (GitHub Pages, publié à chaque push de `main`). Langue de travail : **français avec accents**. Architecture : `docs/ARCHITECTURE.md`, performances : `docs/PERFORMANCE.md`, reste à faire : `TODO.md`.

## Règles non négociables

- **Dépôt public** : n'y écrire aucun nom d'établissement ni de certification, aucune donnée privée de l'utilisateur (sujets d'examen, chemins personnels). Écrire « l'épreuve visée ». Le contrôle des noms interdits et l'état détaillé du travail sont dans le dossier privé de reprise de l'utilisateur, hors dépôt (voir en bas).
- **Demander avant** : push, création de dépôt, téléchargement de fichier (nom, source, taille), suppression irréversible. Une autorisation de push ne vaut que pour les commits déjà faits.
- **Tester avant de dire « fait »** : `npm test`, `npx tsc --noEmit -p shared`, `-p server`, `-p web`, et vérification à l'écran (Playwright, contexte isolé fermé à la fin) pour tout ce qui se voit. Dire ce qui n'a pas été vérifié.
- **Plan puis revue** : tout plan d'implémentation est relu par un agent neuf (chemin du plan + rôle « trouver ce qui ne va pas », sans liste ni conclusion), puis corrigé.
- **Processus** : ne tuer que ceux qu'on a lancés (par vrai PID). Ports de dev déjà utilisés : 5181-5216.
- Le répertoire de départ du shell est réinitialisé à chaque commande : utiliser des chemins absolus.

## Git

- Branche `main`. Fusion : `git merge --no-ff --no-edit` (le dépôt exige `merge.ff=only`).
- Commits non signés : `git -c commit.gpgsign=false commit -F fichier` (sinon `git merge` échoue : « failed to write commit object » ; refaire le commit avec cette option). Message écrit avec `printf` (jamais `cat`, aliasé), en français, ligne finale `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Identité locale : `Thiiiv <105984503+Thiiiv@users.noreply.github.com>`. Ne jamais mettre l'adresse électronique réelle dans une requête externe.
- Travail parallèle : un worktree par tâche dans `~/Documents/PROG/mire-wt/<nom>`, `npm ci` dedans, fusion par l'orchestrateur, puis suppression du worktree et de la branche. `rm` est aliasé en interactif : `command rm -rf`.
- Ne jamais stager `TODO.md` quand l'utilisateur l'a modifié sans le dire ; stager par chemins, jamais `git add -A`.

## Conventions du code

- Build statique : `npm run build:static --workspace web` (monofichier `web/dist-static/index.html` + dossiers de `web/public/` : `brand/`, `news/`, `textures/`). Banques statiques : `web/src/api/static-banks.json`. Chemins relatifs, valables sous `/mire/`.
- Notes de version : `web/src/changelog.ts` ; la **date d'une version est celle à partir de laquelle ses changements sont en ligne**, ordre strictement décroissant, captures WebP 800×450 ≤ 60 Ko dans `web/public/news/` (contrôlées par `changelog.test.ts`). Toujours une capture honnête ou aucune.
- Textures-images : `scripts/textures-webp.mjs` (conversion 1024², budget en octets), `scripts/seamless-check.mjs` (raccord), `web/public/textures/SOURCES.txt`. Toute texture doit être **seamless** (décalage de 50 % sans couture, test vitest). Réparer une couture avec Gemini : décaler l'image de 50 %, demander de réparer la croix centrale, décaler de nouveau, retester.
- Choix de réponse : au plus 4 (`shared/src/capChoices.ts`).
- Mode qualité : `?q=low|high`. `__arena` n'existe qu'en dev.

## Priorités et reprise

Voir `TODO.md`. Priorité absolue de l'utilisateur : **P0 mode simple SI** (niveau par question, mode « Essentiel » actif par défaut dans le menu), puis P1 onglet « Paramètres », puis P3 easter egg. Plan détaillé, état courant et fichiers de plan : `~/Documents/PROG/mire-prive/HANDOFF.md` (dossier privé, hors dépôt, ne pas le copier ici).
