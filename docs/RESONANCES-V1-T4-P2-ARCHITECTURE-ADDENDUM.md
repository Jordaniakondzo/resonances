# Résonances V1 — T4-P2 : Addendum de conception architecturale

**Identifiant :** T4-P2-ARCH-01
**Version :** 1.0
**Date :** 15 novembre 2026
**Statut :** APPROVED — Décisions architecturales validées ; implémentation non autorisée
**Phase :** T4-P2 — Conception détaillée
**Document parent :** `docs/RESONANCES-V1-T4-DESIGN-CONTRACT.md`
**Rapport source :** T4-P1 — Rapport de faisabilité et de compatibilité, Claude Code
**Baseline déclarée :** `main`, commit `c36ec96be97958341341393deb26f756a1593047`, suivi du commit documentaire T4 signalé `8c028dd` (relation à vérifier).

---

## 1. Objet et portée

Cet addendum formalise les arbitrages techniques pris après l'inspection T4-P1.

Il a pour objectifs :

1. Résoudre les incompatibilités identifiées entre le socle Web T1 et les services publics T2.
2. Fixer les orientations techniques nécessaires à la réalisation de la Galerie minimale et du détail des Publications.
3. Préserver les garanties de sécurité, de visibilité et d'intégrité déjà acquises.
4. Définir les preuves attendues avant validation de T4.
5. Préparer le découpage des futurs mandats d'implémentation sans les autoriser.

Les décisions T4-D01 à T4-D05 du contrat parent restent inchangées.

Les décisions L0 D01–D06 ne sont pas rouvertes. Les fournisseurs médias, les fonctionnalités avancées de Galerie et les lectures publiques des Reflections restent hors du périmètre.

**Autorité :** les décisions ci-dessous ont été validées par le propriétaire du projet. Les recommandations techniques du rapport T4-P1 ne deviennent obligatoires que lorsqu'elles sont explicitement reprises dans cet addendum.

## 2. Résultat de l'inspection T4-P1

L'inspection en lecture seule de Claude Code conclut que T4 semble réalisable :

- sans migration PostgreSQL métier ;
- sans modification des contrats métier T2 ;
- sans nouvelle dépendance obligatoire identifiée ;
- en réutilisant les services publics et repositories existants.

Ces conclusions sont des constats d'inspection, pas des résultats de build ou de tests.

Le rapport T4-P1 précise qu'aucun test, build ou commande Git n'a été exécuté.

Les interfaces relevées comprennent :

- `listPublications({ locale?, limit? })` ;
- `getPublicationBySlug(slug, { locale? })` ;
- les vues PostgreSQL `public_read` ;
- le pool public en lecture seule utilisant `APP_DATABASE_URL`.

Ces interfaces constituent le point de départ technique. Leur compatibilité effective avec Next.js devra être démontrée.

## 3. Registre des décisions T4-P2

| ID | Sujet | Décision validée |
|---|---|---|
| T4-P2-D01 | Frontière Web | Liste blanche explicite du service T2, avec vérification transitive |
| T4-P2-D02 | Gestion des erreurs | `error.tsx` client minimal, exception ciblée |
| T4-P2-D03 | Preuve de retrait | Test d'intégration PostgreSQL + serveur Next.js + HTTP |
| T4-P2-D04 | Images | Étudier prioritairement l'intégration de `next/image` |
| T4-P2-D05 | Taille de Galerie | Conserver la limite initiale de 24 Publications |
| T4-P2-D06 | Responsive | Revue manuelle documentée, sans nouvelle dépendance obligatoire |
| T4-P2-D07 | Validation des URL | Extraire une règle partagée entre validation éditoriale et renderer |
| T4-P2-D08 | Fraîcheur | Rendu dynamique serveur et preuve HTTP du retrait |
| T4-P2-D09 | Sécurité Markdown | Tester le HTML final réellement produit |
| T4-P2-D10 | Référence Git | Vérifier le HEAD et la relation entre les commits documentaires |

Toutes ces décisions sont **VALIDATED**, sous réserve des modalités de réalisation et preuves explicitement indiquées.

---

## 4. T4-P2-D01 — Frontière entre Next.js et les services publics T2

### Constat

La garde actuelle `tests/web-boundaries.test.ts` interdit les dépendances PostgreSQL dans la fermeture transitive des imports atteignables depuis `src/app/`.

Or les services publics T2 reposent légitimement sur `pg`, Drizzle et `APP_DATABASE_URL`.

La règle initiale était appropriée pour T1, avant l'intégration des données. Elle doit désormais distinguer les accès serveur autorisés des dépendances privilégiées interdites.

