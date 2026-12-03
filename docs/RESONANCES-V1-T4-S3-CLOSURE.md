# Résonances V1 — T4-P3/S3 : Clôture technique des pages publiques

**Identifiant :** T4-S3-CLOSURE  
**Version :** 1.0  
**Statut documentaire :** APPROVED — 3 décembre 2026  
**Statut technique :** ACCEPTED WITH RESERVATIONS  
**Date d'acceptation technique :** 3 décembre 2026  
**Baseline :** `60af9d32c6fbd23832c9a1752506297278d2f430`  
**Branche :** `main`  
**Candidat accepté :** S3-R1 — 39 fichiers  
**Verdict indépendant final :** APPROVED WITH RESERVATIONS

## 1. Objet

Ce document formalise la clôture technique de la sous-tranche T4-P3/S3 de Résonances V1, consacrée aux pages publiques Galerie et Publication.

Il consigne :

- les réalisations acceptées ;
- les décisions architecturales préservées ;
- les résultats de qualification ;
- les conclusions des revues indépendantes ;
- les constats fermés ;
- les réserves maintenues ;
- les limites des preuves disponibles ;
- les conditions d'intégration Git ;
- les prérequis des interventions suivantes.

Cette clôture concerne exclusivement S3.

Elle ne constitue ni une clôture globale T4, ni une qualification PostgreSQL, ni une autorisation de déploiement ou de diffusion publique de l'interface.

## 2. Références d'autorité et de qualification

### 2.1. Documents d'autorité du projet

La clôture s'appuie sur les documents suivants, versionnés ou destinés à être versionnés dans le dépôt Résonances :

- AGENTS.md ;
- RESONANCES-V1-SPECIFICATION.md ;
- RESONANCES-V1-L0-DECISIONS.md ;
- RESONANCES-V1-DATA-CORE.md ;
- RESONANCES-V1-EDITORIAL-CONTRACT.md ;
- RESONANCES-V1-T4-DESIGN-CONTRACT.md ;
- RESONANCES-V1-T4-P2-ARCHITECTURE-ADDENDUM.md ;
- RESONANCES-V1-T4-S1-CLOSURE.md ;
- RESONANCES-V1-T4-S2-IMPLEMENTATION-CONTRACT.md ;
- RESONANCES-V1-T4-S2-CLOSURE.md ;
- RESONANCES-V1-T4-S3-IMPLEMENTATION-CONTRACT.md, v1.0 APPROVED ;
- RESONANCES-V1-T4-S3-NOTES.md.

Ces documents constituent le socle documentaire durable du projet.

### 2.2. Références de qualification et décisions du propriétaire

Les références suivantes ont contribué à l'acceptation technique de S3 :

| Référence | Nature | Conservation |
|---|---|---|
| Rapport T4-P3/S3-A — FEASIBLE WITH ARBITRATIONS | Inspection de faisabilité | Fichier Markdown local dans docs/audits/, hors commit |
| Décisions approuvées S3-B | Arbitrages du propriétaire | Historique de pilotage ChatGPT ; décisions consolidées dans le contrat opérationnel S3 |
| Rapport d'implémentation S3-C | Rapport de Sonnet 5.5 | Historique Claude Code et rapport transmis au pilotage ; résultats documentés dans les notes S3 |
| Rapport indépendant S3-D — CHANGES REQUIRED | Revue indépendante Codex | Historique Codex et rapport transmis au pilotage |
| Rapport correctif S3-R1 et son complément | Rapport de remédiation Sonnet 5.5 | Historique Claude Code et rapport transmis au pilotage ; résultats documentés dans les notes S3 |
| Rapport indépendant S3-D1 — APPROVED WITH RESERVATIONS | Contre-revue indépendante Codex | Historique Codex et rapport transmis au pilotage |
| Décision d'acceptation technique S3-E | Décision explicite du propriétaire | Historique de pilotage ChatGPT ; décision formalisée dans le présent document |
| Manifestes d'intégrité S3-C, initial R1 et final R1 | Références d'intégrité | Rapports historiques et dossiers de preuves conservés hors dépôt |

