# Résonances V1 — T4-P3/S2 : Clôture technique

**Identifiant :** T4-S2-CLOSURE  
**Version :** 1.0  
**Statut :** ACCEPTED WITH RESERVATIONS  
**Date :** 27 novembre 2026  
**Tranche :** T4-P3/S2 — Renderer CommonMark sécurisé  
**Baseline d'entrée :** `4b172e32255177673f144e34f2f33bf678f7aa6f`  
**Branche :** `main`  
**Niveau de risque :** CRITICAL  
**Intégration Git :** en attente

## 1. Objet

Ce document enregistre la clôture technique de T4-P3/S2 après implémentation, qualification locale, revue indépendante CRITICAL et acceptation explicite du propriétaire.

S2 réalise le renderer CommonMark sécurisé destiné aux sections éditoriales des Publications.

La clôture technique de S2 ne constitue ni une clôture de T4, ni une autorisation de déploiement, ni une autorisation de mutation Git.

## 2. Références

Sources d'autorité :

- AGENTS.md ;
- RESONANCES-V1-SPECIFICATION.md ;
- RESONANCES-V1-L0-DECISIONS.md ;
- RESONANCES-V1-EDITORIAL-CONTRACT.md ;
- RESONANCES-V1-D03-IMPORT-DESIGN.md ;
- RESONANCES-V1-T4-DESIGN-CONTRACT.md ;
- RESONANCES-V1-T4-P2-ARCHITECTURE-ADDENDUM.md ;
- RESONANCES-V1-T4-S1-NOTES.md ;
- RESONANCES-V1-T4-S1-CLOSURE.md ;
- RESONANCES-V1-T4-S2-IMPLEMENTATION-CONTRACT.md, version 1.0 approuvée ;
- RESONANCES-V1-T4-S2-NOTES.md.

Rapports de travail :

- T4-P3-S2-A-FEASIBILITY — Claude Code, Sonnet 5.5 ;
- arbitrages S2-B approuvés par le propriétaire ;
- rapport consolidé T4-P3/S2-C — Claude Code, Sonnet 5.5 ;
- revue indépendante T4-P3/S2-D — Codex.

Les rapports de travail peuvent être conservés séparément du dépôt public.

## 3. Architecture réalisée

S2 réutilise `mdast-util-from-markdown@2.0.3`, déjà présent dans le projet.

Aucune nouvelle dépendance n'a été introduite.

Le pipeline retenu est :

Markdown → AST CommonMark → arbre sûr typé → éléments React.

Trois modules constituent le noyau du renderer :

### 3.1. Validation URL partagée

`src/markdown/link-destination.ts`

- Fonction pure de validation des destinations.
- Extraction à l'identique de la règle D03 existante.
- Aucune modification volontaire de politique URL.

### 3.2. Transformation sécurisée

`src/markdown/section-tree.ts`

- Parsing CommonMark sans extension.
- Types de sortie fermés.
- Politique restrictive des nœuds.
- Résolution locale des références.
- Neutralisation des contenus non conformes.
- Diagnostics structurés.

### 3.3. Façade publique

`src/markdown/render-section.ts`

Interface destinée aux consommateurs publics :

```ts
renderMarkdownSection(markdown: string | null): RenderedSection
```

La façade appelle réellement la transformation sécurisée, puis convertit les blocs sûrs en éléments React à l'aide de `createElement`.

La conversion React reste privée.

Le renderer ne lit ni PostgreSQL, ni les fichiers éditoriaux privés, ni les secrets.

## 4. Garanties acquises

### 4.1. Politique de rendu

Le renderer :

- préserve les constructions CommonMark autorisées ;
- supprime le HTML brut ;
- supprime les images Markdown et images de référence reconnues ;
- valide les destinations avant création des liens ;
- conserve le libellé des liens refusés sans lien actif ;
- maintient les titres H3–H6 ;
- neutralise les H1/H2 inattendus ;
- préserve le texte échappé et les blocs de code inertes ;
- applique une politique conservatrice aux nœuds inconnus.

Les éléments et attributs React sont explicitement sélectionnés.

Aucun HTML arbitraire, MDX ou mécanisme d'exécution de contenu n'est introduit.

### 4.2. Références Markdown

Les définitions sont isolées par section et par appel.

La première définition rencontrée pour un identifiant normalisé l'emporte.

