# Mire — Architecture

Quiz de révision en FPS 3D. Les questions, réponses et explications vivent en **base de données** ; le jeu les récupère par API. Deux thèmes graphiques interchangeables : **Horreur** (style Phasmophobia) et **Cartoon pastel** (style Fortnite, couleurs pastel).

## 1. Stack

| Couche | Choix | Pourquoi |
|---|---|---|
| Langage | TypeScript strict partout | Contrat typé de bout en bout |
| Monorepo | npm workspaces : `shared`, `server`, `web` | Un seul `npm install`, schémas partagés |
| Serveur | Node 24 + **Fastify 5** | Rapide, validation par schéma, `inject()` pour les tests |
| Base | **SQLite** (`better-sqlite3`) + **Drizzle ORM** + migrations drizzle-kit | Zéro service à installer, un fichier, WAL ; Drizzle = requêtes typées |
| Validation | **Zod** (paquet `@mire/shared`) | Mêmes schémas côté serveur et web |
| Front | **Vite** + TypeScript + **Three.js** (pas de framework UI : le HUD est du DOM natif) | Léger, un seul canvas |
| Tests | **Vitest** (serveur : API via `inject`, DB en mémoire ; web : utilitaires purs) | |
| Déploiement | Un seul conteneur : Fastify sert l'API **et** `web/dist` ; `Dockerfile` multi-étapes + `docker-compose.yml` avec volume pour la base | |

Dossier racine : `mire/`. Les **données de seed** sont dans `server/seed/questions.js` (`window.BANKS`) : questions de culture générale originales, sans lien avec des sujets d'examen.

## 2. Modèle de données (SQLite)