### Décision

Autoriser explicitement un seul point d'entrée de lecture publique :

`src/services/public-publications.ts`

Cette autorisation est limitée à la consommation côté serveur.

La garde doit vérifier que ce module :

- n'introduit aucun chemin vers le moteur privé D03 ;
- n'importe aucun script d'import ou de migration ;
- ne dépend d'aucune fonction privilégiée ADR-B1 ;
- ne lit aucun secret autre que les paramètres de connexion publique strictement nécessaires ;
- ne devient pas importable depuis un Client Component ;
- n'autorise pas indirectement des accès arbitraires à `pg` ou Drizzle depuis les pages.

### Contraintes

L'exception doit être explicite et limitée.

Il est interdit de supprimer globalement les protections existantes ou d'autoriser tout module serveur simplement parce qu'il se trouve sous `src/`.

La vérification transitive doit rester effective et détecter les chemins privilégiés atteignables.

Le contrôle du bundle client complète les tests statiques, sans être présenté comme une preuve universelle de non-divulgation.

### Preuves attendues

- Cas positif : import serveur autorisé du service public.
- Cas négatif : import privilégié interdit.
- Cas négatif : import du service public par un Client Component.
- Vérification de la fermeture transitive.
- Vérification que le contrôle n'est pas rendu trivialement toujours positif.
- Contrôle du bundle client après compilation.

## 5. T4-P2-D02 — Gestion des erreurs Next.js

### Décision

Utiliser un `error.tsx` minimal conformément au mécanisme d'Error Boundary de Next.js.

Ce fichier constitue une exception explicite à la préférence pour les Server Components.

### Contraintes

Le composant :

- comporte `"use client"` uniquement lorsque nécessaire ;
- ne réalise aucune lecture PostgreSQL ;
- n'importe aucun service public ou privé ;
- n'affiche aucun secret ni détail technique sensible ;
- présente un message compréhensible ;
- propose une action de reprise appropriée ;
- conserve un comportement accessible au clavier.

Le test de frontière doit autoriser cette exception précisément, sans permettre arbitrairement `"use client"` dans toutes les pages.

Une page 404 demeure distincte d'une erreur technique.

### Preuves attendues

Vérifier le comportement en cas de panne de la base, l'absence de divulgation de `APP_DATABASE_URL` et la distinction entre absence de contenu et panne du service.

## 6. T4-P2-D03 — Preuve de retrait par intégration PostgreSQL et HTTP

### Décision

Retenir un test autonome fondé sur :

- une base PostgreSQL jetable dédiée ;
- le chargement contrôlé des fixtures ;
- un serveur Next.js pointant vers cette base ;
- des requêtes HTTP réelles ;
- une mutation du statut dans le contexte strictement isolé du test ;
- une vérification de la disparition publique.

### Scénario minimal

1. Préparer une Publication publique dans la base de test.
2. Vérifier sa présence dans `/galerie`.
3. Vérifier l'accès à `/galerie/[slug]`.
4. Passer son statut à `archived` avec un rôle de test autorisé.
5. Effectuer de nouvelles requêtes HTTP.
6. Vérifier sa disparition de la Galerie.
7. Vérifier que son ancienne route n'expose plus le contenu.
8. Inspecter les statuts HTTP et les en-têtes de cache pertinents.

La modification directe de statut est un mécanisme de fixture. Elle ne constitue pas un nouveau circuit éditorial de production et ne remplace pas l'import transactionnel D03.

### Contraintes

Le test doit utiliser exclusivement une infrastructure jetable.

Il est interdit de cibler la base de développement principale ou une base contenant des données réelles.

Le test doit nettoyer ses ressources et ne pas modifier les rôles ou données d'une instance non dédiée.

Aucun script général de publication ou de peuplement permanent n'est autorisé par cette décision.

## 7. T4-P2-D04 — Stratégie d'images et étude prioritaire de `next/image`

### Décision

Étudier prioritairement une intégration de `next/image` dans T4, au lieu d'adopter immédiatement une balise `<img>` classique comme solution définitive.

Cette orientation est motivée par les objectifs V1 de diffusion adaptée, de dimensions réservées, de performance et d'accessibilité.

**Elle ne constitue pas une autorisation de modifier le pipeline média D07 ni une obligation d'utiliser `next/image` sans démonstration de compatibilité.**

### Contraintes observées

Le rapport T4-P1 constate que les URLs des médias T3 pointent vers `media.example.test` et ne correspondent pas à des fichiers réels.

Ces URLs ne permettent pas, à elles seules, de valider le fonctionnement de l'optimiseur d'images Next.js.

