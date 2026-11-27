# Résonances V1 — T4-P3/S2 : Contrat opérationnel du renderer CommonMark

**Identifiant :** T4-S2-IMPLEMENTATION-CONTRACT  
**Version :** 1.0  
**Statut :** APPROVED — 27 novembre 2026  
**Date :** 27 novembre 2026  
**Baseline Git :** `4b172e32255177673f144e34f2f33bf678f7aa6f`  
**Niveau de risque :** CRITICAL

## 1. Objet et autorité

Ce contrat définit le périmètre, l'architecture, les politiques de sécurité et les critères de qualification de T4-P3/S2.

Il complète, sans les remplacer :

- AGENTS.md ;
- RESONANCES-V1-SPECIFICATION.md ;
- RESONANCES-V1-L0-DECISIONS.md ;
- RESONANCES-V1-EDITORIAL-CONTRACT.md ;
- RESONANCES-V1-D03-IMPORT-DESIGN.md ;
- RESONANCES-V1-T4-DESIGN-CONTRACT.md ;
- RESONANCES-V1-T4-P2-ARCHITECTURE-ADDENDUM.md ;
- RESONANCES-V1-T4-S1-NOTES.md ;
- RESONANCES-V1-T4-S1-CLOSURE.md.

Il s'appuie sur le rapport T4-P3-S2-A-FEASIBILITY et les arbitrages S2-B approuvés par le propriétaire.

En cas de contradiction contractuelle, arrêter l'implémentation concernée et soumettre le conflit à arbitrage.

## 2. Objectif

Transformer une section Markdown de Publication en éléments React sûrs, sans accès à la base, aux sources éditoriales privées ou à l'environnement.

Le renderer doit préserver le contenu CommonMark autorisé et neutraliser les constructions non conformes.

La validation D03 et la sécurité du renderer restent deux responsabilités distinctes.

Le renderer ne doit pas supposer que tout contenu reçu a préalablement traversé D03.

## 3. Périmètre

### Inclus

- Réutilisation du parseur CommonMark existant.
- Extraction de la règle URL pure partagée.
- Préservation du comportement D03.
- Construction d'un arbre de rendu sûr et typé.
- Résolution locale des références Markdown.
- Neutralisation des constructions interdites.
- Diagnostics structurés.
- Conversion en éléments React.
- Façade publique du renderer.
- Couverture explicite par les frontières S1.
- Alias Turbopack strictement nécessaires.
- Sonde temporaire d'intégration.
- Tests nominaux, adverses et HTML.
- Documentation des résultats et limites.

### Exclus

- Pages `/galerie` et `/galerie/[slug]`.
- Lecture publique des Reflections.
- GalleryQuestion et contenus associés.
- Rendu du titre et de l'accroche.
- Traitement des MediaAsset et next/image.
- GFM, MDX, coloration syntaxique.
- Recherche, filtres et pagination.
- Modification métier de T2 ou D03.
- Migration SQL, rôles et privilèges.
- Qualification PostgreSQL.
- Déploiement.

## 4. Décisions architecturales approuvées

### S2-D01 — Architecture

Réutiliser `mdast-util-from-markdown@2.0.3`, après confirmation de sa version effective.

Architecture retenue :

Markdown → AST mdast → arbre sûr typé → éléments React.

Ne pas ajouter de dépendance.

Ne pas introduire de parseur Markdown artisanal.

### S2-D02 — Contenu non conforme

Appliquer une neutralisation ciblée, accompagnée de diagnostics structurés.

Préserver les portions valides et lisibles lorsqu'il est possible de le faire sans compromettre la sécurité.

Ne jamais activer du contenu arbitraire.

### S2-D03 — Frontières Web

Le pipeline complet du renderer doit être parcouru explicitement par la garde S1 et le test des alias, indépendamment de l'existence d'une route S3.

Préserver toutes les garanties S1.

### S2-D04 — Turbopack

Autoriser une sonde temporaire et isolée qui importe réellement la façade publique du renderer dans un Server Component.

Cette sonde doit être supprimée avant la qualification finale du candidat.

### S2-D05 — Décisions complémentaires

- Modules sous `src/markdown/`.
- Couche React en `.ts` avec `createElement`.
- Aucune extension CommonMark.
- Aucune nouvelle dépendance.
- Préservation exacte de la politique URL D03.
- Attributs HTML minimaux.
- Titres H3–H6 conservés.
- Sémantique CommonMark des listes.
- Traitement du titre et de l'accroche différé à S3.

## 5. Organisation et interfaces

### 5.1. Règle URL partagée

`src/markdown/link-destination.ts`

```ts
export function isAllowedLinkDestination(
  url: string
): boolean;
```

Fonction pure, sans import ni effet de bord.

Elle reprend exactement le prédicat actuellement utilisé par D03.

