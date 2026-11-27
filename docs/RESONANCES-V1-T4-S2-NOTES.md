# Résonances V1 — T4-P3/S2 : notes du renderer CommonMark sécurisé

Statut : notes techniques de S2-C (candidat implémenté, en attente de revue indépendante CRITICAL S2-D). Elles documentent l'implémentation du contrat `RESONANCES-V1-T4-S2-IMPLEMENTATION-CONTRACT.md` v1.0 (baseline `4b172e32255177673f144e34f2f33bf678f7aa6f`) et ne modifient aucune décision validée.

## 1. Architecture réalisée

```text
string | null
   │  renderMarkdownSection            src/markdown/render-section.ts   (façade publique)
   ▼
toSafeSectionTree(markdown)            src/markdown/section-tree.ts     (transformation pure)
   │  fromMarkdown (mdast-util-from-markdown 2.0.3, sans extension)
   │  table locale des définitions → liste blanche des nœuds → validation des destinations
   ▼
SafeSectionTree { blocks, issues }     unions discriminées fermées
   │  conversion interne (createElement, balises fixes)
   ▼
RenderedSection { content: ReactNode, issues: RenderIssue[] }

isAllowedLinkDestination(url)          src/markdown/link-destination.ts (règle URL partagée avec D03)
```

- Aucun nouveau paquet : `react` et `mdast-util-from-markdown` étaient déjà des dépendances directes ; `@types/mdast` fournit seulement des types.
- Modules `.ts` purs, sans directive client, sans hook, sans E/S, sans lecture d'environnement. La couche React utilise `createElement` (pas de JSX, conformément à S2-D05).
- Les imports relatifs suivent la convention NodeNext (`./x.js`), exigée par `tsc` et `tsx` (tsconfig racine) ; d'où deux alias Turbopack (§ 8).

## 2. Interface publique

```ts
// src/markdown/render-section.ts
export interface RenderedSection { content: ReactNode; issues: RenderIssue[] }
export function renderMarkdownSection(markdown: string | null): RenderedSection;
export type { RenderIssue, RenderIssueCode } from "./section-tree.js";
```

- `null`, chaîne vide ou blanche (`trim() === ""`) : `{ content: null, issues: [] }`. La présentation d'une section absente relève de S3.
- Une section dont tout le contenu est neutralisé donne `content: null` avec ses diagnostics.
- Les fonctions de conversion de l'arbre sûr vers React ne sont pas exportées : aucun appelant ne peut rendre un arbre qui n'est pas issu de la transformation.
- Les erreurs internes inattendues (par exemple un dépassement de pile, § 11) ne sont pas interceptées : elles remontent au mécanisme d'erreur de Next.js et ne sont jamais confondues avec des diagnostics de neutralisation.

`src/markdown/section-tree.ts` exporte aussi `toSafeSectionTree(markdown)`, `safeTreeFromMdast(root)` (même politique appliquée à un AST déjà analysé, utilisée par les tests pour des nœuds synthétiques que le parseur ne produit jamais) et les types `SafeBlock`, `SafeInline`, `SafeListItem`, `SafeSectionTree`, `HeadingLevel`, `RenderIssue`, `RenderIssueCode`. Ces exports n'offrent aucun chemin de rendu contournant la politique.

## 3. Politique des nœuds