Le contrat doit également respecter les limites de la vue publique, qui ne fournit pas nécessairement toutes les métadonnées nécessaires aux variantes responsive.

### Étude technique requise

Avant de fixer le composant final, vérifier :

1. Le comportement de `next/image` sur une fixture locale valide.
2. La représentation d'un média indisponible.
3. La réservation de l'espace à partir de dimensions connues.
4. Les contraintes d'URL autorisées.
5. La compatibilité des URLs retournées par T2.
6. La politique de chargement de l'image principale.
7. La différence entre métadonnées présentes en base et fichier effectivement disponible.
8. Les implications de l'optimisation pour les futurs médias distants.

La solution doit éviter toute autorisation globale et injustifiée des domaines distants.

Aucun domaine fictif de test ne doit être traité comme un hébergeur média public réel.

### Condition de choix

`next/image` sera retenu si son intégration est démontrée avec les fixtures contrôlées, sans affaiblir les frontières de sécurité ni inventer des métadonnées.

Si les contraintes rendent cette utilisation disproportionnée pour T4, Claude Code devra fournir :

- le problème technique précis ;
- la preuve ou la reproduction ;
- les alternatives ;
- le coût de chacune ;
- la recommandation minimale.

Un éventuel recours provisoire à `<img>` nécessitera alors un arbitrage explicite avant de devenir la solution retenue.

### Limites

Aucun pipeline définitif de variantes, fournisseur objet, recadrage automatique ou nouvelle migration média ne fait partie de cette décision.

## 8. T4-P2-D05 — Plafond de la Galerie

### Décision

Conserver la limite initiale de **24 Publications** fournie par le service T2.

Ne pas augmenter automatiquement cette limite à 100.

### Justification

T4 ne comprend pas encore la pagination ni le chargement progressif.

Augmenter arbitrairement le volume affiché ne résoudrait pas le problème de l'exploration complète d'un corpus plus important.

### Conséquences

La Galerie T4 est une présentation minimale et non exhaustive au-delà de 24 Publications.

Cette limite doit être documentée et ne doit pas être présentée comme une capacité finale de la Galerie V1.

Le tri déterministe `published_at DESC, id DESC` est conservé.

Aucun comportement de pagination non existant ne doit être simulé par une interface inactive.

## 9. T4-P2-D06 — Vérification responsive

### Décision

Utiliser une revue manuelle documentée pour T4, sans ajout obligatoire d'un framework de tests navigateur.

### Largeurs minimales

- 320 px
- 390 px
- 768 px
- 1024 px
- 1440 px

### Vérifications

Contrôler :

- l'absence de débordement horizontal non intentionnel ;
- la hiérarchie de lecture ;
- les titres longs ;
- les proportions et états d'erreur des images ;
- la navigation au clavier ;
- les indicateurs de focus ;
- les liens et zones interactives ;
- les alternatives textuelles ;
- les niveaux de contraste pertinents ;
- l'utilisation avec zoom et reflow ;
- la lisibilité des sections éditoriales.

### Limite de preuve

Une revue responsive manuelle ne constitue pas une certification complète WCAG.

Si un défaut critique ne peut être reproduit ou vérifié avec les outils disponibles, il doit être documenté. L'introduction d'un outil supplémentaire nécessitera une justification.

## 10. T4-P2-D07 — Validation partagée des URL

### Décision

Extraire une règle commune et pure de validation des destinations de liens, réutilisable par la validation éditoriale et par le renderer T4.

La règle doit préserver le contrat Markdown existant.

### Contraintes

- Ne pas élargir implicitement les protocoles autorisés.
- Ne pas accepter le HTML arbitraire.
- Ne pas importer le moteur privé D03 dans la couche Web.
- Ne pas modifier silencieusement les comportements du parseur éditorial.
- Garantir que les URL invalides demeurent inertes au rendu.

La fonction partagée doit être indépendante des accès PostgreSQL et des opérations d'import.

### Preuves attendues

Tests d'équivalence avec le contrat existant, couvrant notamment :

- HTTP et HTTPS ;
- `mailto` ;
- chemins absolus locaux autorisés ;
- ancres ;
- `javascript:` ;
- protocoles non admis ;
- antislashs ;
- caractères de contrôle ;
- chemins ambigus ;
- entités décodées.

Toute différence de comportement doit être documentée avant modification du validateur D03.

---

## 11. T4-P2-D08 — Rendu dynamique et fraîcheur des données

### Décision

Forcer un rendu serveur dynamique sur les deux routes T4 afin d'éviter leur génération statique involontaire au build.

