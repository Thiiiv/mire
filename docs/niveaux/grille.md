# Grille de classement des questions SI (`essentiel` | `approfondi`)

La grille classe chaque question sur **la nature de l'effort demandé pour trouver la bonne réponse**, observable dans la question seule (énoncé, choix, bonne réponse, `tableMd`, explication).

## Règles

### Approfondi

- **L5 Lecture de règles** : appliquer pas à pas un ordre de priorité ou une combinaison sur un jeu de règles fourni (ACL, table de pare-feu, ordre des GPO, droits partage + NTFS combinés, héritage). Toujours approfondi, jamais cas limite.
- **A5 Produit ou maquette** : la question n'a de sens que dans la maquette du cours ou pour un produit de niche (noms de serveurs du TP, simulateur réseau et ses commandes, pfSense, Squid/SquidGuard, WireGuard, Zabbix), quand le concept général n'est pas ce qui est testé.
- **A1 Calcul** : toute opération arithmétique ou binaire (broadcast, masque, wildcard, RAID, RPO/RTO chiffrés, volumes de sauvegarde, nombre de clés, SLA, compteurs, rôles FSMO d'une forêt). Toujours approfondi.
- **A2 Syntaxe fine** : choix qui ne diffèrent que par un paramètre, des guillemets, une variable automatique, une variante d'écriture ; commande propre à un équipement ; sémantique d'un langage de script (valeur de retour, erreurs, interpolation, code de sortie).
- **A3 Valeur à restituer** : numéro de port hors liste P, délai (y compris légal : les 72 h de notification RGPD sont A3), seuil, valeur par défaut, taille.
- **A4 Interne ou cas limite** : comportement dans une situation rare, état ou enchaînement de phases, procédure propre à un produit, réglage ou option d'un produit, règles fines d'un protocole, piège sur une borne ou « à un détail près ».

### Essentiel

- **E1 Concept ou rôle** : définir un concept, un objectif, un sigle ; donner **le rôle d'un composant nommé** d'un protocole ou produit courant (maître FSMO par sa fonction, ESP/IKE, OCSP, ticket Kerberos, trap/MIB/OID, type d'hyperviseur).
- **E2 Port repère** de la liste P = **22, 53, 80, 443, 3389**.
- **E3 Principe ou bonne pratique** appliqué à un cas simple, ordre de grandeur de bon sens face à des leurres absurdes.
- **E4 Lecture directe** d'une information visible dans un tableau ou une sortie fournie, sans ordre de priorité ni combinaison ; reconnaître la nature d'un fichier ou d'une sortie.
- **E5 Reconnaître l'outil** : choisir la commande ou cmdlet qui fait une tâche décrite, quand les choix sont des commandes **différentes** (autres outils, cmdlets inventées), jamais des variantes de la même.
- **E6 Effort attesté par un sujet de référence** : la bonne réponse se trouve en une étape de même nature que celles des sujets de référence disponibles de l'épreuve visée (reconnaître un rôle, un concept, une conséquence, une démarche, une bonne pratique ou le mécanisme adapté), même si la situation est moins courante, si le thème n'y figure pas encore ou si un produit est nommé dans l'énoncé. E6 prime sur `A4`, et sur `A5` quand ce qui est testé est le principe général et non le produit. Elle ne prime jamais sur `L5`, `A1`, `A2`, `A3` : aucun sujet de référence disponible ne demande de calcul, de lecture de règles combinées, de syntaxe fine, de port hors P ni de valeur chiffrée à restituer. En cas de doute entre E6 et `A4` ou `A5`, E6 : le mode Essentiel, actif par défaut, ne doit écarter aucune notion susceptible de tomber.

Aucune liste V : aucune valeur chiffrée n'est essentielle.

## Algorithme de décision (unique)

0. Si aucune de `L5`, `A1`, `A2`, `A3` ne s'applique et que `E6` s'applique : `regle: "E6"`, `level: "essentiel"`, `limite: false`.
1. Sinon, une règle approfondie s'applique à ce qu'il faut savoir pour trouver la bonne réponse : tester dans l'ordre `L5`, `A5`, `A1`, `A2`, `A3`, `A4` ; la première qui s'applique donne `regle`. Résultat : `level: "approfondi"`, `limite: false`.
2. Sinon, une règle essentielle s'applique (ordre `E1` à `E5`, la première donne `regle`) : `level: "essentiel"`, `limite: false`.
3. Cas limite, seul cas où `limite: true` : l'agent ne peut pas dire si un critère A tient (composant courant ou rare pour `A4`/`E1` ; commandes différentes ou variantes pour `A2`/`E5` ; produit de maquette ou concept général pour `A5`/`E1`), ou aucune règle ne s'applique (`regle: "X"`). Un doute entre `A4` ou `A5` et `E6` n'est pas un cas limite : `E6` l'emporte. Résultat : `regle` = le code A en doute (ou `X`), `level: "approfondi"` provisoire, la question part en relecture.

Un leurre technique ne rend pas une question approfondie si la bonne réponse se trouve par une règle E ; seul un piège qui porte sur la bonne réponse (borne, détail) relève de `A4`.

## Échantillon de 20 questions reclassées (ancres)

Référence `banque#index` (index 0). Les ancres servent de référence aux agents et sont exclues du double classement.

| # | Réf. | Sujet | Question (abrégée) → bonne réponse | Niveau | Règle | Justification |
|---|---|---|---|---|---|---|
| 1 | sec#86 | Port HTTPS | Port d'un serveur HTTPS → 443 | essentiel | E2 | 443 dans P |
| 2 | adm#133 | DNS CNAME | « intranet IN CNAME srv-web1… » signifie → alias | essentiel | E1 | rôle d'un enregistrement courant, sans règle de zone |
| 3 | adm#13 | AGDLP | Marie change de service, que modifier → son groupe global | essentiel | E3 | principe d'organisation de l'annuaire |
| 4 | adm#15 | Règle 3-2-1 | Original + 2 copies sur le même NAS → non, aucune copie hors site | essentiel | E3 | principe, pas de calcul |
| 5 | sec#31 | PCA et PRA | Bascule DFS sans coupure → PCA | essentiel | E1 | distinguer deux objectifs |
| 6 | sec#77 | Signature | Quelle clé signe → clé privée de l'émetteur | essentiel | E1 | concept de base |
| 7 | adm#27 | FSMO : maître RID | Pool de RID épuisé → maître RID | essentiel | E1 | rôle d'un maître FSMO par sa fonction |
| 8 | adm#29 | FSMO : commande | Afficher les détenteurs des rôles → `netdom query fsmo` | essentiel | E5 | quatre outils différents |
| 9 | adm#72 | Lecture de droits | Droits d'un membre d'un seul groupe, tableau fourni | essentiel | E4 | lecture directe d'une ligne, sans combinaison |
| 10 | sec#82 | Certificat : validité | Le 10/12/2026, pourquoi refusé → expiré | essentiel | E4 | date lue dans le tableau |
| 11 | adm#0 | Port SMB | Port d'un partage Windows → TCP 445 | approfondi | A3 | 445 hors P |
| 12 | sec#33 | RGPD | Délai de notification à la CNIL → 72 h | approfondi | A3 | délai légal chiffré |
| 13 | adm#8 | Calcul de sous-réseau | Broadcast de 10.0.20.64/26 → 10.0.20.127 | approfondi | A1 | calcul binaire |
| 14 | adm#187 | Import-Csv : -Delimiter | CSV à points-virgules → `Import-Csv $Csv -Delimiter ';'` | approfondi | A2 | variantes d'une même commande |
| 15 | adm#190 | Out-Null | Pourquoi `\| Out-Null` dans une fonction → la sortie s'ajouterait au retour | approfondi | A2 | sémantique du langage |
| 16 | adm#26 | FSMO : retrait d'un contrôleur | Avant l'arrêt définitif → transférer les rôles | essentiel | E6 | rôles FSMO attestés, choisir la bonne démarche en une étape |
| 17 | adm#18 | Adresses privées | Adresses RFC 1918 (172.32.0.1 piège) | approfondi | A4 | piège sur la borne 172.16/12, qui porte sur les bonnes réponses |
| 18 | sec#2 | Lecture d'ACL | Quelle ligne décide du sort du ping → ligne 4 | approfondi | L5 | ordre d'une ACL |
| 19 | sec#44 | Deny par défaut | Paquet sans règle, que fait pfSense → abandon sans réponse | approfondi | A5 | bloquer ou rejeter, propre au produit |
| 20 | sec#111 | Cisco : securityk9 | Activer le module de sécurité du routeur → `license boot module c1900 …` | approfondi | A5 | commande de licence du simulateur |
