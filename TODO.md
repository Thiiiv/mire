# TODO visuel — Mire

Source : audit visuel du 2026-12-10 (Playwright, 1280x720, captures dans `/tmp/claude-1001/s/177495750433/scratchpad/shots/`, qui peut être purgé).
Chaque item pointe vers l'audit ; à recouper avec le code avant de corriger.

Légende type : **[C]** code/CSS/shader · **[2D]** image générée (Nano Banana) · **[3D]** modèle Blender (sculta)
Priorité : **P1** impact fort · **P2** moyen · **P3** finition

## Non vérifié par l'audit (à tester avant de conclure)

- [ ] Mode Contre-la-montre (supposé identique à l'Arène + timer)
- [ ] Mobile / tactile (joystick, boutons TIR et VALIDER)
- [ ] Ratios autres que 16:9
- [ ] Performance réelle (l'audit était en headless)
- [ ] Animations (l'audit n'a que des instantanés)
- [ ] Audio
- [ ] Labyrinthe en QCM multi-réponses (alcôves)
- [ ] Panneaux à texte très long (questions `tableMd`)

## A0. Retour utilisateur (vérifié à l'écran le 2026-12-10)

- [x] **[C]** Cartoon, panneaux : cadre noir `#0b0e14` autour des cartes (tranche `PANEL_RIM`) → tranche indigo `#2b2d5b` rentrée sous la carte, épaisseur 0,32 (`Theme.panelRim`, `engine/targets.ts`, `cartoon/index.ts`).
- [x] **[C]** Cartoon, texte des réponses plat → lettres blanches extrudées (contour indigo empilé en diagonale, `cartoon/paint.ts`), plafond de police `min(140, h*0.34)`. Extrusion dessinée dans le canvas, pas de géométrie 3D réelle (`TextGeometry` demanderait une police convertie).
- [x] **[C]** VALIDER énorme, cachait D/E et l'arme → 3 × 1,1 à y 0,6 (`layout.ts` `VALIDATE_LAYOUT`).
- [x] **[C]** Texte « VALIDER » cartoon extrudé comme les réponses.
- [x] **[C]** Horreur : cadre sombre `#0b0e14` qui débordait → tranche bois `#2a2017` de 0,22 m, rentrée sous le panneau (`horror/index.ts`).

## A. Lisibilité

- [x] ~~**P1 [C]** Horreur, Arène : texte des réponses mal coupé (indentation étrange, « Un / scientifique / remonte le… ») et tronqué (réponse C finit par « un à un »). Une seule taille de police par panneau, jamais de troncature, retours à la ligne propres. Voir `web/src/engine/fitText.ts:42`, `horror/paint.ts`.~~ **Faux positif** : `fitText` utilise déjà une seule taille par panneau et ajoute « … » s'il tronque ; « un à un » est la phrase complète ; l'indentation vient de la perspective des panneaux inclinés.
- [x] **P1 [C]** Cartoon, Arène : texte trop petit dans un panneau à moitié vide (plafond 66 px sur 1024). Plafond relevé à `min(104, h*0.3)` dans `cartoon/paint.ts`. L'écart A/B/C vu sur la capture vient surtout de la perspective. À revérifier à l'écran.
- [~] **P1 [C]** Horreur, Labyrinthe : panneaux sombres. Cause : le brouillard (`far: 13`) s'applique aux panneaux (`MeshBasicMaterial`). Brouillard désactivé sur les panneaux du labyrinthe (`engine/targets.ts`). Reste : panneaux B/D partiellement cachés sous le bandeau question, à revérifier à l'écran.
- [x] **P1 [C]** Horreur, Labyrinthe : bandeau question trop gros (jusqu'à 4 lignes), mange le haut de l'écran. Le compacter (rail) ou le réduire. Plafond `max-height` 30 dvh (au lieu de 38), bloc de code compact (`d92fd16`) ; Arène cartoon mesurée à 109-137 px sur 20 questions. Horreur et petits écrans non mesurés.
- [ ] **P1 [C]** Feedback : le panneau de résultat recouvre la moitié basse des panneaux de réponse quand le joueur regarde de côté. Le moteur ne tourne pas la caméra (l'auditeur visait via `__arena`) : avec la pose par défaut, les panneaux restent au-dessus. À trancher : laisser tel quel ou réduire `max-height` (`styles/base.css:288`). Le réticule passait aussi par-dessus le feedback : corrigé (ordre DOM dans `engine/hud.ts`).
- [x] **P1 [C]** Markdown dans le HUD : les ```` ``` ```` s'affichaient bruts (énoncé, `tableMd`, explication). Blocs monospace + code en ligne (`engine/questionText.ts`, `8188e0a`, `f95533b`). Reste : libellés de réponses (canvas) et liste « À revoir » de l'écran de fin, qui affichent encore les backticks bruts.
- [x] **P2 [C]** Horreur, éclairage global trop sombre (sol et fond presque noirs, scène sur 3-4 sources). Lumière d'appoint sur sol/murs, tone mapping. Fait : hémisphère 2,1 → 5 et brouillard plus clair (Arène), ambiance 0,5 → 1,7 et torche 48 → 70 (Labyrinthe), sans tone mapping (il toucherait le Cartoon). Non testé : mode « low », cul-de-sac, pics de tension.
- [x] **P2 [C]** Horreur : bouton « VALIDER » (QCM) énorme (non reproduit : pas de capture conservée ; `VALIDATE_LAYOUT` 4,4 × 1,6 à 7 m, `layout.ts:199`), hors proportion, police différente, seul élément néon dans un monde papier, coupé par le bord. Remettre à l'échelle, même police que les panneaux. **[2D]** texture d'enseigne optionnelle. Corrigé : VALIDER 3 × 1,1 (voir A0), partagé par les deux thèmes ; vérifié en horreur le 2026-12-10.
- [x] **P3 [C]** Cartoon : « ! » orphelin dans « Retente ta chance ». `text-wrap: balance` sur `.screen__title`. À revérifier à l'écran.

## B. HUD et menus

- [x] **P1 [C]** Cartoon : la pastille jaune n'était pas l'arme mais le toast vide, rendu visible par l'animation `cartoon-pop` (fill `both`) qui écrasait `opacity: 0`. Le toast utilise maintenant `hidden` (`engine/hud.ts`).
- [x] **P2 [C]** Cartoon, menu : titre « MIRE » chevauche le bandeau jaune du sous-titre ; titre blanc à contour fin, faible présence ; haut du menu trop serré. (line-height, marges) Fait (`.menu__head` gap/padding, commit 9c91e4d).
- [x] **P2 [C]** Horreur, menu : curseur de volume vert fluo qui détonne ; selects « outil de dev ». Slider rouge/sépia, selects en papier. Fait (piste sépia, pouce rouge, selects papier ; focus clavier visible corrigé, commit 3a3de47). Firefox (`::-moz-range-*`) non vérifié.
- [ ] **P2 [2D]** Horreur, menu et écran de fin : fond = grande carte grise sur noir/flou sombre, sans décor. Illustration de fond (manoir, couloir).
- [x] **P2 [C]** Horreur, écran de fin : carte grise sur fond flou, plat (titre jaune, chiffres rouges, boutons rouges). Fait en CSS : liseré rouge (défaite) ou ambre (victoire), commit 3a3de47. Le fond illustré reste en [2D].
- [x] **P2 [2D][C]** Cartoon, écran de fin : texte + pilule, sans mascotte, trophée, illustration, ni score animé. Illustration victoire/défaite, animation du score, confettis. Partiel : pop du score et confettis de victoire faits (9c91e4d, 5096c26) ; illustration/mascotte/trophée restent en [2D]. Victoire testée via DOM forcé, pas en jeu réel.
- [ ] **P3 [2D]** Icônes HUD : glyphes unicode (cartoon), texte seul (horreur). Jeu d'icônes par thème (vies, butin, combo, restantes, preuves, sang-froid, à élucider).

## C. Identité visuelle

- [x] **P2 [2D]** Logo « Mire » : logo mixte, variante Horreur, variante Cartoon, icône simplifiée et favicon (`web/public/brand/`, générés avec Nano Banana). Logo du thème affiché dans le menu. Reste : l'écran de fin n'affiche pas le logo ; le favicon à 32 px distingue mal les deux moitiés.
- [ ] **P3 [2D]** Illustration d'affiche / écran-titre par thème. (le logo existe, pas encore d'illustration de fond).
- [x] **P1 [C]** Hébergement : version statique sur GitHub Pages (https://thiiiv.github.io/mire/, workflow `.github/workflows/pages.yml`). Non vérifié : Labyrinthe, Contre-la-montre, tactile sur la version en ligne.

## D. Assets 3D et décor

- [ ] **P2 [3D]** Horreur, arme : pistolet en boîtes (`horror/weapon.ts:27-42`), blockout, aliasing, matcap uniforme, plus faible que le détecteur EMF. Modèle low-poly + texture usée. Rapide en [C] : bevels, normales lissées.
- [ ] **P2 [3D][2D]** Horreur, présences/fantômes : plans/sprites plats qui ressemblent à des artefacts (silhouette bas gauche, bandeau gris vertical, figure floue). Modèles 3D (spectre, mannequin) ou sprites IA crédibles.
- [ ] **P2 [3D]** Pas d'ennemi, mascotte ni boss dans aucun thème.
- [ ] **P2 [3D][2D][C]** Cartoon, Arène vide : pré vert uni, 4 panneaux au centre, arbres/ballons/maisons répétitifs, sans relief ni ombres. Props variés (arbres, maisons, ballons, nuages, tribune/podium), texture d'herbe, skybox peinte, ombres douces, variation d'échelle.
- [x] **P2 [C]** Cartoon, panneaux de réponse : cadre noir `#000` qui détonne avec le contour indigo `#2b2d5b` du reste ; style différent du panneau de question. Corrigé : tranche indigo (voir A0).
- [ ] **P3 [C][3D]** Cartoon, arme : cache une grosse zone en bas à droite ; lavande/menthe/rose sur fond menthe = faible séparation de valeur. Réduire/déplacer, contraster.

## E. Textures et Labyrinthe

- [ ] **P2 [2D][C]** Cartoon, Labyrinthe : papier peint répétitif à petite échelle (effet « boutons »), saturé, plafond vide. 4-6 variantes de textures, plafond.
- [ ] **P2 [C]** Cartoon, Labyrinthe : porte du milieu avec un tuyau noir qui dépasse à droite, panneau D coupé (FOV très large). Revoir FOV/géométrie.
- [ ] **P2 [C]** Cul-de-sac (les deux thèmes) : mur en gros plan flou/pixelisé (cartoon : franges verticales sur l'ombre = z-fighting/moiré ; horreur : papier peint étiré). Distance mini joueur/mur, mipmaps, anisotropic filtering.
- [ ] **P3 [C]** Horreur, Labyrinthe : en revenant d'un cul-de-sac, le battant ouvert passe à moins d'un mètre de la caméra et remplit la moitié de l'écran (face intérieure rouge à taches, dos brun avec chant orange lumineux, jusqu'à un aplat blanc éclairé par la torche). Préexistant : reproduit à l'identique sur `c3e5c5e` (avant le lifting) et sur `HEAD`, Chromium 1280×720, rendu logiciel, une salle par version. Pas causé par la torche reculée ni la distance mini. Piste : plafonner l'angle d'ouverture du battant quand le joueur est dans l'encadrement, ou le fondre.
- [ ] **P3 [2D]** Horreur : textures de papier basse résolution de près.

## F. Rendu global

- [ ] **P2 [C]** Aucun post-process : ni bloom, ni tone mapping, ni vignette 3D, ni aberration. Grain/vignette horreur en CSS plat. EffectComposer léger ; vérifier le coût sur mobile.
- [ ] **P3 [C]** Aliasing visible (pistolet horreur, bords des panneaux inclinés).
- [ ] **P3 [C]** Horreur : brouillard `THREE.Fog` seul, pas de profondeur de champ ni de lumière volumétrique.

## Ordre suggéré

1. Section A (lisibilité) et HUD (B, items P1/P2) : code seul, gain immédiat.
2. Section F (post-process, mipmaps) et E (textures, distance mur).
3. Section C et B (illustrations 2D) avec Nano Banana.
4. Section D (3D) avec sculta, le plus gros chantier.
- [x] **P1 [C]** Mobile (Firefox) : curseur de volume qui sortait du panneau (`.field--inline` écrasé par la règle de thème `.field`) et zone de visée tactile en voile gris en Horreur (`.touch-look` stylé comme le joystick). Corrigés, vérifiés dans Firefox et Chromium à 390×844 et 360×640. Non vérifié : vrai Android, glissement tactile réel, bouton VALIDER.
- [ ] **P1 [C]** Mobile : en portrait, le bandeau de question et le HUD (≈ 270 px) cachent la rangée haute de panneaux (A et B) tant qu'on ne regarde pas vers le haut. À compacter ou à replier par défaut sur écran tactile.
- [ ] **P3 [C]** Signalement de question : bouton dans le panneau de correction (et la liste « À revoir » de l'écran de fin) qui ouvre une issue GitHub préremplie (banque, sujet, énoncé, réponses, réponse du joueur) + modèle `.github/ISSUE_TEMPLATE/` « Question à corriger ». Limites : compte GitHub requis pour valider, questions sans identifiant stable (référence = banque + sujet + début de l'énoncé), signalements publics. Alternative sans compte : formulaire externe. Reporté, rien d'implémenté.