Cette liste identifie les références ayant effectivement contribué à la qualification et à la décision d'acceptation. Elle ne constitue pas un inventaire de fichiers disponibles dans le dépôt Git.

Certains rapports et certaines décisions ne sont conservés que dans les historiques des conversations de ChatGPT, Claude Code ou Codex, ou dans les copies transmises entre ces environnements.

Leur disponibilité sous forme de fichier autonome n'est pas systématiquement garantie.

### 2.3. Disponibilité des preuves et gouvernance documentaire

Les références doivent être distinguées selon leur nature :

- documents d'autorité versionnés ou destinés à l'être ;
- rapports locaux volontairement exclus du versionnement ;
- rapports et décisions conservés dans les historiques des agents ;
- manifestes, journaux, captures et autres preuves conservés hors dépôt.

Le rapport S3-A demeure conservé localement dans :

`docs/audits/T4-P3-S3-A-FEASIBILITY-60af9d3.md`

Il reste hors candidat versionnable, conformément à la décision du propriétaire.

Les preuves détaillées de qualification R1 sont conservées dans le dossier externe :

`resonances-evidence/s3-r1/`

Les historiques de conversation ne sont pas présumés accessibles automatiquement d'un agent à l'autre.

Pour toute intervention ultérieure, le propriétaire ou le dispositif de pilotage transmet les références nécessaires lorsqu'elles ne sont pas directement accessibles dans l'environnement de l'agent chargé de l'intervention.

L'absence d'une référence dans le dépôt Git ne constitue pas, à elle seule, une anomalie documentaire.

En revanche, l'impossibilité d'accéder à une preuve nécessaire à un contrôle obligatoire doit être signalée. Aucun agent ne doit prétendre avoir consulté, comparé ou vérifié une référence indisponible.

Les notes S3 et le présent document consolident les conclusions techniques utiles à la continuité du projet. Ils ne remplacent pas les rapports originaux lorsqu'une vérification précise exige leur consultation.

La présence d'une référence dans ce document n'autorise pas son ajout au dépôt.

Aucune copie systématique des historiques de conversation, rapports d'agents ou preuves brutes n'est exigée pour la clôture S3.

## 3. Historique de réalisation

| Intervention | Résultat |
|---|---|
| S3-A | Inspection de faisabilité réalisée |
| S3-B | Douze arbitrages approuvés |
| Contrat opérationnel | Version 1.0 approuvée |
| S3-C | IMPLEMENTED — READY FOR CRITICAL REVIEW |
| S3-D | CHANGES REQUIRED |
| S3-R1 | REMEDIATED — READY FOR TARGETED CRITICAL RE-REVIEW |
| S3-D1 | APPROVED WITH RESERVATIONS |
| S3-E | ACCEPTED WITH RESERVATIONS |

L'acceptation S3-E intervient après la résolution du constat bloquant F07, le traitement des autres constats retenus et la régularisation de la continuité des preuves d'intégrité.

L'intégration Git demeure une opération distincte.

## 4. Périmètre réalisé

S3 fournit :

- la route publique `/galerie` ;
- la route publique `/galerie/[slug]` ;
- les composants serveur de présentation ;
- la lecture exclusivement fondée sur le service T2 ;
- l'intégration du renderer CommonMark S2 ;
- la présentation des médias selon une politique local-first ;
- la navigation publique minimale ;
- les états de présentation nominale et dégradée ;
- les adaptations responsive ;
- la chaîne de tests Web TSX ;
- l'extension restrictive des frontières S1.

Les fonctionnalités hors périmètre T4 ne sont pas introduites.

Aucune évolution du modèle de données, des privilèges, du circuit d'import D03 ou du service T2 n'est requise par S3.

## 5. Décisions S3-B réalisées

