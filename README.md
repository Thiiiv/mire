<p align="center">
  <img src="web/public/brand/logo-mire.png" alt="Mire" width="320">
</p>

# Mire

Quiz de révision en FPS 3D : on vise la bonne réponse. Les questions vivent en base (SQLite), le jeu les récupère par API.
Deux ambiances graphiques interchangeables : **Horreur** et **Cartoon pastel** (logos : `web/public/brand/`). Trois modes : **Arène**, **Labyrinthe**, **Contre-la-montre**. Contrat technique complet : [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

Monorepo npm workspaces : `shared` (schémas Zod), `server` (Fastify + SQLite + Drizzle), `web` (Vite + Three.js, HUD en DOM natif).

## Jouer en ligne

**https://thiiiv.github.io/mire/**

C'est une version statique (un seul fichier HTML, banques embarquées, sans serveur), publiée sur GitHub Pages à chaque push sur `main` (workflow `.github/workflows/pages.yml`). Pour la produire en local : `npm run build:static --workspace web`, puis ouvrir `web/dist-static/index.html`.

## Démarrage en développement

Prérequis : Node 24.

```bash
npm install          # une seule fois, à la racine
npm run dev          # API sur :3000 + Vite sur :5173 (proxy /api → :3000)
```

Ouvrir http://localhost:5173. Au premier lancement la base est créée et remplie (banque `culture-generale`, 150 questions) si `AUTO_SEED=1` (défaut).

Sur ordinateur, le clic sur « Jouer » capture la souris (pointer lock) : ZQSD / WASD / flèches pour bouger, clic pour tirer, **E** pour valider une question à choix multiples, Espace / Entrée / clic pour passer au feedback suivant, Échap pour la pause. Sur écran tactile : joystick à gauche, glisser à droite pour viser, boutons TIR et VALIDER.

**Modes de jeu** (menu « Mode de jeu », mémorisé) : **Arène** (tir sur les panneaux), **Labyrinthe** (sans arme : une salle par question, on marche dans les portes ; une mauvaise porte est un cul-de-sac qui coûte 1 vie ; en choix multiples on retient des réponses dans des alcôves puis on franchit « Prochaine question »), **Contre-la-montre** (arène avec compte à rebours : 20 s + 0,1 s par caractère, max 45 s, bonus de points selon le temps restant). Le menu propose aussi un curseur de **volume** (mémorisé). Détails : `docs/ARCHITECTURE.md` §4bis.

En mode dev, un hook de test `window.__arena` est exposé (absent du build de production) : `unlock()`, `shootAt(i)`, `shootValidate()`, `deck()`, `goto(i)`, `panelRects()`, `mode()`, `round()`, `walkToDoor(i)`, `walkTo(x, z)`, `walkState()`, `timer()`, `setTimeLeft(s)`, `gpu()`… Il permet de jouer sans pointer lock (automatisation de navigateur).

## Scripts (racine)

| Commande | Rôle |
|---|---|
| `npm run dev` | API + front en parallèle |
| `npm run build` | build du front (`web/dist`) puis du serveur |
| `npm start` | sert l'API **et** `web/dist` sur :3000 |
| `npm test` | tests Vitest (serveur + web) |
| `npm run typecheck` | `tsc --noEmit` dans chaque workspace |
| `npm run seed` | (ré)importe `server/seed/questions.js` |

Le banc d'essai de thème est servi par Vite : http://localhost:5173/lab.html?theme=horror

Banc de performance (dev uniquement) : http://localhost:5173/src/perf/perf-lab.html?secs=5 — méthode, résultats et limites dans [docs/PERFORMANCE.md](docs/PERFORMANCE.md).

## Variables d'environnement (serveur)

| Variable | Défaut | Rôle |
|---|---|---|
| `PORT` | `3000` | port HTTP |
| `HOST` | `0.0.0.0` | interface d'écoute |
| `DATABASE_PATH` | `./data/mire.db` | fichier SQLite |
| `ADMIN_TOKEN` | non défini | active `POST /api/admin/banks` (16 caractères minimum) ; sans lui la route répond 404 |
| `TRUST_PROXY` | `0` | `1` derrière un reverse proxy (IP réelle pour le rate limit) |
| `SEED_FILE` | — | fichier de seed alternatif |
| `WEB_DIST` | `../web/dist` | dossier du front servi par Fastify |
| `AUTO_SEED` | `1` | remplit une base vide au démarrage |

## Banques de questions

Chaque question peut porter un niveau (`"essentiel"` par défaut, ou `"approfondi"`). Lorsque la banque contient des questions approfondies, le menu propose le mode **Essentiel** (actif par défaut) qui les écarte.

La version en ligne embarque les banques de `banks/` (SI Administration, SI Sécurité) et la banque de culture générale, dans `web/src/api/static-banks.json`. `node scripts/valider-banque.mjs banks/*.json` vérifie leur format.

## Ajouter une banque de questions

Une banque est un JSON au format `ImportBank` (schéma `ImportBank` dans `shared/src/index.ts`). Importer une banque dont le `slug` existe déjà **la remplace** (transaction).

```json
{
  "slug": "reseaux",
  "name": "Réseaux",
  "description": "Modèle OSI, TCP/IP, routage",
  "questions": [
    {
      "topic": "Modèle OSI",
      "type": "single",
      "text": "Quelle couche assure le routage des paquets ?",
      "explanation": "La couche 3 (réseau) route les paquets grâce aux adresses IP.",
      "choices": [
        { "label": "Couche 2 (liaison)", "correct": false },
        { "label": "Couche 3 (réseau)", "correct": true },
        { "label": "Couche 4 (transport)", "correct": false }
      ]
    },
    {
      "topic": "Modèle OSI",
      "type": "multi",
      "text": "Quels protocoles sont de la couche transport ?",
      "instruction": "Coche tout ce qui est vrai.",
      "choices": [
        { "label": "TCP", "correct": true },
        { "label": "UDP", "correct": true },
        { "label": "IP", "correct": false }
      ]
    }
  ]
}
```

Règles : `type` ∈ `single` | `multi` | `numeric` ; `single` et `numeric` ont exactement un choix correct, `multi` au moins un ; 2 à 8 choix ; `tableMd` (tableau markdown) et `instruction` sont optionnels. Les choix très longs (jusqu'à 600 caractères) sont gérés par l'affichage : le panneau 3D s'adapte, le texte complet apparaît dans le HUD quand on le vise.

Import via l'API (serveur lancé avec `ADMIN_TOKEN`) :

```bash
curl -X POST http://localhost:3000/api/admin/banks \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  --data @reseaux.json
# → { "slug": "reseaux", "questionCount": 2 }
```

## Ajouter un thème

1. Créer `web/src/themes/<id>/` avec un `index.ts` exportant un objet `Theme` (interface dans `web/src/themes/types.ts`) : `buildWorld`, `createWeapon`, `paintTarget`, `paintValidate`, `createSfx`, `labels`, `fontsHref`, `canvasFont`, couleurs de particules.
2. Importer son `theme.css` depuis `index.ts` ; le CSS est scopé `html[data-theme="<id>"]` et redéfinit les variables du contrat (`--c-bg --c-surface --c-surface-2 --c-ink --c-ink-dim --c-accent --c-accent-ink --c-ok --c-ko --c-warn --c-border --font-display --font-body --radius --border-w --shadow --focus-ring`).
3. Ajouter l'identifiant à `ThemeId` (`types.ts`) et l'objet au registre `THEMES` (`web/src/themes/index.ts`). Le menu propose automatiquement le nouveau thème.
4. `paintTarget` doit passer par `fitText` (`web/src/engine/fitText.ts`) : aucun texte ne doit déborder. Le moteur fournit des canvas au ratio du panneau (4 classes de hauteur selon la longueur du texte).
5. Tester sur `/lab.html?theme=<id>` puis dans le jeu complet.

Hooks optionnels du contrat que le moteur appelle : `WorldHandle.setTension/onAnswer`, `Sfx.setTension/setVolume`, et `Theme.maze` (MazeStyle : textures de murs/sol/plafond/portes, brouillard, lumières, `decorateRoom`) pour le mode Labyrinthe. `decorateRoom` reçoit un groupe centré à l'origine (sol en y = 0, portes sur les murs avant z = −d/2 et latéraux x = ±w/2) et peut exposer `room.userData.dispose()`.

Le moteur ne touche jamais un thème directement : il passe par `THEMES[id]`. `dispose()` doit retirer **tout** ce que `buildWorld` a ajouté (le moteur le rappelle à chaque changement de thème).

Contrat DOM pour l'habillage (classes stables) : `.screen` (`#menu #pause #end`), `.panel`, `.btn`, `.field`, `.select`, `.input`, `.segmented`, `.hud`, `.hud-question` (`__meta __text __instruction __table`), `.hud-lives > .life[data-full]`, `.hud-progress` (`--progress`), `.hud-stat[data-kind]`, `.hud-inspect`, `.hud-feedback[data-result]`, `.hud-toast`, `.crosshair`, `.touch-controls` (`.touch-stick .touch-look .touch-fire .touch-validate`), `.flash[data-result]`. Éléments ajoutés par le moteur : `.hud-question__body`, `.hud-question__toggle`, `.hud-btn`, `.hud-pause`, `.hud-error`, `.hud-help`, `.hud-bottom`, `.hud-stats`, `.screen__panel`, `.end__*`. Le moteur impose `position: absolute` aux calques du HUD (`!important`) et les centre par marges : un thème peut les restyler mais pas les repositionner dans le flux.

## Docker

```bash
ADMIN_TOKEN=un-secret-d-au-moins-16-caracteres docker compose up --build
```

→ http://localhost:3000 (API + front). La base est persistée dans le volume `mire-data` (`/data`). `ADMIN_TOKEN` est optionnel (sans lui, pas d'import par l'API).

## Qualité

`npm run typecheck`, `npm test` et `npm run build` doivent passer. Tests web : champ de vision NDC des panneaux (9 viewports du §8 + 2000×1100 + 2560×1080), générateur de salles du labyrinthe (portes disjointes, accessibles, panneaux lisibles), règles des portes (0 sélection, partielle, exacte, surplus, décocher, game over), collisions, temps/bonus du contre-la-montre, tension, calcul de disposition des panneaux (pas de chevauchement, 2 rangées au-delà du seuil, tous les viewports ciblés), `fitText` (jamais de débordement, troncature), client API (parsing Zod, erreurs en français), tableau markdown, forme des notes de version.

**Notes de version.** À chaque livraison visible par les joueurs, ajouter une entrée en tête de `CHANGELOG` dans `web/src/changelog.ts` : une date `AAAA-MM-JJ` unique et plus récente que la précédente, un titre, et des changements marqués `major` (Majeur) ou `minor` (Mineur), en français, à l'attention des joueurs. L'écran « Nouveautés » du menu les affiche ; `npm test` (`web/src/changelog.test.ts`) vérifie la forme, mais rien ne détecte un oubli.

**Captures dans les notes de version.** Tout changement qui modifie l'apparence du jeu devrait avoir une capture (champ optionnel `shot: { src, alt }`), à condition qu'elle montre vraiment ce que le texte décrit : sans image honnête, n'en mets pas. Produire : une partie dans le bundle statique ou `vite --mode static` (Chromium headless Playwright, 1280×720, aucun titre ni chemin privé à l'écran), puis `convert capture.png -resize 800x -strip -define webp:method=6 -quality 80 web/public/news/nom.webp`. Contraintes (vérifiées par `npm test`) : WebP avec perte de 800×450 px (16:9, rogner si besoin), 60 Ko au plus chacune, 400 Ko au plus pour le dossier `web/public/news/`, aucun fichier non référencé ; `src` est le nom du fichier dans ce dossier, `alt` décrit l'image. Les fichiers de `public/` ne sont pas inlinés dans le HTML monofichier : `npm run build:static` les copie dans `dist-static/news/`, à déployer avec `index.html` comme `brand/`.