L'option envisagée est :

```ts
export const dynamic = "force-dynamic";
```

Son utilisation exacte doit être confirmée avec la version Next.js et la configuration actuelle du dépôt.

### Contraintes

Les routes publiques ne doivent pas figer un instantané de PostgreSQL au build.

Leur comportement doit rester cohérent avec la visibilité calculée par la base au moment de la lecture.

Aucune politique d'invalidation complexe n'est introduite prématurément.

### Preuves attendues

- Build possible sans connexion éditoriale publique si la configuration prévue le permet.
- Lecture publique réalisée au moment approprié.
- Vérification HTTP du retrait.
- Vérification des réponses 404.
- Inspection des en-têtes de cache pertinents.
- Absence de fuite de brouillon ou contenu futur.

Ne pas ajouter de mécanisme de streaming ou de Suspense susceptible de compliquer les garanties de statut HTTP sans justification et tests associés.

**Une déclaration `force-dynamic` ne suffit pas à valider AC09 : la preuve doit provenir du comportement HTTP observé.**

## 12. T4-P2-D09 — Sécurité du HTML final

### Décision

La sécurité du renderer doit être vérifiée à deux niveaux :

1. Transformation du Markdown en représentation éditoriale contrôlée.
2. Rendu effectif de cette représentation en HTML par React.

### Architecture recommandée

Le rapport T4-P1 propose :

- une fonction pure TypeScript qui analyse les nœuds CommonMark et produit une représentation typée ;
- une couche React minimale qui transforme cette représentation en éléments de présentation.

Cette structure est recommandée, sans imposer prématurément son organisation exacte en fichiers.

### Exigences

Le renderer doit :

- utiliser une liste blanche explicite ;
- refuser ou neutraliser les nœuds non autorisés ;
- préserver l'échappement du texte ;
- revalider les liens ;
- ne jamais utiliser `dangerouslySetInnerHTML` pour le contenu éditorial ;
- ne pas activer MDX ;
- ne pas rendre du HTML brut provenant des colonnes PostgreSQL ;
- ne pas supposer que tout contenu présent en base est nécessairement issu de D03.

Le rendu des quatre sections doit respecter leur ordre éditorial.

### Tests minimaux

- HTML brut ;
- balises ressemblant à des scripts ;
- protocoles de liens interdits ;
- entités décodées ;
- images Markdown non autorisées ;
- HTML échappé ;
- code contenant des caractères HTML ;
- liens internes et externes autorisés ;
- sections dans leur ordre contractuel ;
- échappement des métadonnées.

Au moins un test doit inspecter le **HTML final réellement généré**, et pas seulement une représentation intermédiaire.

## 13. T4-P2-D10 — Vérification de la baseline Git

### Constat

Le rapport T4-P1 indique :

- commit de référence initial : `c36ec96be97958341341393deb26f756a1593047` ;
- HEAD déclaré pendant la consultation : `8c028dd`.

Claude Code n'a exécuté aucune commande Git et ne certifie donc pas cette relation.

### Décision

Avant le premier mandat d'implémentation, vérifier :

1. La branche active.
2. Le HEAD réel.
3. La relation d'ascendance entre les deux commits.
4. La présence du contrat T4 dans le commit documentaire.
5. L'absence de modifications étrangères dans le périmètre considéré.
6. La préservation du stash GitHub Desktop existant.

### Contraintes

La vérification doit être explicitement autorisée avant exécution des commandes Git correspondantes.

Elle reste en lecture seule et ne doit provoquer ni checkout, ni restauration, ni modification d'index, ni rebase.

Le contrat parent conserve sa référence historique. Le rapport de vérification pourra identifier séparément la baseline effective de T4-P3.

---

## 14. Matrice des réserves R1–R5

| Réserve | Résolution de conception | Preuve encore attendue |
|---|---|---|
| R1 — Intégration T2 | T4-P2-D01 | Build, tests de frontière et bundle |
| R2 — Markdown | T4-P2-D07 et D09 | Tests adverses et HTML final |
| R3 — Médias | T4-P2-D04 | Étude et démonstration `next/image` |
| R4 — Cache et retrait | T4-P2-D03 et D08 | Test PostgreSQL + HTTP |
| R5 — Baseline | T4-P2-D10 | Vérification Git autorisée |

Les orientations sont validées, mais les preuves techniques restent à produire.

Aucune réserve n'est considérée comme démontrée ou clôturée par la seule rédaction de cet addendum.

## 15. Découpage préparatoire T4-P3

Le découpage suivant est approuvé comme **structure de planification**, sans autoriser les travaux correspondants.