Une première définition interdite ne peut pas être remplacée silencieusement par une définition ultérieure autorisée.

Les destinations résolues sont contrôlées avant création des liens.

La prise en charge des définitions imbriquées par le renderer, contrairement au contrôle de premier niveau effectué par D03, reste une différence documentée et ne modifie pas le comportement de D03.

### 4.3. Préservation D03

La règle URL a été extraite à l'identique.

Le validateur conserve son emplacement de validation et ses diagnostics.

Les tests éditoriaux existants restent inchangés.

L'oracle indépendant, les cas ciblés et le balayage UTF-16 n'ont révélé aucune divergence dans le périmètre examiné.

Les particularités historiques de la politique URL D03 sont conservées.

### 4.4. Frontières Web

La façade du renderer constitue une racine explicite de la garde Web et du test des alias.

La fermeture runtime interne contient exactement :

- render-section.ts ;
- section-tree.ts ;
- link-destination.ts.

Les dépendances runtime externes autorisées dans ce graphe sont React et mdast-util-from-markdown.

Une politique spécifique en refus par défaut protège le renderer.

Les quatre alias Turbopack S1 sont conservés.

Deux alias exacts ont été ajoutés :

- `./section-tree.js` ;
- `./link-destination.js`.

Les protections S1 et la racine indépendante T2 restent applicables.

## 5. Qualification technique

### 5.1. Résultats de l'implémentation

| Contrôle | Résultat |
|---|---|
| Tests éditoriaux existants | 76/76 |
| Tests Web et alias | 78/78 |
| Tests de validation URL | 6/6 |
| Tests de l'arbre sécurisé | 29/29 |
| Tests de rendu HTML | 16/16 |
| Sélection hors PostgreSQL | 336 réussites, 0 échec, 1 ignoré |
| typecheck:all | Réussi |
| format:check | Réussi |
| build:web | Réussi |
| check:client-bundle | Réussi |

Les différentes suites se recouvrent. Leurs totaux ne doivent pas être additionnés.

Le test ignoré correspond à la limitation Windows déjà documentée concernant les liens symboliques.

La suite générale npm test n'a pas été réexécutée en S2.

Son dernier résultat sur l'état antérieur de qualification reste : 266 réussites, 9 échecs et 1 ignoré.

Ce résultat historique ne constitue pas une qualification de la suite générale sur le candidat S2.

### 5.2. Expériences de mutation

Cinq expériences ciblées ont été effectuées :

- acceptation indue d'une destination interdite ;
- modification de la neutralisation HTML ;
- transformation d'une image en lien ;
- suppression de la racine du renderer dans le test d'alias ;
- neutralisation du parcours de la garde du renderer.

Les tests pertinents ont détecté les modifications.

Les fichiers originaux ont été restaurés sans Git, avec contrôle des empreintes SHA-256.

Ces expériences ont également conduit à rendre le contrôleur HTML indépendant du prédicat URL qu'il vérifie.

Les preuves de mutation et de restauration ont été examinées par Codex.

### 5.3. Sonde Turbopack

Une route temporaire exclusivement serveur a importé la véritable façade du renderer.

Les preuves rapportées et corroborées comprennent :

- build Next.js réussi ;
- prérendu de la route ;
- présence du renderer dans le bundle serveur ;
- réponse HTTP locale 200 ;
- concordance du HTML HTTP avec le HTML prérendu ;
- absence de dépendance métier T2/D03 ou PostgreSQL dans le graphe concerné.

La sonde a été supprimée avant la qualification finale.

Le build final et le contrôle du bundle ont été exécutés sans cette sonde.

L'arrêt du processus de sonde est une opération rapportée par l'implémenteur.

La sonde ne démontre pas les garanties de visibilité dynamique ou de retrait des futures pages publiques.

## 6. Revue indépendante CRITICAL

**Agent :** Codex.

**Verdict : APPROVED WITH RESERVATIONS.**

Aucun constat BLOCKING n'a été identifié.

Un constat IMPORTANT demeure : S2-R01, relatif à la robustesse face aux imbrications extrêmes.

Codex a notamment :