| ID | Décision retenue |
|---|---|
| S3-D01 | Routes minces et composants serveur spécialisés |
| S3-D02 | next/image local-first |
| S3-D03 | Politique média positive restrictive |
| S3-D04 | Galerie en grille régulière responsive |
| S3-D05 | Publication structurée en quatre sections |
| S3-D06 | Métadonnées éditoriales en texte React échappé |
| S3-D07 | Locale française et navigation minimale |
| S3-D08 | Rendu dynamique et cache conservateur |
| S3-D09 | États distincts et assainissement des erreurs |
| S3-D10 | Identité visuelle et tokens alignés |
| S3-D11 | Chaîne de qualification Web dédiée |
| S3-D12 | Extension restrictive des frontières S1 |

Les douze décisions restent applicables après S3-R1.

La correction F07 renforce S3-D09 sans remettre en question les autres décisions architecturales.

## 6. Architecture acceptée

Les routes publiques consomment les interfaces de lecture existantes de T2.

Les composants de présentation utilisent des props structurelles minimales et ne constituent pas un nouveau mécanisme d'accès aux données.

Le détail utilise une fonction `readPublication` partagée entre la page et `generateMetadata`.

Cette fonction emploie `cache()` de React avec l'intention d'une mémoïsation limitée au rendu serveur.

La déduplication effective sur les lectures PostgreSQL et l'absence de réutilisation entre requêtes restent à démontrer en S4.

Les deux routes déclarent `force-dynamic`.

Aucun cache persistant de données, mécanisme de génération statique des Publications ou système de revalidation planifiée n'est introduit.

Le prefetch des liens est désactivé.

Ces dispositions sont compatibles avec l'objectif de retrait éditorial, mais ne constituent pas une preuve HTTP de ce retrait.

## 7. Intégration éditoriale et visuelle

La Galerie conserve l'ordre fourni par T2, avec une limite de 24 Publications.

La note de limite est affichée uniquement lorsque 24 éléments sont reçus.

Une Publication dont le titre est nul ou blanc conserve sa carte et son lien avec la mention « Publication sans titre ».

Le détail conserve les quatre sections contractuelles :

1. Observation.
2. Évocation.
3. Réflexion.
4. Question ouverte.

Le point d'intégration du renderer S2 est `buildSections()` dans :

`src/components/editorial/PublicationSections.tsx`

Les quatre sections sont rendues séparément par la façade S2.

Les titres H2 sont produits par S3.

Les métadonnées sont rendues en texte échappé.

Les erreurs internes du renderer ne sont pas artificiellement masquées.

Les choix visuels acceptés comprennent :

- Playfair Display et Inter ;
- palette existante préservée ;
- largeur maximale de 1360 px ;
- gouttière mobile minimale de 20 px ;
- largeur de lecture de 68ch ;
- rayon d'image de 8 px ;
- ratio de carte 3:2 ;
- proportions originales du média de détail lorsqu'elles sont connues.

L'harmonisation typographique des apostrophes reste différée.

## 8. Sécurité des médias

S3 utilise une politique local-first fondée sur `next/image`.

Les destinations admissibles sont limitées aux chemins locaux conformes sous `/media/`, avec les formats JPEG, PNG et WebP.

La politique positive est détaillée dans les notes S3.

Les bornes supplémentaires sont provisoirement acceptées :

- longueur maximale de 200 caractères ;
- quatre répertoires au maximum ;
- dimensions connues valides de 1 à 20 000 pixels.

Ces bornes constituent des restrictions de présentation T4. Elles ne modifient ni le modèle MediaAsset ni les règles métier D03.

Les destinations refusées ne sont pas transmises aux mécanismes actifs de chargement des images.

La garde applicative et la configuration de l'optimiseur constituent deux contrôles distincts.

Les restrictions de `localPatterns` ne reproduisent pas intégralement la grammaire applicative.

La qualification réalisée ne démontre pas :

- la validité de tous les octets susceptibles d'être servis ;
- les droits éditoriaux de tous les médias ;
- la révocation d'un fichier après retrait d'une Publication ;
- le refus effectif de véritables octets SVG dans toutes les conditions de distribution.

L0-D07 reste ouverte.

## 9. Revue initiale S3-D

La revue indépendante initiale a conclu :

**CHANGES REQUIRED.**

Le constat bloquant F07 concernait la propagation de la cause brute de `PublicReadError` vers les journaux Next.js.

