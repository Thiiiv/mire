# Feuille de route de Mire

Objectif : passer d'un jeu de révision occasionnel à l'outil qu'on ouvre chaque jour avant une épreuve. Les détails d'exécution et les cases à cocher sont dans `TODO.md` (section « Feuille de route »). Tout ce qui suit fonctionne sans compte ni serveur : les données restent dans le navigateur (`localStorage`).

Source : réflexion du 2026-12-16. Ce sont des hypothèses issues de ce que font les bons outils de révision, pas de retours mesurés des joueurs. À confirmer auprès de ceux qui testent le jeu.

## Axe 1 : réviser pour de bon (priorité haute)

1. **Revoir ses erreurs.** Les questions ratées reviennent plus souvent (répétition espacée) ; bouton « Rejouer mes erreurs » pour des parties courtes et ciblées ; la liste « À revoir » de l'écran de fin devient persistante d'une partie à l'autre.
2. **Examen blanc.** N questions, un chrono, pas de retour en arrière, une note et une correction à la fin, au format réel de l'épreuve (réponses uniques et multiples).
3. **Suivi par sujet.** Pourcentage de réussite par sujet, sujets faibles, progression dans le temps, compteur de jours avant l'épreuve et jauge « prêt à X % ».
4. **Sessions courtes et régulières.** Série de jours consécutifs, objectif du jour (par exemple 10 questions), rappel discret.

## Axe 2 : donner envie de revenir (priorité moyenne)

5. **Défi entre amis.** Un lien qui rejoue les mêmes questions et compare les scores, sans serveur (graine dans l'adresse). Un classement de promotion demanderait un serveur : hors périmètre pour l'instant.
6. **Progression visible.** Paliers, thèmes ou armes à débloquer, nouveaux décors, ennemis et boss.
7. **Installable et hors ligne.** Application installable sur téléphone, utilisable sans réseau, ergonomie tactile soignée (en portrait, le bandeau de question et le HUD cachent encore la rangée haute de cartes).

## Axe 3 : donner confiance dans le contenu

8. **Qualité des questions.** Bouton « signaler une question », lien de l'explication vers une fiche de cours, couverture complète du programme (lacunes comblées le 2026-12-16 : virtualisation et conteneurs, cartographie, supervision, sauvegarde, zéro confiance, bastion, MFA, VPN, PKI ; à surveiller ensuite).
9. **Transparence.** Dire clairement que les questions sont écrites pour Mire.

## Axe transversal : le « gap visuel » pour la prochaine version

Un saut de qualité visuelle net : modèles 3D (armes, présences, props), textures de sol et de plafond, illustrations de fond et d'écran de fin, icônes de HUD, ennemis, mascotte. Liste détaillée dans `TODO.md` (sections C, D, E).

## Ordre proposé

1. **Version A (révision)** : points 1, 2 et 3. Le plus utile pour réviser, faisable en stockage local, sans serveur.
2. **Version B (régularité et partage)** : points 4, 5 et 7.
3. **Version C (gap visuel et progression)** : points 6 et l'axe visuel, en parallèle de A et B dès que possible.
4. **Au fil de l'eau** : points 8 et 9.

Chaque version est livrée courte (deux à trois semaines au plus), avec une entrée de notes de version.

## Points à décider avec l'utilisateur

- Un classement commun (serveur, comptes) est-il souhaité, malgré le coût de mise en place et les données personnelles ?
- Faut-il un rappel (notification) ou seulement un compteur dans le jeu ?
- Que veulent les joueurs en premier ? Les interroger avant d'engager la version B.