- inspecté le candidat et les modifications de D03 ;
- réexécuté indépendamment les 76 tests éditoriaux et les 51 tests Markdown, soit 127 réussites et zéro échec ;
- reproduit des rendus HTML avec la véritable façade ;
- vérifié les références Markdown et les deux ordres de duplication ;
- exécuté les scanners réels des frontières en mémoire ;
- vérifié la fermeture runtime et les alias ;
- consulté les preuves Turbopack, HTTP et de mutation ;
- exécuté les deux vérifications de typage sans émission ni cache incrémental ;
- exécuté un contrôle Prettier ciblé ;
- reproduit le défaut de profondeur.

La totalité de la suite Web, les builds et la sélection complète hors PostgreSQL n'ont pas été réexécutés indépendamment lors de cette revue READ-ONLY.

Le rapport S2-A et une copie distincte du contrat opérationnel approuvé n'étaient pas disponibles à Codex pendant cette revue. Leur correspondance exacte avec le contrat enregistré reste à vérifier lors de la pré-intégration.

### 6.1. Matrice des invariants

| Invariant | Statut indépendant | Limite |
|---|---|---|
| S2-INV-01 — CommonMark autorisé | VERIFIED | Profondeur S2-R01 |
| S2-INV-02 — HTML non interprété | VERIFIED | Corpus fini |
| S2-INV-03 — Destination validée | VERIFIED | Politique D03 conservée |
| S2-INV-04 — Aucune image active | VERIFIED | Périmètre Markdown |
| S2-INV-05 — Neutralisation déterministe | VERIFIED | Erreurs internes propagées |
| S2-INV-06 — Indépendance DB/secrets | VERIFIED | Dépendances externes non auditées exhaustivement |
| S2-INV-07 — Frontières S1 | PARTIALLY VERIFIED | Suite Web non réexécutée indépendamment |
| S2-INV-08 — D03 préservé | VERIFIED | Qualification PostgreSQL hors périmètre |
| S2-INV-09 — HTML produit | VERIFIED | HTTP dynamique différé |
| S2-INV-10 — Structure sémantique | VERIFIED | Profondeur S2-R01 |
| S2-INV-11 — Turbopack | SUPPORTED BY REPORTED EVIDENCE | Preuves corroborées, aucun nouveau build indépendant |

Ces statuts décrivent le niveau réel de preuve obtenu.

Ils ne constituent pas une garantie universelle de sécurité ou de robustesse pour tous les documents possibles.

## 7. Réserves et obligations de suivi

### S1-R01 — Qualification PostgreSQL

**Statut : OPEN.**

La qualification opérationnelle du cluster de test dédié reste obligatoire avant S4.

Les preuves PostgreSQL et HTTP doivent être obtenues avant clôture T4.

S2 n'a nécessité aucune intervention PostgreSQL.

### S1-R02 — Accessibilité interactive

**Statut : OPEN.**

Les essais interactifs de l'Error Boundary, notamment focus, navigation clavier et retry, restent à effectuer en S3/S4.

### S1-R03 — Limites de l'analyse statique

**Statut : ACCEPTED LIMITATION — contrôles complémentaires à réaliser.**

Les garanties de la garde sont limitées à son périmètre statique.

Les dépendances externes, la configuration d'exécution et les contrôles du bundle final restent à examiner selon les échéances établies en S1.

### S2-R01 — Robustesse face aux imbrications extrêmes

**Classification : IMPORTANT.**

**Statut : ACCEPTED FOR S2 INTEGRATION — OPEN FOR REMEDIATION.**

#### Constat

Un document Markdown profondément imbriqué peut être accepté par D03 mais provoquer un débordement de pile pendant la transformation vers l'arbre sûr.

Le défaut a été observé par Sonnet puis reproduit indépendamment par Codex.

Les expériences de Codex indiquent :

- 1 000 niveaux : transformation et rendu HTML réussis ;
- 3 000 niveaux : parsing réussi, validation D03 acceptée, transformation en échec ;
- 5 000 niveaux : parsing réussi, validation D03 acceptée, transformation en échec.

Ces profondeurs sont des cas expérimentaux et non des seuils de sécurité portables ou des limites officielles du produit.

#### Impact

Défaillance de disponibilité du rendu.

Aucune divulgation de contenu ni interruption du processus n'a été observée pendant les essais rapportés.

La portée exacte sur les futures pages Next.js et leur réponse HTTP reste à qualifier.

#### Arbitrage du propriétaire