```
banks      id PK, slug UNIQUE, name, description NULL, created_at
topics     id PK, bank_id FK→banks ON DELETE CASCADE, name, UNIQUE(bank_id,name)
questions  id PK, bank_id FK, topic_id FK→topics, type TEXT CHECK in (single,multi,numeric),
           level TEXT CHECK in (essentiel,approfondi) DEFAULT 'essentiel',
           text, instruction NULL, table_md NULL, explanation NULL,
           numeric_answer REAL NULL, numeric_tolerance REAL NULL, numeric_decimals INT NULL,
           position INT, active INT DEFAULT 1, created_at
choices    id PK, question_id FK→questions ON DELETE CASCADE, label, is_correct INT, position INT
```
Index : `questions(bank_id, topic_id, active)`, `choices(question_id)`.
Les questions numériques sont stockées **comme les autres** : le seed génère 3 leurres plausibles une fois pour toutes (±1 pas, ±2 pas, ×2, ÷2… sans doublon, sans valeur négative si la réponse ne l'est pas, ≤ 1 si la réponse est ≤ 1 avec ≥ 2 décimales ; nombre de décimales lu dans la consigne « centième / 0,0001 près ») et les stocke comme choix ; `numeric_*` ne sert que de métadonnée.

## 3. API REST (préfixe `/api`, JSON)

Erreurs : `{ "error": { "code": "NOT_FOUND" | "BAD_REQUEST" | "UNAUTHORIZED" | "RATE_LIMITED" | "INTERNAL", "message": "…" } }` (message en français, jamais de stack).
Types : voir `shared/src/index.ts` (source de vérité).

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/api/health` | `{ ok: true, db: true }` |
| GET | `/api/banks` | `BankSummary[]` (questionCount = questions actives ; topics triés avec `count` et `essential`) |
| GET | `/api/banks/:slug/questions?topic=&limit=&level=` | `QuestionDTO[]` en **ordre aléatoire**, choix **mélangés**, **sans** `is_correct` ni `explanation`. `topic` et `level` (`essentiel` \| `approfondi`) optionnels. 404 si banque inconnue. `limit` défaut 20, max 200 |
| POST | `/api/questions/:id/check` body `CheckRequest` | `CheckResult` : `correct` si l'ensemble des `choiceIds` == ensemble des choix corrects ; `correctChoiceIds` ; `explanation`. 400 si un choiceId n'appartient pas à la question ; 404 si question inconnue/inactive |
| POST | `/api/admin/banks` header `Authorization: Bearer $ADMIN_TOKEN` body `ImportBank` | Crée ou **remplace** la banque `slug` (transaction). Les ids changent : une partie en cours sur cette banque reçoit 404 au `check` (le client affiche « banque mise à jour, relance la partie »). 401 si token absent/faux ; route désactivée (404) si `ADMIN_TOKEN` non défini. Réponse `{ slug, questionCount }` |

Sécurité : `@fastify/rate-limit` (global 120 req/min/IP, `check` 600/min car une classe peut partager une IP ; `TRUST_PROXY=1` derrière un reverse proxy pour lire la vraie IP ; le HUD affiche un message explicite sur 429), corps limité à 1 Mo (5 Mo admin), en-têtes de sécurité (CSP compatible Three.js + Google Fonts), CORS fermé (même origine ; proxy Vite en dev). L'anti-triche n'est **pas** un objectif (quiz de révision) : `check` révèle la bonne réponse après coup ; on évite seulement de l'embarquer dans le paquet de questions.

Config par variables d'environnement (Zod, valeurs par défaut sûres) : `PORT=3000`, `HOST=0.0.0.0`, `DATABASE_PATH=./data/mire.db`, `ADMIN_TOKEN` (optionnel, ≥ 16 caractères ; vide = désactivé), `TRUST_PROXY=0|1`, `SEED_FILE`, `WEB_DIST` (défaut `../web/dist`).

Seed : `npm run seed` lit `server/seed/questions.js` (150 questions, 13 thèmes ; banque `culture-generale`), convertit au format `ImportBank`, l'insère (idempotent : remplace la banque). Au démarrage, le serveur applique les migrations ; si la base est vide il lance le seed automatiquement si `AUTO_SEED=1` (défaut en dev et dans Docker).

## 4. Front : modules (`web/src`)

```
main.ts                 point d'entrée : charge thème, banques, monte le menu
api/client.ts           fetch typé (Zod parse des réponses), erreurs → messages français
engine/                 moteur de jeu, INDÉPENDANT du thème
  game.ts               machine d'états menu → ask → feedback → transition → end ; score, série, vies, minuteur, tension
  modes/                modes de jeu (§4bis) : registre index.ts, types.ts (ModeDef/Round), arenaRound.ts, mazeRound.ts,
                        mazeGen.ts (générateur de salles PUR), mazeLogic.ts (règles PURES des portes)
  layout.ts             disposition PURE des panneaux de l'arène + projection NDC (test du champ de vision)
  collision.ts          collisions PURES cercle/AABB (arène, salles, couloirs) ; timing.ts, tension.ts, scoring.ts : calculs PURS
  scene.ts              renderer, caméra, boucle, redimensionnement, cycle de vie du thème
  player.ts             position, collisions bornes, saut ; entrée clavier/souris/tactile
  input.ts              pointer lock (desktop) + contrôles tactiles (joystick gauche, glisser droit pour viser, bouton tir)
  targets.ts            création, layout et peinture des panneaux ; raycast
  fitText.ts            (fourni) découpe + réduction de police, jamais de débordement
  hud.ts                DOM du HUD (question, vies, score, feedback, inspect, toasts)
  screens.ts            menu, pause, fin, notes de version, sélecteurs banque/thème/nb questions
  audio.ts              AudioContext paresseux partagé
themes/                 types.ts (CONTRAT), index.ts (registre), horror/, cartoon/, stub.ts
styles/base.css         peau neutre basée sur les variables CSS du contrat §5
lab.html + src/lab.ts   banc d'essai de thème (fourni)
src/changelog.ts        notes de version (liste typée, plus récent en tête ; entrée à ajouter à chaque livraison visible ; captures optionnelles dans public/news/)
```

Le moteur n'importe jamais un thème directement : il passe par `THEMES[id]` de `themes/index.ts`. Le thème actif est mémorisé dans `localStorage` (try/catch) et appliqué par `document.documentElement.dataset.theme = id` + chargement de `theme.fontsHref`. Changer de thème en menu : `world.dispose()` puis `buildWorld()` du nouveau thème, sans recharger la page.

### Flux d'une partie
1. Menu : `GET /api/banks` → choix banque/thème (sujet)/nombre de questions/vies/ambiance (thème graphique).
2. `GET /api/banks/:slug/questions?topic&limit` → le paquet de la partie.
3. Pour chaque question : panneaux-réponses dans la scène ; le joueur tire. Simple : un tir = validation. Multiple : tir = coche/décoche, puis cible VALIDER ou touche E / bouton tactile. 
4. `POST /api/questions/:id/check` → feedback (correct/incorrect, bonne(s) réponse(s) mises en évidence, explication). Si le réseau échoue : message d'erreur dans le HUD + bouton « Réessayer », la partie n'est pas perdue.
5. Fin : mort (0 vie) ou victoire ; liste « À revoir » (textes des questions ratées).

## 4bis. Modes de jeu

Un mode = un `ModeDef` (`engine/modes/types.ts`) enregistré dans `MODES` (`engine/modes/index.ts`) ; le menu propose le sélecteur « Mode de jeu » (segmenté, mémorisé en `localStorage`). Les modes se combinent avec n'importe quelle banque, sujet et thème. `Game` gère tout ce qui est commun (API, score, série, vies, HUD, pause, fin, minuteur) ; le mode fournit un `Round` par question (espace 3D, tir ou portes, nettoyage complet). Ajouter un mode : étendre `ModeId`, écrire le `ModeDef` (+ un `Round` si l'espace 3D diffère).

| Mode | Arme | Réponse | Particularités |
|---|---|---|---|
| **Arène** | oui | tir sur un panneau (simple : immédiat ; multiple : coche/décoche puis VALIDER ou E) | mode historique |
| **Contre-la-montre** | oui | idem Arène | barre `.hud-timer` ; durée = 20 s + 0,1 s/caractère de la question, plafonnée à 45 s ; bonus `round(100 × tempsRestant/durée)` ; temps écoulé = réponse fausse sans choix (le jeu appelle `check` avec le 1er choix pour récupérer `correctChoiceIds`, `correct` est forcé à faux, la correction est révélée) |
| **Labyrinthe** | **non** (ni arme, ni tir, ni réticule, ni bouton TIR tactile ; joystick + zone de visée gardés) | on MARCHE dans une porte | voir ci-dessous |

### Labyrinthe (sans arme)
Une salle par question, générée par `generateRoom(seed, nbCaractèresParChoix, avecPorteSuivante)` (PUR, seedable, testé) : dimensions variables, une porte par choix sur les murs avant/gauche/droite (A, B, C… dans le sens horaire), panneau de texte au-dessus de chaque porte (mêmes classes de taille que l'arène, peint par `theme.paintTarget`), portes jamais superposées ni dans un angle, toujours accessibles. Repère de la salle : centre au sol, joueur à l'entrée côté +z regardant vers −z. Les portes sont **solides** tant qu'elles sont fermées ; contact = pousser la porte dans son encadrement.

- **Choix unique** : une mauvaise porte s'ouvre sur un **cul-de-sac** (court couloir sombre, mur au fond). **−1 vie dès l'ouverture** (une seule fois : la porte est bloquée, état `dim`, une fois le joueur revenu), série à 0 ; le joueur se déplace librement, entre, voit le fond et revient ; la porte se referme derrière lui. La bonne porte s'ouvre sur le couloir lumineux ; l'explication s'affiche alors (pas à chaque cul-de-sac) ; « Suivant » (ou Espace/Entrée) fait marcher le joueur jusqu'au bout du couloir avec un fondu vers la salle suivante. Il reste toujours au moins la bonne porte. Score : `100 + série` divisé par 2 par cul-de-sac (plancher 25 %).
- **Choix multiples** : la salle contient une porte par choix PLUS une porte « Prochaine question » (toujours sur le mur avant, style « porte ouverte lumineuse » du thème). Entrer dans une porte de réponse la **retient** (alcôve avec piédestal et repère jaune, le joueur revient, porte `selected`) ; y rentrer de nouveau la **décoche**. Autant de réponses retenues qu'on veut. **Valider = franchir « Prochaine question »** : sélection exacte → salle suivante ; sinon cul-de-sac (−1 vie), la sélection reste en place. Le HUD annonce « Choisis N réponses (k retenues) », sans dire lesquelles. Le nombre N et les verdicts viennent de `check` (appelé avec le 1er choix, résultat lu uniquement pour `correctChoiceIds`).
- Règles pures (états de portes, sélection, validation, game over) : `modes/mazeLogic.ts`. Collisions : zone marchable = union de rectangles (salle + couloirs des portes ouvertes), `collision.ts`.
- Apparence : `theme.maze` (MazeStyle). Le moteur construit murs (découpés autour des portes), sol, plafond (textures 512 px répétables `paintWall/paintFloor/paintCeiling`), encadrements (`doorFrameColor`), battants (`paintDoor` selon `DoorState`), brouillard / lumières / torche. `decorateRoom(room, rng, {w,d,h})` est appelé pour chaque salle (groupe centré à l'origine, sol en y = 0, portes sur les murs avant z = −d/2 et latéraux x = ±w/2 ; le fond z = +d/2 est plein) ; `room.userData.dispose?.()` est appelé à la libération. Qualité `low` : 2 lumières max (hémisphère + torche). Le brouillard est borné pour rester ≥ diagonale de la salle (panneaux toujours lisibles). Le monde d'arène du thème est désactivé pendant la partie (`stage.setWorldEnabled(false)`), donc `WorldHandle.setTension/onAnswer` ne sont pas appelés : la tension rapproche le brouillard du labyrinthe.
- `prefers-reduced-motion` : pas de fondu, portes et marche instantanées.

### Hooks du contrat de thème branchés par le moteur
- `tension t = 1 − (vies−1)/(viesMax−1)` borné [0,1] (1 si viesMax = 1) → `world.setTension(t)` et `sfx.setTension(t)` à chaque changement de vies et au début de partie (0 au retour au menu).
- `world.onAnswer?.(correct)` à chaque réponse (arène / contre-la-montre).
- Curseur de volume du menu (`input[type=range].input`, mémorisé) → `sfx.setVolume?.(v)`.
- `sfx.startAmbience()` au lancement de partie (geste utilisateur) et à la reprise ; `stopAmbience()` à la pause, en fin de partie et au menu.

## 5. Contrat d'habillage UI (CSS)

Le moteur construit le DOM avec des **classes sémantiques stables** ; `styles/base.css` fournit une peau neutre lisible ; chaque thème fournit `themes/<id>/theme.css` (importé par son `index.ts`), **scopé `html[data-theme="<id>"]`**, qui redéfinit les variables et peut re-styler n'importe quelle classe.

Variables (toutes définies par chaque thème) : `--c-bg --c-surface --c-surface-2 --c-ink --c-ink-dim --c-accent --c-accent-ink --c-ok --c-ko --c-warn --c-border --font-display --font-body --radius --border-w --shadow --focus-ring`.

Classes/éléments du DOM : `.screen` (`#menu #pause #end #news`), `.panel`, `.news-btn` (bouton du menu) avec `.news-dot` (point « nouveau »), `.news-panel`, `.news__list`, `.news__release`, `.news__date`, `.news__release-title`, `.news__changes`, `.news__change`, `.news__tag` (`data-kind="major|minor"`), `.btn` (`.btn--primary`, `.btn--ghost`), `.field`, `.select`, `.input`, `.segmented`, `.hud`, `.hud-question` (`.hud-question__meta .hud-question__text .hud-question__instruction .hud-question__table`), `.hud-lives` contenant N `.life` (attribut `data-full="true|false"`) ou `.hud-lives__count` si > 10, `.hud-progress` (`.hud-progress__fill`, largeur via `--progress: 0..1`), `.hud-stat` (`data-kind="score|streak|remaining"`), `.hud-inspect` (texte complet de la cible visée), `.hud-feedback` (`data-result="ok|ko"`), `.hud-toast`, `.crosshair` (masqué par `.hud.is-unarmed` dans les modes sans arme), `.hud-dock` (contient `.hud-inspect` puis `.hud-bottom`, en flux : aucun chevauchement), `.hud-timer` (`__fill`, `__label`, `data-urgent`), `.hud-fade` (fondu de transition), `.touch-controls` (`.touch-stick .touch-look .touch-fire .touch-validate`), `.flash` (`data-result`).

Contrainte de lisibilité : contraste ≥ 4,5:1 pour le texte, ≥ 3:1 pour les éléments d'interface ; `:focus-visible` visible ; `prefers-reduced-motion` respecté (pas d'animation décorative, pas de flicker).