### S1 — Intégration et frontières serveur

Objectif :

- Faire évoluer la garde T1 de manière minimale.
- Autoriser le service T2 uniquement côté serveur.
- Préparer le rendu dynamique des routes.
- Définir le traitement des erreurs Next.js.
- Vérifier la résolution des imports TypeScript/JavaScript.

Validation :

- Tests de frontière positifs et négatifs.
- Vérifications de typage et compilation.
- Absence de chemin privilégié introduit.
- Absence de secret dans le bundle client.

### S2 — Renderer CommonMark

Objectif :

- Extraire la validation partagée des URL.
- Construire le renderer restreint.
- Préparer les sections éditoriales.
- Tester les entrées non autorisées et le HTML final.

Validation :

- Tests d'équivalence des URL.
- Tests adverses.
- Tests de rendu React/HTML.
- Aucun contenu exécutable provenant des documents.

### S3 — Pages et présentation

Objectif :

- Construire les composants minimaux de Publication.
- Intégrer `/galerie` et `/galerie/[slug]`.
- Afficher les médias selon la stratégie approuvée après étude.
- Ajouter les états vides, erreurs et 404.
- Appliquer le design system V1 avec CSS Modules.

Validation :

- Critères T4-AC01 à T4-AC08 applicables.
- Vérifications responsive.
- Navigation clavier.
- Build Web.

### S4 — Vérification de bout en bout

Objectif :

- Préparer les tests PostgreSQL + HTTP.
- Démontrer les règles de visibilité et de retrait.
- Vérifier les comportements d'erreur.
- Inspecter les réponses et le bundle final.
- Préparer le dossier de preuves pour Codex.

Validation :

- Critères T4-AC01 à T4-AC10.
- Tests pertinents exécutés.
- Revue indépendante CRITICAL.
- Aucun constat BLOCKING non résolu avant intégration.

Le travail S1/S2 peut être organisé indépendamment lorsque les interfaces sont stables. S3 dépend de leurs contrats et S4 vérifie l'ensemble.

Tout mandat devra préciser les fichiers autorisés, les modifications permises, les tests exigés et les interdictions Git.

## 16. Protocole de revue indépendante

La revue T4 reste de niveau **CRITICAL**, conformément à T4-D05.

Codex devra examiner :

- la conformité au contrat T4 et au présent addendum ;
- la portée réelle des modifications ;
- les frontières serveur/client ;
- la visibilité des Publications ;
- la sécurité du renderer et du HTML final ;
- la stratégie média ;
- les résultats PostgreSQL/HTTP ;
- la cohérence entre tests annoncés et preuves ;
- le risque de régression des garanties T1–T3.

Les constats utilisent les classifications d'`AGENTS.md` :

- **BLOCKING**
- **IMPORTANT**
- **SUGGESTION**
- **QUESTION**

Une revue interne effectuée sous l'orchestration de l'implémenteur ne remplace pas la revue indépendante Codex.

## 17. Discipline documentaire et Git

Le présent addendum est un document de conception.

Sa rédaction et son intégration documentaire ne constituent pas une autorisation d'implémentation.

Les opérations suivantes restent soumises à une autorisation distincte conformément à `AGENTS.md` :

- modifications de code ;
- migrations SQL ;
- modifications de privilèges ;
- commits ;
- merge ;
- push ;
- rebase ou réécriture d'historique ;
- suppression de branches ou worktrees.

Le dossier `sources/` demeure strictement en lecture seule.

Les commentaires du code et des scripts restent rédigés en anglais.

Aucune modification des décisions L0 ni extension implicite du périmètre V1 n'est autorisée.

## 18. État final et prochaine étape

**T4-P1 :** Inspection statique réalisée ; rapport reçu.
**T4-P2 :** Arbitrages architecturaux approuvés et formalisés dans le présent addendum.
**T4-P3 :** Implémentation non autorisée.
**T4-P4 :** Vérification non commencée.
**T4-P5 :** Revue indépendante non commencée.
**T4-P6 :** Clôture non commencée.

Avant le lancement de S1, le responsable du projet devra :

1. Intégrer et versionner cet addendum après vérification documentaire.
2. Confirmer la baseline Git effective dans le cadre d'une vérification autorisée.
3. Examiner les mandats d'implémentation préparés.
4. Autoriser explicitement le périmètre du premier mandat.

**Verdict : APPROVED FOR IMPLEMENTATION PLANNING — NOT AUTHORIZED FOR IMPLEMENTATION.**

Les choix de conception T4-P2 sont arrêtés. Leur réalisation et leurs preuves de conformité restent à produire.