### 5.2. Arbre de rendu sûr

`src/markdown/section-tree.ts`

Responsabilités :

- parsing CommonMark ;
- table locale des définitions ;
- transformation restrictive de l'AST ;
- validation des destinations ;
- production des blocs sûrs ;
- production des diagnostics.

Interface de référence :

```ts
export interface SafeSectionTree {
  blocks: SafeBlock[];
  issues: RenderIssue[];
}

export function toSafeSectionTree(
  markdown: string
): SafeSectionTree;
```

Les types SafeBlock et SafeInline utilisent des unions discriminées fermées, adaptées aux constructions autorisées.

Ne pas introduire de nœud HTML générique, d'attribut arbitraire ou de nom de balise libre provenant du Markdown.

### 5.3. Façade publique et conversion React

`src/markdown/render-section.ts`

Interface de référence :

```ts
export interface RenderedSection {
  content: ReactNode;
  issues: RenderIssue[];
}

export function renderMarkdownSection(
  markdown: string | null
): RenderedSection;
```

La façade appelle réellement la fonction de transformation pure, puis convertit son résultat en éléments React.

La conversion de blocs sûrs reste un détail interne. Ne pas exposer inutilement une API de rendu contournant la transformation sécurisée.

Pour une chaîne vide, blanche ou null, retourner un contenu vide et aucun diagnostic de non-conformité.

La présentation d'une section absente appartient à S3.

Les erreurs internes inattendues doivent remonter au mécanisme d'erreur approprié, sans être confondues avec les incidents de contenu neutralisés.

## 6. Politique des nœuds

| Nœud | Traitement |
|---|---|
| root | Conteneur sans balise éditoriale supplémentaire |
| paragraph | p |
| text | Chaîne enfant React |
| emphasis | em |
| strong | strong |
| blockquote | blockquote |
| list | ul ou ol |
| listItem | li |
| heading H3–H6 | Niveau conservé |
| heading H1/H2 | Paragraphe avec diagnostic |
| code | pre et code, valeur textuelle |
| inlineCode | code, valeur textuelle |
| break | br |
| thematicBreak | hr |
| link | a si destination autorisée ; sinon libellé neutralisé |
| linkReference | Résolution locale et validation de la destination |
| definition | Jamais rendue directement |
| image / imageReference | Suppression et diagnostic |
| html | Suppression et diagnostic |
| Nœud non autorisé ou inconnu | Suppression conservatrice et diagnostic |

Respecter les listes serrées et lâches selon CommonMark, y compris les listes imbriquées.

Préserver le début des listes ordonnées, notamment lorsqu'il diffère de 1.

Les attributs lang et meta des blocs de code sont ignorés.

Ne jamais réinterpréter le texte échappé ou les valeurs des blocs de code.

Les quatre titres H2 des Publications seront générés par S3 et non par le renderer.

## 7. Politique des liens

### 7.1. Mutualisation sans changement D03

Extraire le prédicat actuel dans `link-destination.ts`.

Le validateur D03 doit appeler cette fonction tout en conservant :

- son comportement d'acceptation et de rejet ;
- ses diagnostics ;
- son ordre de validation ;
- ses autres responsabilités.

Les tests éditoriaux existants doivent rester inchangés.

Aucune modification de politique URL n'est autorisée dans S2.

### 7.2. Destinations autorisées

Conserver la règle effective de D03 concernant :

- HTTP et HTTPS ;
- mailto ;
- chemins commençant par un seul slash ;
- ancres.

Conserver les refus actuels concernant notamment les protocoles non autorisés, antislashs, chemins ambigus, caractères de contrôle et espaces concernés par le prédicat existant.

Valider la destination fournie par le parseur après décodage des entités.

Ne pas effectuer de décodage ou de normalisation supplémentaire susceptible de modifier la signification de la destination après validation.

### 7.3. Définitions et références

Construire une table de définitions propre à chaque section.

Respecter l'identifiant normalisé par mdast et la sémantique CommonMark « première définition gagnante ».

Examiner également les définitions imbriquées dans l'ordre de parcours du document.

Valider systématiquement la destination effectivement résolue avant création d'un lien.

Une définition interdite ne doit pas être ignorée au profit d'une définition ultérieure autorisée portant le même identifiant.

Une référence non résolue déjà représentée comme texte par le parseur reste du texte.

Si un nœud linkReference ne peut pas être résolu lors de la transformation, préserver son libellé sans lien et produire un diagnostic.

Ne jamais partager une table de définitions entre plusieurs sections ou appels.

Documenter la différence éventuelle avec la validation D03 des définitions imbriquées, sans modifier D03.

### 7.4. Attributs React

Pour un lien autorisé, émettre uniquement href et les enfants sûrs.

Ne pas reprendre title, target, rel ou d'autres propriétés arbitraires du Markdown.

