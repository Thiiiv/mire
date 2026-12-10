# Mire — Performance

Objectif : le plus de FPS possible, donc la plus faible puissance requise, dans les 2 thèmes × 3 modes, desktop et mobile, **sans changer le rendu**.

## Limite de mesure (à lire d'abord)

Le Chrome automatisé n'a pas de GPU représentatif : les FPS bruts du banc ne valent rien (il plafonne à la fréquence d'écran, 60/120 Hz). On juge donc les grandeurs **indépendantes du GPU** : draw calls, triangles, géométries/textures/programmes, lumières, mémoire de textures, coût JS par image, temps de construction. Le coût de remplissage (lumières par fragment, overdraw, résolution, filtres CSS) est traité par raisonnement et par les gardes de qualité adaptative, **pas mesuré** ici. À mesurer sur un vrai poste : voir la fin.

## Banc reproductible

`web/src/perf/perf-lab.html` + `perf-lab.ts` (dev uniquement, aucun point d'entrée du build ne le référence). Il joue le **vrai jeu** (vrai chemin de code) dans une iframe pour chaque combinaison thème × mode × qualité (high : 1280×720 ; low : 390×844 avec `?q=low`), laisse tourner N secondes en balayant la vue, et relève : coût JS par image (début de boucle → fin de `renderer.render` : moyenne, p95, p99, part « update »), `renderer.info` (calls, triangles, géométries, textures, programmes), lumières, mémoire de textures estimée, allocation moyenne (heap, approximatif), temps de construction du monde et de la salle.

```bash
# terminal 1 : API ; terminal 2 : Vite
cd server && DATABASE_PATH=/tmp/perf.db SEED_FILE=./seed/questions.js PORT=3000 npx tsx src/index.ts
cd web && npx vite --port 5178 --strictPort
# navigateur : http://localhost:5178/src/perf/perf-lab.html?secs=5   (≈ 3 min)
# résultats : window.__perfResults (+ __perfDone) ; un seul cas : ?only=horror:arena:high
```

Outils de dev (supprimés du bundle de production par `import.meta.env.DEV`) : `?q=low|high` force la qualité, `?burn=30` simule un appareil lent (ms perdues par image), `window.__burn` idem à chaud, `?std=1` rend les matériaux horreur d'origine (comparaison de captures), `__arena.perfInfo()` / `snapshot()`.

## Résultats avant / après (qualité high, 1280×720 ; entre parenthèses : low)

| Cas | Draw calls | Géométries | Programmes | Coût JS/image (moy.) | Construction salle |
|---|---|---|---|---|---|
| Horreur · Arène | 172 → **142** (118 → 108) | 119 → 120 | 27 → 30 | 2,12 → **1,43** ms | — |
| Horreur · Labyrinthe | 69 → **29** (74 → 25) | 74 → 56 | 12 → 12 | 0,63 → 0,45 ms | 33 → **5** ms |
| Cartoon · Arène | 156 → **95** (87 → 71) | 161 → **96** | 14 → 14 | 1,16 → **0,90** ms | — |
| Cartoon · Labyrinthe | 84 → **27** (66 → 19) | 101 → 39 | 9 → 9 | 0,57 → 0,35 ms | 6 → 7 ms |

Contre-la-montre = Arène (même round). Triangles inchangés (horreur ≈ 11 k, cartoon ≈ 58 k à cause des coques de contour). Lumières inchangées (horreur 6 high / 2 low, cartoon 2). Les ms sont à ±0,2 ms de bruit (CPU partagé) : seuls les draw calls et la construction sont des gains nets. Hors GPU, la grande part du gain est ailleurs (voir « Retenu »).
Bundle : 1 JS de 886 ko (244 ko gzip) → app 289 ko (96 ko gz) + chunk `three` 598 ko (149 ko gz), mis en cache séparément (même total). Build statique (un fichier) : 1 021 ko (278 ko gz).

## Retenu

Rendu
- **Fusion de géométrie statique** (`gfx/mergeStatic.ts`, 1 mesh/matériau) : coque + encadrements + décor des salles du Labyrinthe ; décor mural/sol de l'arène horreur ; maisons, structures, coffres, lamas, ballons du cartoon (les groupes animés fusionnent leurs parties et animent le groupe). −40 à −70 % de draw calls.
- **Lambert au lieu de Standard** pour les surfaces mates de l'horreur (roughness ≥ 0,85, non métalliques) : le spéculaire PBR y est imperceptible mais coûte par fragment et par lumière (6 lumières en high). Les surfaces brillantes (sol 0,82, flaques, miroir, lustre) restent Standard : mesuré, le sol perdait son reflet de torche en Lambert. Captures A/B (`?std=1`) : moitié basse de l'image identique à ±2 niveaux de luminance.
- **Labyrinthe : textures/matériaux partagés entre salles** (cache `assets` par thème/qualité : murs, sol, plafond, états de porte, kit de décor horreur). Avant : 3 textures 512 px repeintes + ré-uploadées à chaque question (33 ms de construction en horreur → 5 ms) et kit de décor libéré/recréé à chaque salle.
- Battant de porte : 6 groupes de matériaux → 2 (6 → 2 draw calls par porte).
- **Résolution dynamique** (`engine/scene.ts`) : cadence mesurée par fenêtres d'1 s ; < 42 i/s pendant 2 fenêtres → ratio de pixels ×0,85 (plancher 0,75) ; remontée ×1,1 seulement après 10 fenêtres rapides et un retrait (20 s, doublé à chaque rechute). Testé avec `?burn=30` : 1,75 → 0,75 en ~15 s, remontée après ~20 s. Pose `html[data-perf="lite"]`.
- **Cadence de rendu par écran** : menu / fin / chargement à ~30 i/s (mesuré 46 images/1,5 s contre 180) ; **pause = scène figée, 0 rendu** (mesuré 0 image/1,5 s).
- MSAA coupé quand le ratio de pixels plafonné `prMax` ≥ 1,75 (`min(dpr, 2)` en « high », `min(dpr, 1,5)` en « low » : donc jamais coupé en « low », où le MSAA est toujours actif ; décidé une fois à la création du renderer, la résolution dynamique ne le retire pas). Coût GPU mobile non mesuré.

CSS / DOM
- Mode `lite` (mobile, ou résolution abaissée) : plus de `filter` plein écran sur le canvas WebGL (saturation/contraste liés à la tension), grain et vignette figés (calques animés = recomposition plein écran). En `full` le rendu est inchangé.
- Chronomètre du HUD : écritures DOM seulement quand le rendu visible change (≈ 11/s au lieu de 60/s) ; voile de fondu : seulement sur changement ; `drop-shadow(0 0 0)` sans effet supprimés (cartoon).

Boucle de jeu
- Zéro allocation par image : `Input.poll` réutilise son objet, plus de `{...move}`, rayon de visée sans `new Vector2`, listes de cibles en cache ; **raycast d'« inspect » seulement si la vue ou la position a changé** ; un seul raycast par tir ; matrices des panneaux figées (recalcul seulement pendant l'impulsion d'un tir).

Chargement : chunk `three` séparé (cache). Les polices du thème utilisent déjà `display=swap` + `preconnect`.

## Écarté ou non fait (et pourquoi)

- **Remplacer les lumières par des lightmaps / émissif** : changerait nettement le rendu (bougies qui vacillent, torche) ; les lumières high restent.
- **Ombres** : il n'y en a pas (déjà aucune ombre dynamique ; ombres « blob » en cartoon).
- **Fusion de l'arme horreur (19 petits meshes matcap) et du décor animé de l'arène** (poupées, berceau, télé…) : gain faible (peu de pixels, parties animées) pour une complexité réelle.
- **Découpage dynamique du thème inactif / des modes** : `buildWorld` est synchrone dans le contrat de thème ; le rendre async touche moteur, menu et build statique (un seul fichier, où le découpage est impossible) pour ≈ 100 ko de JS. Non rentable.
- **Audio** : 2 convolveurs (réverbe des effets + de la musique) en horreur ; raccourcir/mono-ifier les réponses impulsionnelles change le son sans mesure possible ici (pas de CPU audio mesurable en automatisation). Le planificateur à lookahead (timer 100–250 ms) est léger. À écouter/mesurer sur appareil faible avant de toucher.
- **Réduire les canvas de panneaux** (1024 px, ≈ 4 Mo chacun avec mipmaps) : le contrat de lisibilité impose ≥ 22 px de police à 1024 px.
- **Rendu à la demande en jeu** : la scène est animée en permanence (poussière, flammes, nuages) ; seuls menu et pause ont été limités.

## À mesurer sur un vrai poste

FPS réels et temps GPU (`EXT_disjoint_timer_query` / outils Chrome) horreur high sur portable intégré et mobile moyen ; coût du filtre CSS et du grain (couche « Rendering » de DevTools) ; effet de la résolution dynamique sur écran 2× ; CPU audio (réverbération) ; qualité perçue de Lambert vs Standard sur le sol/murs à la torche.

## Menu (correctif joint)

Le bouton principal est toujours visible : le panneau du menu a un en-tête et un pied fixes (bouton Jouer) et seul le corps défile ; deux colonnes dès 760 px. Mesuré (position du bouton dans la fenêtre) sur 320×568, 375×667, 390×844, 768×1024, 1024×768, 1280×720, 1920×1080 et 844×390, dans les deux thèmes ; boutons pause/fin visibles à 320×568 et 844×390 ; aucun défilement horizontal ; cibles ≥ 44 px.