Le risque provenait notamment de la conservation possible de SQL, paramètres et exceptions techniques imbriquées.

Aucune divulgation de secret réel ni exposition de cette cause dans le HTML public n'avait été démontrée.

La revue a également identifié F14 concernant la preuve insuffisante du contour de focus du H1 de l'Error Boundary.

Les constats F09 et F10 concernaient respectivement la matrice AC manquante et la condition de la note de limite.

Le propriétaire a autorisé une remédiation ciblée S3-R1, sans modification des couches métier ni mutation Git.

## 10. Remédiation S3-R1

Sept fichiers ont été concernés :

| Fichier | Intervention |
|---|---|
| `src/app/galerie/sanitize-public-read.tsx` | Création |
| `src/app/galerie/page.tsx` | Modification |
| `src/app/galerie/[slug]/read-publication.tsx` | Modification |
| `src/components/gallery/GalleryView.tsx` | Modification |
| `tests/web/gallery.test.tsx` | Modification |
| `tests/web/public-read-sanitization.test.tsx` | Création |
| `docs/RESONANCES-V1-T4-S3-NOTES.md` | Modification |

Le candidat est passé de 37 à 39 fichiers.

Trente-deux fichiers du candidat initial sont restés identiques, cinq ont été modifiés et deux ont été créés.

Aucune suppression.

La contre-revue S3-D1 a confirmé cette répartition.

## 11. Fermeture des constats

### S3-F07 — CLOSED

Classification initiale : BLOCKING.

La fonction `sanitizePublicRead()` transforme les erreurs de lecture T2 concernées en une nouvelle `PublicReadUnavailableError`.

L'erreur produite ne conserve ni cause originale, ni message brut, ni stack originale, ni propriété interne copiée.

Les chemins Galerie, détail et métadonnées traversent l'adaptateur.

L'assainissement du détail est placé à l'intérieur de la fonction mémoïsée.

Les résultats nominaux, les absences, les signaux Next.js et les erreurs internes S2 conservent leurs comportements prévus.

Les tests adverses ont été réexécutés indépendamment.

Les expériences framework avec témoin brut et scénario assaini ont été corroborées par inspection des journaux et des réponses conservées.

La fermeture concerne exclusivement le défaut de propagation des causes brutes dans les chemins de lecture examinés.

Elle ne démontre pas une confidentialité universelle des journaux d'exploitation.

### S3-F14 — CLOSED — measurement artefact established

Classification initiale : IMPORTANT.

La divergence de mesure du contour de focus du H1 est expliquée par l'état de focus du document dans le navigateur de qualification.

Les mesures avec document non focalisé reproduisent le constat initial.

Les mesures avec document focalisé montrent un contour solide de 3 px, avec un décalage de 3 px.

Codex a corroboré les mesures et captures sans réexécuter le navigateur.

`error.tsx` et `error.module.css` restent inchangés.

Cette fermeture concerne l'anomalie de mesure.

Elle ne clôture pas S1-R02.

### S3-F09 — CLOSED

Classification initiale : MINOR.

Les matrices des dix critères AC et des douze invariants ont été complétées.

Les statuts indépendants antérieurs et les apports R1 sont distingués.

Codex a confirmé la conservation exacte des 20 744 octets historiques des notes S3 et le formatage de leur dernière version.

### S3-F10 — CLOSED

Classification initiale : MINOR.

La condition de limite utilise désormais une égalité stricte avec la taille de page de 24.

Tests indépendants :

| Effectif reçu | Note de limite | Cartes conservées |
|---:|---|---:|
| 23 | Absente | 23 |
| 24 | Présente une fois | 24 |
| 25 synthétiques | Absente | 25 |

Aucun filtrage, aucune troncature ni modification de l'ordre.

Le cas 25 est un scénario hors du chemin nominal de T2.

### Décision consolidée

Les fermetures de F07, F14, F09 et F10 sont approuvées par le propriétaire le 3 décembre 2026.

Aucun nouveau constat matériel bloquant n'a été identifié lors de S3-D1.

