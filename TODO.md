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

- [x] **[C]** Réponses limitées à 4 par question : `capChoices` (`shared/src/capChoices.ts`) garde toutes les bonnes réponses et complète avec des mauvaises tirées au hasard ; appelé par `pickQuestions` (serveur) et `getQuestions` (client statique). Aucune question écartée dans les banques actuelles. Vérifié à l'écran en Arène et Labyrinthe (cartoon, SI Sécurité). Reste : code mort possible pour 5-6 choix dans `layout.ts` (seuil « 5 choix ») et `mazeGen.ts`.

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
- [x] **P2 [C]** Cartoon, Labyrinthe : porte du milieu avec un tuyau noir qui dépasse à droite. Cause : le linteau dépassait de 0,15 m de chaque côté des montants (`pl.w + 0.9`, corrigé en `pl.w + 0.6`). Vérifié avant/après à l'écran en Cartoon 1280×720 (zooms sur le montant droit et le centre : cadre fermé, aucune barre isolée) ; Horreur 1280×720 et Cartoon 390×844 sans altération visible (Horreur trop sombre pour juger finement le cadre). Salles aléatoires : comparaison sur des portes équivalentes, pas pixel à pixel. Montants non épaissis (0,5 m de profondeur, pas confirmé comme défaut).
- [x] **P2 [C]** Labyrinthe : panneaux du mur de face coupés par le champ. La salle s'agrandit (pas de 0,5 m, plafond 40 m) jusqu'à ce que les panneaux de face tiennent dans le champ à 16:10 (|x| écran ≤ 0,94) et donc à 16:9. Vérifié à l'écran en Horreur 1280×800 (5 et 6 choix simulés : tous entiers, marge ≈ 3 % du demi-écran) et Cartoon 1280×720 (6 panneaux entiers), balayage de 42 000 salles à 16:10 : 0 panneau hors champ, profondeur max 25 m. Non vérifié : brouillard dans le pire cas (6 choix + « Prochaine question », non reproduit, d max observé 23,5 m).
- [ ] **P2 [C]** Labyrinthe : le panneau latéral coupé au spawn (D, Cartoon FOV très large) n'a pas été reproduit par capture ; les portes des murs latéraux sont hors champ au spawn par conception, non corrigé. Limites des portes de face : 4:3 et portrait (390×844, |x| ≈ 1,07) hors champ, non couverts (`frontPanelsMaxNdcX`).
- [x] **P2 [C]** Cul-de-sac (les deux thèmes) : mur en gros plan flou/pixelisé. Le joueur s'arrête maintenant à 1 m du fond (`END_VIEW_DIST`, mesuré 1,00 à 1,06 m) au lieu de 0,45 m : agrandissement de la texture murale 3,87 contre 8,6 à 1280×720 (pixel ratio 1) ; anisotropie maximale (jusqu'à 16) en « high » seulement ; torche Horreur reculée de 1,2 m (fini le blanc cramé : centre de l'image 104-124 contre 255) ; murs latéraux du couloir raccourcis de 0,25 m pour supprimer le recouvrement coplanaire. Vérifié à l'écran en Horreur et Cartoon, 1280×720 et 390×844. Non vérifié : effet de l'anisotropie aux angles rasants et franges verticales du Cartoon au zoom ×4 (par le code seulement) ; luminosité de la torche reculée sur une même salle avant/après.
- [ ] **P3 [C]** Cul-de-sac, Cartoon : toujours pixelisé de près à 1 m (texel ≈ 3,9 px, contours en escaliers atténués mais visibles). Reste : texture murale 1024 px (divise l'agrandissement par 2 ; demande un champ de taille de texture dans `MazeStyle` et l'adaptation des constantes de peinture absolues de l'Horreur).
- [x] **P2 [C]** Alcôve (QCM multiple) : le joueur traversait le piédestal. Il s'arrête maintenant contre sa face avant (`ALCOVE_END_GAP` = 1,7 m ; mesuré à 1,5 m du seuil pour un couloir de 3,2 m), vérifié par test et à l'écran (revue, Horreur et Cartoon, 1280 et 390). Limite : le repère jaune (≈ 300 px au centre à 1280) masque le fond, et en portrait le piédestal couvre le bas de l'écran.
- [ ] **P3 [C]** Horreur, Labyrinthe : en revenant d'un cul-de-sac, le battant ouvert passe à moins d'un mètre de la caméra et remplit la moitié de l'écran (face intérieure rouge à taches, dos brun avec chant orange lumineux, jusqu'à un aplat blanc éclairé par la torche). Préexistant : reproduit à l'identique sur `c3e5c5e` (avant le lifting) et sur `HEAD`, Chromium 1280×720, rendu logiciel, une salle par version. Pas causé par la torche reculée ni la distance mini. Piste : plafonner l'angle d'ouverture du battant quand le joueur est dans l'encadrement, ou le fondre.
- [ ] **P3 [2D]** Horreur : textures de papier basse résolution de près.

## F. Rendu global

- [x] **P2 [C]** Post-process : décision, pas d'EffectComposer (passe plein écran supplémentaire coûteuse sur mobile, gain visuel non démontré) ; tone mapping écarté ; la vignette Horreur reste en CSS (`body::before`). Mesure du rapport de luminosité sur les panneaux (1 = non assombri) : pire cas 0,802 à 1280×720 (question 10, panneau D) et 0,847 à 390×844 sur les 20 questions, coin d'écran 0,54 et 0,60 : ≥ 0,8 partout, donc inchangée. Cartoon sans vignette (1,0 partout). Non mesuré : panneaux du Labyrinthe (pas de `panelRects`, jugé à l'œil).
- [x] **P3 [C]** Aliasing visible (pistolet horreur, bords des panneaux inclinés) : MSAA activé aussi en qualité « low » (condition `prMax < 1,75`, `antialias` faux → vrai en low à 1280×720 et 390×844 ; « high » inchangé). Pistolet Cartoon 1280×720 : pixels intermédiaires sur les bords 0,03 → 0,62 (rangées) et 0,02 → 0,80 (colonnes) ; escaliers nets avant, bords lisses après (Horreur : jugé à l'œil, le grain CSS empêche la mesure). Non vérifié : bords de panneaux inclinés de l'Arène à part.
- [ ] **P2 [C]** Mobile : coût GPU du MSAA en « low » non mesuré (rendu logiciel seulement). À mesurer sur un vrai téléphone (cadence, ratio dynamique de `scene.ts`) ; retour arrière : l'ancienne condition `quality === "high" && dpr < 1.75`.
- [ ] **P3 [C]** Horreur : brouillard `THREE.Fog` seul, pas de profondeur de champ ni de lumière volumétrique.
- [ ] **P3 [C]** Horreur : fin du blackout brutal (la courbe `blackoutK` retombe à ~0,41 puis saute à 1 : paliers hérités de l'Arène, repris tels quels dans le Labyrinthe par R-H) ; lisser le retour, à tester avec la préférence de mouvement réduit et sans clignotement > 3/s.

## Ordre suggéré

1. Section A (lisibilité) et HUD (B, items P1/P2) : code seul, gain immédiat.
2. Section F (post-process, mipmaps) et E (textures, distance mur).
3. Section C et B (illustrations 2D) avec Nano Banana.
4. Section D (3D) avec sculta, le plus gros chantier.
- [x] **P1 [C]** Mobile (Firefox) : curseur de volume qui sortait du panneau (`.field--inline` écrasé par la règle de thème `.field`) et zone de visée tactile en voile gris en Horreur (`.touch-look` stylé comme le joystick). Corrigés, vérifiés dans Firefox et Chromium à 390×844 et 360×640. Non vérifié : vrai Android, glissement tactile réel, bouton VALIDER.
- [ ] **P1 [C]** Mobile : en portrait, le bandeau de question et le HUD (≈ 270 px) cachent la rangée haute de panneaux (A et B) tant qu'on ne regarde pas vers le haut. À compacter ou à replier par défaut sur écran tactile.
- [ ] **P3 [C]** Signalement de question : bouton dans le panneau de correction (et la liste « À revoir » de l'écran de fin) qui ouvre une issue GitHub préremplie (banque, sujet, énoncé, réponses, réponse du joueur) + modèle `.github/ISSUE_TEMPLATE/` « Question à corriger ». Limites : compte GitHub requis pour valider, questions sans identifiant stable (référence = banque + sujet + début de l'énoncé), signalements publics. Alternative sans compte : formulaire externe. Reporté, rien d'implémenté.

- [x] **P3 [C]** Notes de version dans le jeu (`web/src/changelog.ts`) : bouton « Nouveautés » dans le menu, panneau habillé par thème (Horreur et Cartoon), liste typée avec entrées « Majeur » / « Mineur » (deux versions, 2026-12-11 et 2026-12-10 ; 5 changements Majeur et 7 Mineur), point « nouveau » tant que la dernière entrée n'a pas été vue (`localStorage`, clé `mire:changelog-seen`). Vérifié à l'écran sur le bundle statique de production (`npm run build:static`, servi sous `/mire/`, Chromium headless Playwright, contexte isolé) : matrice Horreur et Cartoon × 1280×720, 390×844 et 844×390 (tactile émulé), menu avec point et panneau, sans débordement horizontal ; étiquettes Majeur et Mineur toutes visibles (liste défilée jusqu'en bas) ; dates en français ; focus initial sur « Retour » ; Échap et « Retour » rendent le focus à « Nouveautés » ; ordre de Tab réel (Jouer, Nouveautés, puis sortie de la page ; Maj+Tab depuis « Retour » atteint la liste) ; persistance (point à la première visite, absent après ouverture et rechargement, présent si la clé est effacée, plus ancienne ou corrompue, aucune erreur si `localStorage` est bloqué) ; changement d'ambiance puis ouverture ; partie, pause, retour au menu (panneau fermé) ; cohérence avec les écrans pause et fin ; console sans erreur, aucune requête ≥ 400. Limites : pas de vrai téléphone, Chromium seul (tactile émulé), rendu WebGL logiciel (SwiftShader), contraste des étiquettes calculé mais non mesuré sur capture ; en paysage 844×390 la liste n'a que 150 à 180 px de haut (elle défile). Limite de conception : penser à ajouter une entrée à chaque livraison visible, rien ne le force. Captures : champ optionnel `shot` (WebP 800×450, ≤ 60 Ko chacune, ≤ 400 Ko au total, `web/public/news/`, chemin relatif comme `brand/` donc valable sous `/mire/`), 3 entrées illustrées (menu avec logo, éclairage Horreur dans l'Arène, limite à 4 réponses) ; les autres n'ont pas de capture honnête (cul-de-sac, anticrénelage, panneaux du Labyrinthe : pas de prise de vue qui le démontre). Vérifié à l'écran sur le build statique sous `/mire/` : Horreur et Cartoon × 1280×720, 390×844 et 844×390, images chargées, bordure du thème, pas de débordement, console sans erreur, aucune requête ≥ 400 ; dossier `news/` présent dans `dist-static/`. Limites : pas de vrai téléphone, Chromium seul ; en paysage 844×390 l'image est réduite à 250 px de large pour tenir dans la liste.


## Propositions (priorité absolue, demandées par l'utilisateur)

- [x] **P0 [C]** Mode simple pour les révisions « Système d'information » (SI) : champ `niveau` (`"essentiel"` | `"approfondi"`) sur les questions, mode « Essentiel » actif par défaut dans le menu (avec bascule vers « Toutes ») pour filtrer les banques SI sur le cœur du programme, et validation via `npm run valider-banques` (également ajoutée au workflow Pages).
- [x] **[C]** (2026-12-16) Cartes de réponse orientées dès la pose (`faceTo()`), plafond Horreur remplacé par un vide sombre (Arène et Contre-la-montre), bandeau et pastilles carrées pour les QCM multiples, défilement des énoncés longs à la molette et PgHaut/PgBas. Non vérifié : Contre-la-montre, Firefox/Safari, vrai téléphone, build statique. Pistes : `cartoon/world.ts` appelle `lookAt` pour le soleil (même défaut possible) ; le drapeau multi passe par `themes/paintMode.ts` au lieu d'un champ `multi` dans `PaintTargetArgs`.
- [x] **[data]** (2026-12-16) +75 questions SI (toutes essentiel) ; 29 questions passent en essentiel (règle E6, effort attesté par un sujet de référence). Reste approfondi : ports à restituer, produit ou maquette, syntaxe fine, calculs, lecture de règles, détails, valeurs chiffrées.
- [ ] **P1 [C]** Onglet « Paramètres » avec réglage de la qualité graphique (aujourd'hui seulement `?q=low|high` dans l'adresse). Il peut aussi porter le mode simple.
- [ ] **P3 [C]** Easter egg sur les maps.

## Feuille de route (détail dans `ROADMAP.md`, demandée par l'utilisateur le 2026-12-16)

Ordre : version A (1-3), puis B (4, 5, 7), puis C (6 et gap visuel) ; 8 et 9 au fil de l'eau. Tout en stockage local, sans compte ni serveur.

### Version A : réviser pour de bon
- [ ] **P1 [C]** Revoir ses erreurs : stocker les questions ratées (banque + empreinte de l'énoncé), les faire revenir plus souvent (répétition espacée), bouton « Rejouer mes erreurs », liste « À revoir » persistante.
- [ ] **P1 [C]** Examen blanc : N questions, chrono, pas de retour en arrière, note et correction à la fin, format réel (réponses uniques et multiples).
- [ ] **P1 [C]** Suivi par sujet : réussite par sujet, sujets faibles, progression, compteur de jours avant l'épreuve (date réglable) et jauge de préparation.

### Version B : régularité et partage
- [ ] **P2 [C]** Série de jours consécutifs, objectif du jour, rappel discret.
- [ ] **P2 [C]** Défi entre amis : lien avec graine, mêmes questions, comparaison des scores, sans serveur.
- [ ] **P2 [C]** Application installable et hors ligne (manifeste, service worker), ergonomie tactile (voir l'item mobile plus haut).

### Version C : progression et gap visuel
- [ ] **P2 [C][3D]** Progression visible : paliers, thèmes ou armes à débloquer, nouveaux décors, ennemis et boss.
- [ ] **[2D][3D][C]** Gap visuel : voir l'item ci-dessous et les sections C, D, E.

### Au fil de l'eau
- [ ] **P2 [C]** Qualité des questions : signalement (item plus haut), lien explication vers fiche de cours, suivi des lacunes de couverture.
- [ ] **P3 [C]** Dire clairement que les questions sont écrites pour Mire (page « À propos »).
- [ ] **À décider** : classement commun (serveur, comptes) ? rappel par notification ou compteur seulement ? interroger les joueurs avant la version B.

- [ ] **[2D][3D][C]** Prévoir un « gap visuel » pour la prochaine version de Mire (demandé par l'utilisateur le 2026-12-16). Pistes déjà listées plus haut : modèles 3D (armes, présences, props, section D), textures sol et plafond, illustrations de fond et d'écran de fin (sections B et C), icônes de HUD.