Ne pas forcer l'ouverture dans un nouvel onglet.

Pour un lien interdit, préserver le libellé autorisé sans produire de balise a active.

## 8. HTML, images et exécution

Sont interdits dans le pipeline :

- dangerouslySetInnerHTML ;
- interprétation du HTML brut ;
- MDX ;
- eval ;
- Function pour l'exécution de contenu ;
- composants choisis dynamiquement par le Markdown ;
- propagation arbitraire d'attributs issus du Markdown.

Les nœuds html et images sont supprimés, y compris les images de référence reconnues par le parseur.

Ne générer ni img, ni picture, ni srcset, ni autre mécanisme de chargement média à partir du corps Markdown.

Les images de référence non résolues que CommonMark traite déjà comme du texte restent inertes.

Les blocs de code contenant des exemples HTML restent lisibles comme du texte.

## 9. Diagnostics de neutralisation

Utiliser des codes stables et typés.

Codes de référence :

```ts
type RenderIssueCode =
  | "HTML_REMOVED"
  | "IMAGE_REMOVED"
  | "UNSAFE_LINK"
  | "INVALID_HEADING"
  | "UNRESOLVED_REFERENCE"
  | "UNKNOWN_NODE";
```

Adapter les codes uniquement aux situations réellement détectables.

Les diagnostics ne doivent contenir aucun fragment HTML brut, URL hostile complète, secret, contenu privé ou donnée éditoriale inutile.

Une destination interdite identifiée dans une définition peut faire l'objet d'un diagnostic même si cette définition n'est pas utilisée.

Le mécanisme doit rester déterministe.

S2 ne doit pas introduire de journalisation publique ou de télémétrie.

## 10. Frontières Web et intégration

Déclarer la façade du renderer comme racine indépendante dans :

- `tests/web-boundaries.test.ts` ;
- `tests/web-resolve-aliases.test.ts`.

Vérifier explicitement que sa fermeture réelle comprend les modules de parsing, de politique, de validation URL et de conversion React.

Ne pas se limiter à une dépendance de type effacée lors de la compilation.

Préserver le parcours réel de T2, ses allowlists et l'interdiction d'accès client.

Le renderer ne doit pas importer :

- un service T2 ;
- un repository ;
- le moteur D03 ;
- un writer ;
- un module PostgreSQL ;
- une source d'accès aux secrets.

Ajouter des assertions ciblées si les politiques S1 existantes ne suffisent pas à garantir ces interdictions propres au renderer.

Le nombre d'alias supplémentaires doit découler des imports runtime effectivement nécessaires.

Utiliser exclusivement des alias exacts, vérifier leur couverture et l'absence de collision dans le graphe analysé.

Ne pas ajouter d'alias inutilisé ou générique.

Toute modification doit conserver les quatre alias S1 existants.

## 11. Sonde Turbopack

La sonde doit :

1. Importer la façade publique dans une route temporaire exclusivement serveur.
2. Rendre un contenu fictif comprenant du Markdown nominal et du contenu neutralisé.
3. Être construite avec la configuration réelle du projet.
4. Fonctionner sans APP_DATABASE_URL ni TEST_DATABASE_URL.
5. Ne nécessiter aucun accès PostgreSQL.
6. Permettre de vérifier la résolution réelle des imports et dépendances du renderer.
7. Être supprimée intégralement après l'expérience.

Si une preuve HTML HTTP locale est obtenue sans base, la distinguer des futurs essais de visibilité et retrait de S4.

Ne pas exposer le serveur de sonde publiquement.

Ne pas intégrer la sonde au candidat final.

Relancer le build et le contrôle du bundle après sa suppression.

Un build ne contenant plus de route consommatrice ne constitue pas à lui seul une preuve de compilation du renderer.

## 12. Invariants et critères d'acceptation

| ID | Garantie | Preuve minimale |
|---|---|---|
| S2-INV-01 | CommonMark autorisé correctement rendu | Tests nominaux et HTML |
| S2-INV-02 | HTML arbitraire non interprété | Corpus adverse et HTML complet |
| S2-INV-03 | Destination validée avant création du lien | Tests URL, références et HTML |
| S2-INV-04 | Aucune image active provenant du Markdown | Tests images directes et de référence |
| S2-INV-05 | Neutralisation sûre et déterministe | Tests de transformation et diagnostics |
| S2-INV-06 | Indépendance de PostgreSQL et des secrets | Graphe et tests ciblés |
| S2-INV-07 | Frontières S1 préservées | Suite Web, fermeture et mutations ciblées |
| S2-INV-08 | Comportement D03 préservé | Oracle URL et tests éditoriaux inchangés |
| S2-INV-09 | HTML effectivement produit vérifié | renderToStaticMarkup |
| S2-INV-10 | Structure sémantique des sections préservée | Tests H3–H6, listes et titres interdits |
| S2-INV-11 | Compatibilité Turbopack démontrée | Build de la sonde temporaire |