## 12. Qualification finale

### Résultats indépendamment exécutés par Codex en S3-D1

| Contrôle | Résultat |
|---|---|
| Tests de présentation Web | 73/73 réussis |
| Contrôles ciblés du graphe, frontières et alias | 20/20 réussis |
| Typage NodeNext | 0 erreur |
| Typage Web | 0 erreur |
| Formatage des sept fichiers R1 | Conforme |

Les tests de présentation ont été exécutés sans cache de transformation.

Les typages ont été exécutés sans émission ni compilation incrémentale.

Le typage Web n'a pas nécessité de relancer `next typegen` pendant la contre-revue.

### Résultats de Sonnet corroborés par inspection des journaux

| Contrôle | Résultat |
|---|---|
| Suite complète de garde et alias | 95/95 |
| Sélection racine hors PostgreSQL | 353 réussis, 1 ignoré, 0 échec sur 354 |
| Build Web final | Réussi |
| Routes Galerie et détail | Dynamiques |
| Bundle client | 18 fichiers, aucun marqueur interdit détecté |

Les suites se recouvrent et leurs totaux ne doivent pas être additionnés.

La suite générale exigeant PostgreSQL n'a pas été exécutée.

Les contrôles du bundle et de la garde conservent les limites documentées dans S1-R03.

### Qualification navigateur

Les preuves S3-C couvrent neuf pages ou scénarios sur cinq largeurs contractuelles, soit 45 relevés.

Les mesures conservées corroborent notamment l'absence de débordement global, l'ordre visuel, le comportement responsive et la stabilité du layout dans les scénarios observés.

Les preuves R1 complètent la qualification du focus du H1.

Ces mesures ne constituent pas une certification exhaustive d'accessibilité ou de compatibilité multinavigateur.

## 13. Matrice finale des invariants S3

Statuts issus de S3-D1, sans reclassement supplémentaire lors de l'acceptation technique.

| Invariant | Statut | Complément |
|---|---|---|
| INV-01 — Lecture via T2 | VERIFIED | Lecture PostgreSQL réelle |
| INV-02 — Ordre et limite | PARTIALLY VERIFIED | Ordre et limite SQL |
| INV-03 — Navigation | PARTIALLY VERIFIED | Navigation HTTP réelle |
| INV-04 — Structure éditoriale | VERIFIED | Alimentation réelle |
| INV-05 — Rendu inerte | VERIFIED | H01 et routes alimentées |
| INV-06 — Destinations média | PARTIALLY VERIFIED | Octets, SVG et distribution |
| INV-07 — États et anomalies | PARTIALLY VERIFIED | Statuts et retry réels |
| INV-08 — Dynamique et retrait | PARTIALLY VERIFIED | Retrait HTTP et déduplication |
| INV-09 — Accessibilité | PARTIALLY VERIFIED | Zoom texte, lecteur d'écran et retry |
| INV-10 — Frontières S1/S2 | VERIFIED | Limites S1-R03 |
| INV-11 — Chaîne et build | PARTIALLY VERIFIED | Qualification PostgreSQL complète |
| INV-12 — Preuves et réserves | PARTIALLY VERIFIED | Preuves différées S4 |

Bilan : quatre invariants vérifiés et huit partiellement vérifiés, dans les périmètres définis par la contre-revue.

L'acceptation S3 ne transforme pas les preuves différées en garanties acquises.

## 14. Matrice finale des critères T4

| AC | Statut après S3-D1 | Complément S4 |
|---|---|---|
| AC01 — Galerie publique ordonnée | PARTIALLY VERIFIED | Visibilité et ordre PostgreSQL |
| AC02 — Cartes vers détails | PARTIALLY VERIFIED | Navigation HTTP réelle |
| AC03 — Détail complet | PARTIALLY VERIFIED | Publication et médias réels |
| AC04 — Exclusion des contenus non publics | PARTIALLY VERIFIED | Brouillon, archive, futur, locale |
| AC05 — Markdown inerte | PARTIALLY VERIFIED | H01 puis routes réelles |
| AC06 — Frontières et privilèges | PARTIALLY VERIFIED | Privilèges et qualification finale |
| AC07 — États accessibles | PARTIALLY VERIFIED | Retry après rétablissement et vrais 404 |
| AC08 — Cinq largeurs | SUPPORTED BY REPORTED EVIDENCE | Pages réellement alimentées |
| AC09 — Retrait éditorial | DEFERRED | Preuve PostgreSQL vers HTTP |
| AC10 — Qualification documentée | PARTIALLY VERIFIED | Dossier complet T4 |