## 6. Thèmes

Chaque thème implémente `Theme` (`web/src/themes/types.ts`) : monde 3D (`buildWorld`), arme (`createWeapon`), peinture des panneaux (`paintTarget`, `paintValidate`), sons procéduraux (`createSfx`, WebAudio, aucun fichier audio), libellés français, CSS.

### Horreur — style Phasmophobia
Maison hantée / lieu abandonné de nuit, réaliste-sombre : pièce/couloir/sous-sol, très sombre, **lampe torche** (SpotLight rattachée à la caméra, cône net, légère instabilité), brouillard dense, murs délabrés, papier peint décollé, meubles renversés, bougies, lumières qui clignotent par à-coups (désactivé si `reducedMotion`), poussière en suspension, ombres/silhouettes discrètes (jamais de jumpscare). Ambiance sonore : drone grave, craquements, souffle ; sons de tir/impact secs. HUD « équipement d'enquêteur » : vies = **santé mentale** (segments/ barre), question = **carnet de preuves** (papier sombre, police manuscrite/typewriter), grain de pellicule léger, vignettage. Panneaux-réponses = **cartes/pages de journal, planches clouées ou plaques rouillées** ; correct = lueur verte spectrale, faux = rouge sang séché. Palette sombre froide + lueur chaude de bougie ; accent = vert « EMF » ou orange torche. Polices : p. ex. `Special Elite` / `Cutive Mono` (texte), `Creepster` à éviter pour le texte long (titres seulement).