La composition des quatre sections et les preuves de visibilité publique réelle demeurent respectivement des responsabilités S3 et S4.

## 13. Corpus minimal

### Cas nominaux

- Texte accentué et caractères Unicode.
- Emphase et gras imbriqués.
- Paragraphes et citations.
- Listes ordonnées, non ordonnées, serrées, lâches et imbriquées.
- Début de liste ordonnée différent de 1.
- H3 à H6.
- Code inline et blocs de code.
- Séparateur et saut de ligne.
- Liens autorisés et références locales.
- Définitions dupliquées et identifiants normalisés.
- Valeur null, vide et blanche.

### Cas adverses

- HTML brut inline et en bloc.
- Balises, attributs événementiels et chargements média.
- HTML échappé.
- Expressions ressemblant à JSX ou MDX.
- Images directes, résolues et non résolues.
- Destinations refusées et entités décodées.
- Contrôles et antislashs.
- Chemins ambigus et doubles slashs.
- Définitions imbriquées.
- Doublons autorisé/refusé dans les deux ordres.
- Référence entre sections qui ne doit pas être résolue.
- H1/H2 inattendus, y compris imbriqués.
- Nœuds inconnus synthétiques.
- Contenu mixte valide et neutralisé.

Utiliser exclusivement des fixtures synthétiques et des marqueurs inoffensifs.

## 14. Preuves de qualification

### Tests unitaires

- `tests/markdown-link-destination.test.ts`
- `tests/markdown-section-tree.test.ts`
- `tests/markdown-render.test.ts`

### Équivalence D03

Comparer la fonction partagée à un oracle figé reproduisant exactement l'ancien prédicat sur le corpus pertinent.

Exécuter les tests éditoriaux existants sans modifier leurs assertions.

L'oracle fournit une preuve d'équivalence sur le corpus testé, complétée par l'inspection de l'extraction à l'identique.

### HTML réel

Utiliser `renderToStaticMarkup` de `react-dom/server`.

Vérifier les sorties HTML complètes des cas représentatifs, ainsi que l'absence d'attributs ou éléments non autorisés.

Ne pas limiter la qualification à l'arbre intermédiaire.

Ne pas attribuer au rendu statique de React une preuve complète du pipeline RSC ou de la réponse HTTP finale.

### Non-régression

Exécuter :

- `npm run test:editorial`
- `npm run test:web-boundaries`
- les nouveaux tests Markdown ;
- la sélection hors PostgreSQL documentée en S1, étendue aux nouveaux fichiers ;
- `npm run typecheck:all`
- `npm run format:check`
- `npm run build:web`
- `npm run check:client-bundle`

Distinguer les nombres de tests par suite afin de ne pas additionner plusieurs fois les mêmes tests.

### Sensibilité des tests

Réaliser des mutations ciblées des protections essentielles : validation URL, neutralisation HTML/images et fermeture réelle du renderer.

Les mutations doivent être temporaires, contrôlées et entièrement restaurées avant la qualification finale.

## 15. Réserves héritées de S1

S1-R01 reste ouverte : qualification PostgreSQL avant S4 et preuves PostgreSQL/HTTP avant clôture T4.

S1-R02 reste ouverte : essais interactifs de l'Error Boundary en S3/S4.

S1-R03 reste applicable : limites de l'analyse statique, dépendances externes et renouvellement du contrôle du bundle final.

La dernière suite générale npm test demeure à 266 réussites, 9 échecs et 1 ignoré tant qu'elle n'a pas été réexécutée avec succès dans l'environnement approprié.

La sélection hors PostgreSQL ne constitue pas un résultat de la suite complète.

## 16. Conditions d'arrêt

Arrêter le lot concerné et demander un arbitrage si :

- un changement de comportement D03 est nécessaire ;
- une nouvelle dépendance devient nécessaire ;
- une configuration TypeScript supplémentaire doit être modifiée ;
- une protection S1 doit être assouplie ;
- une collision d'alias est identifiée ;
- la sonde Turbopack échoue sans résolution ciblée compatible avec les décisions ;
- une sortie HTML ne respecte pas les garanties de sécurité ;
- une modification métier T2, SQL ou D03 hors extraction URL est nécessaire ;
- le périmètre glisse vers S3 ou S4.

## 17. Clôture

S2-C produit un candidat implémenté et qualifié localement.

S2-D constitue une revue indépendante CRITICAL consolidée, portant notamment sur la politique de neutralisation, les liens, la sortie HTML, D03 et les frontières S1.

S2-E nécessite une acceptation explicite du propriétaire et des autorisations Git séparées.

Aucun commit, push ou déploiement n'est autorisé par le présent contrat.