Aucun critère nécessitant une preuve S4 n'est déclaré définitivement satisfait.

AC09 reste explicitement différé.

## 15. Continuité d'intégrité

La comparaison préalable du manifeste historique S3-C n'avait pas été réalisée par Sonnet avant le démarrage de R1.

Cet écart procédural a été régularisé lors de S3-D1.

Résultats indépendants :

| Comparaison | Résultat |
|---|---|
| S3-C historique vers initial R1 | 37 chemins et 37 SHA-256 identiques |
| Initial R1 vers final R1 | 32 identiques, 5 modifiés, 2 nouveaux |
| Suppressions | 0 |
| Final R1 vers fichiers actuels | 39/39 conformes |

### Limite rétrospective acceptée

Le premier instantané final R1 n'a pas été conservé séparément de sa version mise à jour.

L'affirmation selon laquelle seules les notes auraient changé entre les deux rapports R1 ne peut donc pas être intégralement vérifiée pour les 38 autres fichiers.

Cette limite ne remet pas en cause les trois comparaisons d'intégrité effectivement réalisées.

Le propriétaire accepte explicitement cette limite rétrospective le 3 décembre 2026.

Elle ne doit pas être présentée comme une vérification historique complète.

## 16. Référence d'intégrité du candidat accepté

Le manifeste final R1 contrôlé par Codex lors de S3-D1 constitue la référence des 39 fichiers du candidat accepté.

Il demeure conservé hors dépôt dans le dossier de preuves S3-R1.

Empreintes documentaires :

Contrat S3 v1.0 :

`a7c54ee7f527722e1e310fe8db43ef7e6ace2e01a447cfd61834b2974f93bea6`

Notes S3 finales :

`33670a723d8088309fa4794581a91b000b39762757255823e0192f8a10726d7f`

Notes S3 initiales, référence historique :

`9ef3979893a98c8353f684e2dc00ef313f81f529aff3d3c6cdba6be1b4239a4f`

Rapport S3-A, hors candidat :

`3590d42cd63d7802bf99491bc0f1fe9d15ad1b51425395e0b97577089ff2c217`

Le présent document de clôture sera ajouté au candidat après approbation documentaire.

L'inventaire prévisionnel de pré-intégration comprend donc 40 fichiers versionnables.

L'empreinte du document de clôture sera calculée après son enregistrement dans sa version approuvée.

Ne pas inventer ou anticiper cette empreinte.

## 17. Réserves structurantes maintenues

### S1-R01 — Qualification PostgreSQL

**Statut : OPEN.**

La qualification préalable du cluster PostgreSQL dédié demeure obligatoire avant l'entrée dans S4.

Les essais d'intégration PostgreSQL–Next.js–HTTP appartiennent ensuite à S4.

### S1-R02 — Accessibilité interactive

**Statut : OPEN — PARTIALLY VERIFIED.**

F14 est fermé.

Restent notamment à qualifier :

- le retry après rétablissement effectif de PostgreSQL ;
- les compléments d'accessibilité non démontrés ;
- les états d'erreur et d'absence sur les véritables données.

Échéance : avant clôture T4.

### S1-R03 — Limites de l'analyse statique

**Statut : ACCEPTED LIMITATION.**

La garde Web et le contrôle du bundle constituent des protections bornées.

Les contrôles complémentaires restent nécessaires.

### S2-R01 — Robustesse Markdown

**Classification : IMPORTANT.**

**Statut : OPEN FOR REMEDIATION.**

Le défaut de robustesse face aux imbrications Markdown extrêmes n'est pas corrigé par S3.