| Nœud mdast | Arbre sûr | HTML React |
|---|---|---|
| `root` | liste de blocs | fragment, sans balise |
| `paragraph` | `paragraph` (supprimé s'il ne reste aucun enfant sûr) | `p` (sans `p` dans un élément de liste serrée) |
| `text` | `text` (valeur telle que décodée par le parseur) | chaîne enfant, échappée par React |
| `emphasis` / `strong` | idem | `em` / `strong` |
| `blockquote` | `blockquote` | `blockquote` |
| `list` / `listItem` | `list { ordered, start, tight, items }` | `ul` ou `ol` (`start` seulement s'il diffère de 1), `li` |
| `heading` 3–6 | `heading { level }` | `h3`–`h6` (correspondance explicite par `switch`) |
| `heading` 1–2 | `paragraph` + `INVALID_HEADING` | `p` |
| `code` | `code { value }` (`lang` et `meta` ignorés) | `pre > code` |
| `inlineCode` | `inlineCode { value }` | `code` |
| `break` / `thematicBreak` | idem | `br` / `hr` |
| `link` | `link { href }` si autorisé, sinon libellé + `UNSAFE_LINK` | `a href` |
| `linkReference` | résolution locale puis même règle que `link` | `a href` ou libellé |
| `definition` | jamais rendue ; validée (§ 4) | — |
| `image` / `imageReference` | supprimé + `IMAGE_REMOVED` | — |
| `html` (bloc ou en ligne) | supprimé + `HTML_REMOVED` | — |
| inconnu ou mal placé | supprimé + `UNKNOWN_NODE` | — |

- Listes : règle de mdast-util-to-hast, conforme à CommonMark. Une liste est lâche si `list.spread` ou si l'un de ses éléments est `spread` (à défaut d'information : plus d'un enfant). Vérifié sur les cas serrés, lâches et imbriqués (`- a\n  - b\n\n  c` : liste externe lâche, liste interne serrée).
- `start` provient du parseur (nombre) ; une valeur non entière issue d'un AST synthétique est ramenée à 1. `0` et toute valeur différente de 1 sont conservés.
- Un nœud de phrase au niveau bloc, un bloc dans un paragraphe ou un non-`listItem` dans une liste sont « mal placés » et traités comme inconnus.
- Le texte et le code ne sont jamais décodés ou interprétés une seconde fois : `\<script>` et `&lt;script&gt;` deviennent le texte `<script>`, rendu `&lt;script&gt;`.
- Les seuls attributs émis sont `href` (lien autorisé) et `start` (liste ordonnée). Aucun `title`, `target`, `rel`, `class`, `style`, `id`, gestionnaire d'événement ni nom de balise ne provient du Markdown.

## 4. Liens et définitions

**Règle URL.** `isAllowedLinkDestination` est le prédicat D03 extrait à l'identique (§ 7) : HTTP(S) et `mailto:` (casse indifférente), chemin commençant par un seul `/`, ancre `#` ; refus de tout caractère C0, espace, DEL ou antislash, et de toute autre forme (`javascript:`, `data:`, `//hôte`, chemins relatifs, chaîne vide...). Elle s'applique à la destination produite par le parseur, après décodage des entités et des échappements ; aucune autre normalisation n'est faite, et la chaîne validée est celle qui devient `href` (React l'échappe à l'émission).

**Table des définitions.** Construite à chaque appel, par un parcours préfixe de tout l'AST (ordre du document, définitions imbriquées comprises), dans une `Map` indexée par `identifier` normalisé par mdast (`__proto__`, `constructor` sont des clés ordinaires). Première définition gagnante : une définition ultérieure de même identifiant ne remplace jamais la première, même si la première est refusée. Chaque définition refusée produit un `UNSAFE_LINK` à sa ligne, utilisée ou non.

**Résolution.** Un `linkReference` résolu passe par la même validation qu'un lien direct ; une utilisation neutralisée produit un `UNSAFE_LINK` à sa propre ligne. Une référence sans définition est déjà du texte pour le parseur (`[a][absent]`, `![i][absent]`) et le reste. Un `linkReference` non résolu (AST synthétique uniquement) garde son libellé avec `UNRESOLVED_REFERENCE`. Aucune table n'est partagée entre sections ou appels : une référence définie dans une autre section reste du texte.

**Différence avec D03 (non modifié).** D03 refuse une Publication dont une référence ne trouve pas de définition **de premier niveau** dans la même section ; une définition imbriquée (citation, élément de liste) ne lui suffit pas. Le renderer applique la sémantique CommonMark : les définitions imbriquées participent à la résolution. Pour un contenu passé par D03, toutes les définitions sont autorisées (D03 valide aussi les définitions imbriquées) et cette différence n'a pas d'effet ; elle ne concerne que du contenu non issu de D03. D03 ne tranche pas la priorité entre doublons, puisqu'il refuse toute définition interdite.

## 5. Diagnostics

```ts
type RenderIssueCode = "HTML_REMOVED" | "IMAGE_REMOVED" | "UNSAFE_LINK"
  | "INVALID_HEADING" | "UNRESOLVED_REFERENCE" | "UNKNOWN_NODE";
interface RenderIssue { code: RenderIssueCode; line: number | null }
```

- `line` : ligne (base 1) dans la section, lorsque le parseur fournit une position (`null` pour un AST synthétique).
- Aucun contenu issu du Markdown : ni fragment HTML, ni URL, ni texte (test « diagnostics carry no Markdown content »).
- Ordre déterministe : d'abord les définitions refusées (ordre du document), puis les autres diagnostics dans l'ordre du parcours.
- Aucune journalisation ni télémétrie : les diagnostics sont seulement retournés. Leur usage (dry-run, revue éditoriale) relève d'une décision ultérieure.
- `UNRESOLVED_REFERENCE` et `UNKNOWN_NODE` ne se produisent pas avec la sortie de `mdast-util-from-markdown` sans extension ; ils protègent contre un AST inattendu.

## 6. Contenus interdits : comportement observé

Vérifié en HTML réel (`renderToStaticMarkup`, `tests/markdown-render.test.ts`) :

- HTML brut en bloc ou en ligne (`script`, `iframe`, `style`, commentaires, CDATA, attributs `on*`, balises de type JSX) : supprimé ; le texte entre balises en ligne est conservé (`<b onclick=…>gras</b>` → `gras`).
- HTML échappé et entités : texte inerte, échappé une seule fois.
- Expressions de type JSX/MDX (`{props.x}`, `export …`) : texte.
- Images directes et de référence résolues : supprimées ; aucun `img`, `picture`, `source`, `srcset` ni `src` dans la sortie.
- Destinations refusées (y compris `javascript&#58;`, `&#x6a;avascript:`, contrôles, antislashs, `//hôte`) : libellé sans `a`.
- Un corpus adverse de 47 entrées est vérifié par une liste blanche éléments/attributs. La validation des `href` y utilise une règle indépendante, pour qu'une mutation de la règle testée n'affaiblisse pas le contrôleur.
- Défense supplémentaire observée lors des mutations : React 19 remplace un `href` `javascript:` par un appel qui lève une erreur. Le renderer ne s'appuie pas sur ce comportement.

## 7. Préservation D03 (S2-INV-08)

- `src/editorial/parse.ts` : seule modification, l'appel `isAllowedLinkDestination(node.url)` remplace la condition en ligne, avec le même message `URL non autorisée.`, au même endroit de `validateNode` (même ordre de validation). L'expression régulière de contrôle est reprise octet pour octet (`/[\u0000-\u0020\u007f\\]/`), vérifiée par vidage hexadécimal.
- Oracle figé (`tests/markdown-link-destination.test.ts`) : copie de l'ancienne condition, comparée à la règle partagée sur 63 cas listés, des caractères astraux, et un balayage déterministe des 65 536 unités UTF-16 (surrogats isolés compris) dans 10 positions (655 360 comparaisons, aucune divergence).
- Bout en bout : `parseContent` conserve acceptation, refus et diagnostic sur 12 cas (entités, définitions inutilisées et imbriquées).
- `tests/editorial.test.ts` inchangé : 76/76.
- Mutation : accepter `javascript:` dans la règle partagée fait échouer deux tests D03 existants (`rejects unsafe link`, `rejects encoded unsafe link`), preuve que D03 passe bien par la fonction extraite.

## 8. Frontières S1 et Turbopack

**Racine explicite (S2-D03).** `src/markdown/render-section.ts` est une racine indépendante des deux analyses :

- `tests/web-boundaries.test.ts` (ajouts uniquement : 356 lignes, aucune suppression ; aucune garantie S1 modifiée) :
  - la façade passe la politique S1 de la zone `app`, comme une page serveur ;
  - politique propre au renderer, en refus par défaut : fermeture exactement égale à `RENDERER_MODULES` (les trois modules) ; paquets d'exécution `react` et `mdast-util-from-markdown`, paquet de types `mdast` ; aucune lecture d'environnement, aucune mention `*DATABASE_URL`, aucune construction sensible (y compris accès membre calculé, comme en T2), aucune directive client ; préfixes interdits `src/services/`, `src/repositories/`, `src/editorial/`, `db/`, `scripts/`, `drizzle*`. La zone `app` seule autoriserait par exemple `src/editorial/parse.ts` ;
  - fermeture **à l'exécution** : l'analyse S1 compte aussi les imports de type. Un parcours séparé (`runtimeImports`, `@babel/parser` déjà présent ; analyseur S1 non modifié) ne suit que les imports de valeur et prouve que les trois modules sont atteints par de vrais imports runtime ;
  - auto-contrôles : D03, T2, repository, `db/`, module annexe non listé, `pg`, `drizzle-orm`, `node:fs`, `dotenv`, `yaml`, `process.env`, mention de `APP_DATABASE_URL`, `eval`, `"use client"`, fermeture tenue seulement par des imports de type.
- `tests/web-resolve-aliases.test.ts` : la façade est ajoutée aux entrées du test d'exhaustivité existant, avec quatre tests dédiés (conservation exacte des quatre alias S1, liste fusionnée exacte, besoins exacts du graphe renderer, ensembles disjoints T2/renderer).

**Fermeture réelle** (analyse statique et bundle de la sonde) : `render-section.ts` → `section-tree.ts` → `link-destination.ts`, plus `react` et `mdast-util-from-markdown`. Aucun module T2, D03, repository, `db/` ni paquet PostgreSQL.

**Alias ajoutés** (`next.config.ts`, objet séparé `rendererSpecifierAliases`, fusionné avec les quatre alias S1 inchangés) :

| Spécificateur | Cible | Import |
|---|---|---|
| `./section-tree.js` | `./src/markdown/section-tree.ts` | `render-section.ts` |
| `./link-destination.js` | `./src/markdown/link-destination.ts` | `section-tree.ts` |

Ils découlent des deux seuls imports relatifs runtime du graphe renderer. Aucune occurrence de ces chaînes dans `node_modules` (`.js`, `.mjs`, `.cjs`). `src/editorial/parse.ts` importe `../markdown/link-destination.js`, mais hors du graphe Web : pas d'alias, ce qui serait signalé comme obsolète.

## 9. Sonde Turbopack (S2-INV-11)

Route temporaire `src/app/probe-s2/page.tsx` (Server Component, absente avant l'expérience), important la vraie façade sans extension et rendant un Markdown nominal et un Markdown neutralisé à marqueur inoffensif. Exécutée sans `APP_DATABASE_URL`, `DATABASE_URL`, `TEST_DATABASE_URL` ni variables `PG*`.

- `npm run test:web-boundaries` avec la sonde : 78/78 (la sonde est analysée comme une page `app`).
- `npm run build:web` (Next.js 16.4.5, Turbopack) : succès, route `○ /probe-s2` prérendue. Le renderer a donc été exécuté dans le bundle serveur au build.
- Sources du chunk serveur de la sonde (source map) : la page, `src/markdown/render-section.ts`, `section-tree.ts`, `link-destination.ts`, et les paquets micromark/mdast ; aucun module T2, D03 ou base. (Le texte `src/editorial/parse.ts` n'y apparaît que dans le commentaire de `link-destination.ts`, inclus dans `sourcesContent`.)
- HTML prérendu et réponse HTTP locale (`next start -H 127.0.0.1 -p 3917`, écoute vérifiée sur 127.0.0.1 seulement ; `HTTP/1.1 200`) : contenu identique, attendu exactement ; marqueur absent de toute la réponse, charge RSC comprise ; codes `HTML_REMOVED, HTML_REMOVED, HTML_REMOVED, IMAGE_REMOVED, UNSAFE_LINK, INVALID_HEADING`.
- `npm run check:client-bundle` avec la sonde : aucun marqueur.
- Seul le processus lancé pour la sonde a été arrêté ; l'absence d'écoute sur le port et de ce processus a été vérifiée.
- Sonde supprimée (fichier et répertoire) ; absence vérifiée dans `src/`, `tests/`, `next.config.ts` et `.next/server/app`. Build final et contrôle du bundle relancés sans la sonde : succès, routes `/` et `/_not-found` seulement.

Portée : la page de sonde était statique. Cette preuve établit la résolution et l'exécution du renderer par Turbopack, pas la visibilité publique, le rendu dynamique ni le retrait (S3/S4).

## 10. Résultats de qualification (S2-C, Node 24.15.0, sans variable PostgreSQL)

| Commande | Résultat |
|---|---|
| `npm run test:editorial` | 76/76 |
| `npm run test:web-boundaries` | 78/78 (web-boundaries 59, web-resolve-aliases 19 ; S1 : 65) |
| `npx tsx --test tests/markdown-link-destination.test.ts` | 6/6 |
| `npx tsx --test tests/markdown-section-tree.test.ts` | 29/29 |
| `npx tsx --test tests/markdown-render.test.ts` | 16/16 |
| Sélection hors PostgreSQL étendue (ci-dessous) | 337 tests : 336 réussis, 0 échec, 1 ignoré |
| `npm run typecheck:all` | succès |
| `npm run format:check` | succès |
| `npm run build:web` | succès (sans sonde) |
| `npm run check:client-bundle` | succès (16 fichiers, aucun marqueur) |

Sélection hors PostgreSQL : celle de T4-S1-I1 (§ 5 des notes S1), étendue aux trois nouveaux fichiers.

```bash
env -u APP_DATABASE_URL -u DATABASE_URL -u TEST_DATABASE_URL -u PGHOST -u PGPASSWORD -u PGUSER -u PGDATABASE \
  npx tsx --test tests/connection-cleanup.test.ts tests/dry-run.test.ts \
  tests/editorial.test.ts tests/import-plan.test.ts tests/public-read.test.ts \
  tests/snapshots.test.ts tests/source-loader.test.ts \
  tests/web-boundaries.test.ts tests/web-resolve-aliases.test.ts \
  tests/markdown-link-destination.test.ts tests/markdown-section-tree.test.ts \
  tests/markdown-render.test.ts
```

Décompte : 273 (sélection S1 : 272 + 1 ignoré) + 13 tests de frontière ajoutés + 51 tests Markdown = 337. Le test ignoré est inchangé (liens symboliques de fichiers non permis sous Windows). Les suites ci-dessus se recouvrent : ne pas additionner leurs totaux. `npm test` n'a pas été relancé (S1-R01) : son dernier résultat connu reste 266 réussites, 9 échecs, 1 ignoré.

**Mutations** (une protection à la fois, octets d'origine copiés hors dépôt, restauration par copie et SHA-256 identique, sans Git) :

| Protection | Mutation | Tests exécutés | Échecs |
|---|---|---|---|
| Règle URL | accepter `^javascript:` | 3 fichiers Markdown + `editorial.test.ts` | 16/127, dont 2 tests D03 existants ; puis `markdown-render` seul : 4/16 |
| Neutralisation HTML en ligne | rendre le HTML en texte, sans diagnostic | arbre + HTML | 7/45 |
| Neutralisation image | image → lien | arbre + HTML | 6/45 |
| Couverture alias | retirer la façade des entrées | `web-resolve-aliases` | 1/19 (`stale alias` des deux clés renderer) |
| Couverture garde | parcours renderer vide | `web-boundaries` | 7/59, dont la fermeture réelle |

## 11. Limites et réserves

- **S2-R01 — Profondeur d'imbrication.** La transformation et la conversion sont récursives. Sous le lanceur de tests, 2 500 citations imbriquées sont rendues, mais une `RangeError` (pile) survient à 3 000 dans `toSafeSectionTree`, alors que le parseur et D03 acceptent au moins 5 000 niveaux. Un contenu accepté par D03 peut donc faire échouer le rendu : erreur interne, page d'erreur, aucune fuite de contenu. Les seuils dépendent de la pile de l'environnement d'exécution. Fixer une limite d'imbrication (dans D03, dans le renderer, ou les deux, avec un code de diagnostic) est une décision de politique non couverte par le contrat : **arbitrage demandé**.
- Les fins de lignes en CR seul et le caractère NUL ne sont pas normalisés par le renderer (D03 les normalise ou les refuse à l'import) ; un NUL dans un texte est émis tel quel et remplacé par le navigateur.
- Liens imbriqués dans un AST synthétique (impossibles en CommonMark) : non aplatis ; la sortie resterait sûre (chaque `href` validé) mais HTML invalide.
- `renderToStaticMarkup` prouve la sortie React du renderer, pas le pipeline RSC complet ni la réponse HTTP finale d'une route dynamique (S3/S4). La sonde HTTP portait sur une page statique.
- Analyse statique (S1-R03) : les dépendances de `node_modules` (`react`, micromark) ne sont pas analysées ; le contrôle du bundle client devra être renouvelé lorsque S3 consommera le renderer.
- Les diagnostics ne sont ni affichés ni journalisés ; leur exploitation est à décider en S3 ou ultérieurement.
- Réserves héritées : S1-R01 (qualification PostgreSQL avant S4), S1-R02 (Error Boundary en S3/S4) et S1-R03 restent ouvertes.