Le propriétaire accepte cette réserve comme non bloquante pour l'intégration technique de S2.

Cette acceptation ne vaut pas résolution du défaut.

Le circuit d'écriture privé réduit l'exposition immédiate mais ne supprime pas la divergence de robustesse entre validation et rendu.

#### Intervention dédiée

**Référence : T4-S2-H01 — Robustesse du pipeline Markdown.**

**Échéance obligatoire : avant l'entrée en S4 et avant toute diffusion publique de l'interface éditoriale.**

Orientation approuvée : étudier prioritairement le remplacement des parcours récursifs concernés par des parcours itératifs.

L'orientation approuvée ne préjuge pas de la solution définitive.

L'intervention doit examiner l'ensemble des phases pertinentes :

- parsing CommonMark ;
- collecte des définitions ;
- transformation des blocs et éléments inline ;
- conversion React ;
- sérialisation HTML ;
- intégration Next.js.

Ne pas déplacer simplement le débordement de pile vers une phase ultérieure.

Aucune modification de la politique D03 ou introduction d'une limite éditoriale de profondeur ne pourra être réalisée sans arbitrage distinct.

#### Critères de résolution

- Reproduire les cas de régression confirmés.
- Démontrer l'absence d'interruption non maîtrisée sur ces cas.
- Vérifier les Publications dans le pipeline public prévu.
- Préserver les sorties nominales et les garanties S2.
- Préserver le comportement D03, sauf nouvelle décision approuvée.
- Obtenir des preuves de rendu dans l'environnement Next.js pertinent.
- Obtenir une revue indépendante ciblée.
- Documenter les limites résiduelles.

S2-R01 constitue une condition bloquante pour la qualification finale T4 tant que sa résolution n'a pas été acceptée.

L'intégration du code source S2 sur GitHub ne constitue pas une diffusion publique de l'interface éditoriale.

## 8. Écarts examinés et acceptés

Les choix supplémentaires suivants ont été examinés lors de la revue indépendante :

- export `safeTreeFromMdast` destiné notamment aux tests synthétiques ;
- suppression des paragraphes entièrement vidés par la neutralisation ;
- conservation éventuelle de certains conteneurs vides ;
- sélection explicite des niveaux H3–H6 ;
- diagnostics limités au code et au numéro de ligne.

Aucune violation matérielle de sécurité n'a été démontrée pour ces comportements.

La conversion React reste privée et la façade publique demeure l'interface destinée à S3.

La présence éventuelle de conteneurs vides pourra être réexaminée si un problème de présentation réel apparaît.

## 9. Enseignements méthodologiques

S2 a bénéficié des enseignements de S1 :

- réutilisation d'un parseur maintenu ;
- arbitrages architecturaux avant implémentation ;
- contrat opérationnel explicite ;
- séparation de la transformation et de la présentation ;
- définition préalable des invariants ;
- oracles indépendants ;
- mutations ciblées ;
- preuve réelle d'intégration Turbopack ;
- revue CRITICAL consolidée ;
- distinction entre preuves exécutées, rapportées et corroborées.

Cette méthode doit être conservée pour les sous-tranches suivantes.

Le défaut de profondeur rappelle cependant qu'une qualification fonctionnelle et de sécurité ne constitue pas une qualification exhaustive de disponibilité.

## 10. Décision du propriétaire

**Décision : ACCEPTED WITH RESERVATIONS.**

Le 27 novembre 2026, le propriétaire a explicitement :

1. accepté le verdict indépendant de Codex ;
2. validé la clôture technique de T4-P3/S2 avec réserves ;
3. accepté S2-R01 comme IMPORTANT non bloquant pour l'intégration technique ;
4. approuvé l'intervention T4-S2-H01 avant S4 et toute diffusion publique ;
5. approuvé l'étude prioritaire d'une solution fondée sur des parcours itératifs.

Les réserves S1-R01, S1-R02, S1-R03 et S2-R01 restent suivies selon leurs échéances.

La présente décision n'autorise aucune mutation Git.

L'intégration nécessite une pré-intégration contrôlée, puis des autorisations distinctes de commit et de push.

S3 fera l'objet d'un mandat séparé après établissement de la nouvelle baseline.

**S2 est techniquement accepté avec réserves. Son intégration Git reste à finaliser. T4 demeure en cours.**