T4-S2-H01 reste obligatoire avant S4 et toute diffusion publique de l'interface.

L'orientation approuvée demeure l'étude prioritaire des parcours itératifs.

Le point d'intégration S3 à examiner est `buildSections()`.

## 18. Limitations complémentaires S3

| Référence | Limitation | Traitement |
|---|---|---|
| F08 | HTTP 500 de l'optimiseur sur antislash | Limite acceptée et documentée |
| F11 | Véritables octets SVG non qualifiés | Complément avant diffusion |
| F12 | Déduplication effective non démontrée | Qualification S4 |
| F13 | Bornes média supplémentaires | Acceptées provisoirement, validation avec le catalogue |
| localPatterns | Portée plus large que la garde applicative | Limite maintenue |
| public/media | Accès direct aux fichiers | Aucune garantie de révocation |
| T3 | URL distantes incompatibles avec local-first | Préparer une qualification média contrôlée |
| Typographie | Apostrophes non harmonisées | Amélioration ultérieure |
| Traçabilité R1 | Premier instantané final non conservé | Limite rétrospective acceptée |

Les limitations de qualification du zoom texte, des lecteurs d'écran, des appareils tactiles et des autres navigateurs restent documentées.

Le retrait éditorial d'une Publication ne garantit pas l'effacement des représentations déjà reçues ni la révocation immédiate de son média.

## 19. Décision d'acceptation

Le propriétaire valide officiellement T4-P3/S3 le 3 décembre 2026 avec le statut :

**ACCEPTED WITH RESERVATIONS.**

Sont approuvés :

- le verdict indépendant S3-D1 ;
- la fermeture de F07, F14, F09 et F10 ;
- le candidat corrigé de 39 fichiers ;
- les réserves maintenues ;
- les limitations complémentaires ;
- la limite rétrospective de traçabilité R1.

Aucune nouvelle remédiation S3 n'est demandée dans le périmètre examiné.

Toute modification technique supplémentaire devra faire l'objet d'un arbitrage distinct.

## 20. Conditions d'intégration

La clôture technique autorise la préparation du candidat documentaire et de la procédure de pré-intégration.

L'intégration suit les étapes :

1. S3-I1 — Pré-intégration et contrôle d'intégrité.
2. S3-I2 — Commit local explicitement autorisé.
3. S3-I3 — Publication GitHub explicitement autorisée.
4. S3-I4 — Confirmation de la nouvelle baseline.

Aucune mutation Git n'est autorisée par le présent document.

Le rapport S3-A reste conservé localement, hors commit.

Son existence ne doit pas être confondue avec un changement inattendu, mais doit demeurer explicitement inventoriée.

Les preuves et manifestes conservés hors dépôt ne doivent pas être ajoutés au candidat.

La publication Git du code source ne vaut pas autorisation de déploiement de l'interface.

## 21. Conditions de passage aux interventions suivantes

Après publication contrôlée de S3 et confirmation de sa nouvelle baseline :

- préparer une intervention dédiée T4-S2-H01 ;
- réaliser et faire accepter la remédiation de S2-R01 ;
- qualifier le cluster PostgreSQL dédié ;
- préparer les données et preuves nécessaires à S4 ;
- obtenir les autorisations spécifiques correspondantes.

H01 et la qualification préalable de PostgreSQL constituent des prérequis obligatoires de S4.

S4 devra notamment démontrer la visibilité réelle, les statuts HTTP, l'ordre et la limite issus de PostgreSQL, le retrait éditorial et les comportements de reprise.

Aucune de ces interventions n'est autorisée par la clôture S3.

## 22. Conclusion

S3 est techniquement accepté avec réserves.

Les pages Galerie et Publication, leur composition éditoriale, leurs protections Web et leur qualification locale constituent le résultat accepté.

Les corrections issues de la revue indépendante sont fermées dans leurs périmètres respectifs.

La clôture complète de T4 demeure conditionnée par H01, la qualification PostgreSQL et les preuves de bout en bout de S4.

**Fin du document T4-S3-CLOSURE v1.0.**