### Cartoon pastel — style Fortnite, couleurs pastel
Île low-poly lumineuse : herbe menthe, ciel dégradé pêche/lavande, nuages ronds, arbres/bâtiments chunky aux arrondis, **structures de construction** (murs/rampes de bois pastel), bus de bataille/ballon, lamas/coffres décoratifs (formes simples). Contours épais (outline par duplication de mesh inversé ou `EdgesGeometry`), ombrage cel (toon, `MeshToonMaterial` + gradient map 3 tons), animations rebondissantes (désactivées si `reducedMotion`). HUD « Battle-royale » : vies = **barre de santé + bouclier**, boutons obliques/épais à contour sombre, mini-badges, texte avec contour. Panneaux-réponses = **cartes de loot/rareté pastel** épaisses avec contour ; correct = vert menthe + étincelles, faux = corail. Palette pastel (menthe, pêche, lavande, ciel, jaune beurre, corail) avec contours bleu-nuit pour la lisibilité. Polices : p. ex. `Lilita One` / `Fredoka` / `Baloo 2`. Sons : bips cartoon, « pop », « ding » chaleureux.

Les deux thèmes doivent être **distinguables au premier coup d'œil**, cohérents du menu à l'écran de fin, et **performants** (cible : 60 fps sur un laptop intégré ; `quality: "low"` sur mobile : ≤ 2 lumières dynamiques, instancing, pas d'ombres, `devicePixelRatio` ≤ 1.5).

## 7. Affichage robuste (exigence centrale)

1. **Aucun texte ne déborde jamais** d'un panneau : `fitText` (réduction jusqu'à `minPx`, puis troncature « … »). Seuil de lisibilité : police canvas ≥ 22 px sur un canvas de 1024 px de large.
2. **Champ de vision (NDC)** : la disposition de l'arène est validée par projection des coins en coordonnées normalisées (`layout.ts: projectNdc`, comparée à `THREE.PerspectiveCamera` dans `layout.test.ts`) pour tous les viewports du §8 + 2000×1100 + 2560×1080 : tous les coins ont |x| < 1. Les panneaux libres de l'arène sont visibles des deux côtés (second plan retourné avec la même texture, tranche sombre pour l'épaisseur) ; le joueur n'a pas de collision avec eux, il ne peut donc pas s'y coincer.
2bis. **Panneaux à taille adaptative** (`engine/targets.ts`) : 4 classes selon la longueur du texte (≤ 24 / ≤ 60 / ≤ 120 / > 120 caractères) → hauteur monde 3,2 / 3,8 / 4,8 / 6,0 pour une largeur de 6,4 ; ratio du canvas identique à celui du panneau. Si le total dépasse la largeur d'arc confortable (≥ 5 choix ou ≥ 1 texte long), disposition sur **deux rangées**. Aucun chevauchement de panneaux (vérifié par test unitaire du calcul de layout).
3. **Panneau « inspect »** (`.hud-inspect`) : quand le réticule vise une cible, son **texte complet** s'affiche dans le HUD (défilable si besoin). Après réponse, le feedback liste le texte intégral des bonnes réponses.
4. **Question** : boîte `.hud-question` limitée à ~38 % de la hauteur d'écran, défilement interne, texte et tableau markdown (tableau défilable horizontalement) ; jamais de débordement horizontal de la page.
5. Les libellés avec très longs mots sont coupés (`wrapLines` coupe les mots trop longs).

## 8. Responsive

- Viewports cibles à tester : 320×568, 375×667, 390×844, 414×896, 768×1024, 1024×768, 1280×720, 1920×1080, + paysage téléphone 844×390.
- Aucune barre de défilement horizontale de la page (`overflow-x: clip` sur `html`/`body`). `100dvh` et `env(safe-area-inset-*)`.
- Écrans (menu, pause, fin) : colonne unique, `max-width`, défilement vertical interne si nécessaire, cibles tactiles ≥ 44 px.
- HUD compact en petit écran : question réduite/repliable (bouton), stats en ligne, aide clavier masquée ; en paysage téléphone, HUD sur les bords.
- **Tactile** (détecté par `(pointer: coarse)` ou premier `touchstart`) : joystick virtuel à gauche, glisser à droite pour viser, bouton TIR, bouton VALIDER (multi), pas de pointer lock. Desktop : pointer lock + clavier ZQSD/WASD/flèches, clic = tir. 
- FOV vertical adapté à l'aspect (portrait : FOV plus large). Rendu : `setPixelRatio(min(devicePixelRatio, quality==="low" ? 1.5 : 2))`, `resize` + `orientationchange`.
- Le layout 3D des panneaux dépend de l'aspect : en portrait, la distance des panneaux et leur arc sont recalculés pour qu'ils tiennent dans le champ de vision.

## 9. Qualité & livraison

- `npm run typecheck`, `npm test`, `npm run build` doivent passer à la racine.
- Tests serveur : banques, questions (pas de fuite de `is_correct`/`explanation`), `check` (simple, multi, mauvais choix, inconnu), import admin (auth), seed idempotent.
- Tests web : `fitText` (aucun débordement, troncature), calcul de layout (pas de chevauchement), client API (parsing Zod).
- Docker : `docker compose up` → http://localhost:3000, base persistée dans un volume.
- README racine : démarrage dev, scripts, variables d'env, format d'import d'une nouvelle banque de questions (JSON `ImportBank` + `curl` admin), ajout d'un thème.

## 10. Répartition du travail (agents)

| Agent | Périmètre exclusif (ne pas toucher le reste) |
|---|---|
| Serveur | `server/**`, `Dockerfile`, `docker-compose.yml`, `.dockerignore`, `server/seed/**` |
| Moteur web | `web/index.html`, `web/src/main.ts`, `web/src/api/**`, `web/src/engine/**` (sauf `fitText.ts` fourni, extensible sans casser l'API), `web/src/styles/base.css`, README racine |
| Thème Horreur | `web/src/themes/horror/**` |
| Thème Cartoon | `web/src/themes/cartoon/**` |
Fichiers partagés figés (ne pas modifier sans accord) : `shared/src/index.ts`, `web/src/themes/types.ts`, `web/src/themes/index.ts`, `web/src/themes/stub.ts`, `web/src/lab.ts`, `web/lab.html`, configs racine.
