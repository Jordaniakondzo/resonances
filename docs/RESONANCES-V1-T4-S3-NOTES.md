# Résonances V1 — T4-P3/S3 : notes d'implémentation (pages publiques)

**Statut :** candidat S3 qualifié localement par l'implémenteur, **en attente de revue indépendante CRITICAL (S3-D)**. Ce document n'est pas un document de clôture.
**Baseline :** `60af9d32c6fbd23832c9a1752506297278d2f430` (branche `main`).
**Contrat :** `RESONANCES-V1-T4-S3-IMPLEMENTATION-CONTRACT.md` v1.0, APPROVED (S3-D01 à S3-D12, S3-INV-01 à S3-INV-12, lots C1–C7).

Les preuves de ce document sont celles de l'implémenteur. Elles ne constituent pas une revue indépendante.

## 1. Architecture réalisée

```text
src/app/galerie/page.tsx              route mince → listPublications (T2) → GalleryView
src/app/galerie/[slug]/page.tsx       route mince → readPublication → PublicationArticle | notFound()
src/app/galerie/[slug]/read-publication.tsx   getPublicationBySlug mémoïsé pour UNE requête (React cache)
src/components/anomalies.ts           journal d'anomalies minimal (champs en liste blanche)
src/components/media/media-policy.ts  garde média pure (liste positive) + contrôle des dimensions
src/components/media/PublicationImage.tsx     seul point de rendu d'une image
src/components/gallery/{GalleryView,PublicationCard}.tsx
src/components/editorial/{PublicationArticle,PublicationSections,publication-metadata}.ts(x)
```

Graphe : routes → composants → façade S2 (`src/markdown/render-section.ts`). Seules les routes importent T2 ; les composants reçoivent des props structurelles minimales, déclarées localement (aucun import de DTO T2, même en type). Le typage Web (`typecheck:web`) prouve que les résultats T2 satisfont ces props.

Le fichier d'aide `read-publication` est en `.tsx` volontairement : le programme racine NodeNext compile tout `src/**/*.ts` et exigerait des spécifieurs `.js`, que Turbopack ne résout pas sans alias. Aucun alias n'a été ajouté (les six existants sont inchangés, vérifié par test). Les composants et routes utilisent des imports sans extension.

## 2. Correspondance avec les décisions

| Décision              | Réalisation                                                                      |
| --------------------- | -------------------------------------------------------------------------------- |
| D01 Pages minces      | Routes = appel T2 + paramètres + `notFound()` + délégation.                      |
| D02 Média local-first | `next/image`, `remotePatterns: []`, aucun loader, aucun `unoptimized`.           |
| D03 Garde média       | `media-policy.ts` (§4), refus avant `next/image`, « Image indisponible ».        |
| D04 Galerie           | Grille 1/2/3 colonnes, ordre reçu, limite 24, note conditionnelle, état vide.    |
| D05 Publication       | Retour, thèmes, H1, accroche, date, figure, légende/crédits, 4 sections H2.      |
| D06 Texte brut        | Titre, accroche, thèmes, légende, crédits : texte React échappé.                 |
| D07 Navigation        | Accueil, Galerie dans le layout (Server Component), retour au détail.            |
| D08 Dynamique         | `force-dynamic` sur les deux routes ; build : `ƒ /galerie`, `ƒ /galerie/[slug]`. |
| D09 États             | Voir §6.                                                                         |
| D10 Visuel            | Tokens : 1360 px (`85rem`), gouttière min 20 px, rayon 8 px, 68ch, 3:2.          |
| D11 Chaîne Web        | `tests/web/`, `test:web-presentation`, hook CSS de test (§8).                    |
| D12 Garde S1          | Zone `presentation` sur `src/components/` (§8).                                  |

Texte des mentions : reprises **à l'identique du contrat, avec apostrophe droite** (« n'est », « l'amour »). La page d'accueil existante utilise l'apostrophe typographique ’ : l'écart est cosmétique et laissé à l'arbitrage du propriétaire.

## 3. Composants

| Composant              | Rôle                                                                                                                                                                                                                                                                               |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GalleryView`          | H1 « Galerie », introduction approuvée, liste `ul role="list"`, état vide, note de limite (≥ 24).                                                                                                                                                                                  |
| `PublicationCard`      | Image, titre (seul lien, `prefetch={false}`), accroche si non blanche, thèmes non interactifs. Titre nul/blanc : « Publication sans titre », lien conservé. Pas de date, pas de troncature, pas de lien étendu par CSS (choix conservateur : sélection de texte et focus intacts). |
| `PublicationImage`     | Garde, alt, dimensions, cadre à ratio réservé, placeholder. Attribut `data-media-state` : `ok`, `absent`, `refused`, `invalid-alt`, `invalid-dimensions`.                                                                                                                          |
| `PublicationArticle`   | Composition de la page de détail ; erreur de présentation contrôlée si titre nul/blanc.                                                                                                                                                                                            |
| `PublicationSections`  | **Point d'intégration S2 unique** (`buildSections`) : quatre appels séparés à `renderMarkdownSection`, H2 produits par S3.                                                                                                                                                         |
| `publication-metadata` | Titre et description en texte brut ; titre générique « Page introuvable » si absence.                                                                                                                                                                                              |

Priorité de chargement : seule la première carte (suit directement H1 et introduction) et l'image du détail sont `loading="eager"` + `fetchPriority="high"` ; React ajoute alors un `<link rel="preload">`. Les autres cartes sont paresseuses. Aucun `preload` explicite.

## 4. Politique média exacte

Une destination est acceptée **seulement si la chaîne entière** correspond à :

```text
/media/ { nom "/" } nom "." (jpg|jpeg|png|webp)
nom = [a-z0-9]+ ( [-_] [a-z0-9]+ )*
```

- Extensions en **minuscules** uniquement ; pas de point dans un nom (donc ni `.`, ni `..`, ni fichier caché, ni double extension).
- Au plus 4 répertoires, au plus 200 caractères.
- Refus : toute URL distante, `//host`, schémas (`data:`, `blob:`, `file:`, `javascript:`), antislash, caractères de contrôle ou d'espacement, `%` (aucune séquence encodée), `?` et `#`, majuscules, caractères non ASCII, segments vides, SVG et tout autre format.
- Aucune normalisation : ni décodage, ni trim, ni minuscules. Le résultat renvoie la chaîne d'origine ou une raison de refus qui ne répète jamais la valeur.
- Fonction pure : aucun accès réseau ni fichier. L'acceptation ne prouve ni l'existence du fichier, ni la validité des octets, ni les droits éditoriaux.
- Dimensions : `known` (deux entiers 1…20000), `unknown` (deux `null`, cas normal du schéma), `invalid` (le reste) ; les valeurs invalides ne sont jamais transmises à `next/image`.

## 5. Configuration de l'optimiseur et limites

```ts
images: {
  localPatterns: [{ pathname: "/media/**", search: "" }],
  remotePatterns: [], qualities: [75],
  dangerouslyAllowSVG: false, dangerouslyAllowLocalIP: false, maximumRedirects: 0,
}
```

Deux protections distinctes : la **garde** décide ce que les composants rendent ; l'**optimiseur** limite ce que `/_next/image` accepte, y compris pour les requêtes directes qui ne passent par aucun composant. Essais directs (serveur local, §10) : fichier valide 200 `image/webp` ; hors préfixe, requête avec `?`, traversée, URL distante, `//`, `data:`, qualité 80, largeur hors liste : 400 ; fichier absent : 404.

Limites constatées :

- Requête directe avec antislash (`/media\...`) : réponse **500** (le motif est apprécié sur l'URL normalisée, puis l'appel interne reçoit une redirection 308). Aucun contenu servi ; c'est un comportement du framework, hors garde applicative.
- Un fichier placé sous `public/media/` reste accessible directement à son URL d'origine (par construction de `public/`). Aucune garantie de révocation (voir §9 du contrat).
- Le refus SVG n'a pas été testé sur un vrai fichier SVG (le mandat n'autorisait que des médias raster) : preuve = configuration + chemin inexistant.
- Les tests de rendu utilisent la configuration d'image par défaut de Next ; la configuration réelle est contrôlée par un test dédié et par les essais serveur.

## 6. Anomalies et journalisation

| Situation                           | Comportement                                                                          | Preuve            |
| ----------------------------------- | ------------------------------------------------------------------------------------- | ----------------- |
| Galerie vide                        | Message explicite                                                                     | test + navigateur |
| Titre nul/blanc en Galerie          | Carte conservée, « Publication sans titre »                                           | test              |
| Titre nul/blanc au détail           | `PublicationPresentationError` → Error Boundary (500 mesuré sur la sonde), jamais 404 | test + serveur    |
| Accroche absente                    | Aucun bloc                                                                            | test              |
| Section absente/blanche/neutralisée | H2 conservé, « Cette section n'est pas disponible. »                                  | test + navigateur |
| Média absent/refusé/alt invalide    | « Image indisponible », crédits conservés                                             | test + navigateur |
| Fichier autorisé mais inexistant    | `<img>` natif : alt visible, cadre stable (CLS 0)                                     | navigateur        |
| Publication inaccessible            | `notFound()` : 404 mesuré pour slug malformé                                          | serveur           |
| Erreur T2                           | Propagée à `error.tsx` : 500 mesuré                                                   | serveur           |
| Erreur interne S2 (dont RangeError) | **Non capturée** (S2-R01 non masquée)                                                 | inspection        |

Journal (`reportAnomaly`) : `console.warn` d'un JSON avec catégorie, slug validé, nom de section contractuel, code S2 (`^[A-Z_]+$`), numéro de ligne, raison courte. Chaque champ est revalidé ; aucune API ne permet de passer du texte éditorial, une URL refusée ou une `cause`. **Les journaux du framework ne sont pas couverts** : constaté en local, le journal Next affiche la `cause` brute d'un `PublicReadError` (ici « `APP_DATABASE_URL is not configured.` », nom de variable sans valeur). Avec une vraie panne PostgreSQL, cette cause peut contenir des détails de connexion : à traiter en S4/exploitation (hors périmètre T2 ici).

## 7. Cache et prefetch

- `force-dynamic` ×2 ; aucun `generateStaticParams`, `unstable_cache`, `loading.tsx`, Suspense, revalidation, `htmlLimitedBots`.
- `readPublication` utilise `cache()` de React : mémoïsation **limitée à un rendu serveur** (métadonnées + page partagent une lecture, donc un même état de visibilité). Pas un cache de données. Non démontrée expérimentalement (nécessite une lecture PostgreSQL) : conclusion déduite de la sémantique documentée de `cache()`.
- Tous les liens (navigation, cartes, retour) : `prefetch={false}`. Ce n'est pas une preuve de retrait éditorial (S4).

## 8. Chaîne de tests Web et garde S1

- `tests/web/*.test.tsx` exécutés par `npm run test:web-presentation` (`tsx --tsconfig tsconfig.web.json --import ./tests/web/register-css-modules.mjs`), inclus dans `npm test`. `tsconfig.web.json` : `include` étendu à `src/components/**` et `tests/web/**` (couvre les composants non importés ; le programme racine NodeNext n'est pas modifié et ne compile pas `tests/web`).
- Hook `tests/web/css-modules-hook.mjs` (tests seulement) : ne traite que `*.module.css` sous `src/` ou `tests/web/fixtures/` ; un `Proxy` lève une erreur sur toute classe absente de la feuille (il a révélé en C4 une classe `caption` manquante). Toute autre feuille CSS échoue. Exception étroite pour `next/image` et `next/link` (interop CJS→ESM sous Node).
- Garde : zone `presentation` = règles de la zone `app` + interdiction d'atteindre T2 (entrée ou modules de sa fermeture, y compris par aide ou import de type) ; chaque fichier de `src/components/` est une racine ; la directive client n'est acceptée que pour `src/app/error.tsx` sous `src/app/` **et** `src/components/`. L'analyseur AST partagé n'est pas modifié. Les tests d'alias contrôlent que les composants n'ajoutent aucun spécifieur `.js`.

## 9. Intégration S2 et point H01

Le point à examiner par T4-S2-H01 est `buildSections()` dans `src/components/editorial/PublicationSections.tsx` : quatre appels à `renderMarkdownSection` ; les exceptions ne sont pas interceptées. S3 ne résout pas S2-R01.

## 10. Qualification

Environnement : Node v24.15.0, npm 11.12.1 ; navigateur Chrome 158 headless piloté par CDP (sans dépendance), serveur `next start` sur `127.0.0.1:3217`, environnement sans variable PostgreSQL, aucune connexion PostgreSQL.

Résultats automatisés (finaux, sonde supprimée) :

| Commande                                                                                                  | Résultat                                                                 |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `format:check`                                                                                            | conforme                                                                 |
| `typecheck:all`                                                                                           | 0 erreur (NodeNext + Web)                                                |
| `test:web-presentation`                                                                                   | 62 tests, 62 réussis                                                     |
| `test:web-boundaries` (garde + alias)                                                                     | 95 tests, 95 réussis                                                     |
| Sélection hors PostgreSQL (12 fichiers `tests/*.test.ts`, hors `*.pg.test.ts`, `import-reader`, `schema`) | 354 tests, 353 réussis, 1 ignoré, 0 échec                                |
| `build:web`                                                                                               | OK ; `/galerie`, `/galerie/[slug]` = ƒ dynamique ; aucune route de sonde |
| `check:client-bundle`                                                                                     | 18 fichiers, aucun marqueur                                              |

`import-reader.test.ts` et `schema.test.ts` exigent `TEST_DATABASE_URL` malgré leur nom : exclus, non exécutés. La suite générale (PostgreSQL) n'a pas été lancée : **non qualifiée**. Les totaux se recouvrent et ne s'additionnent pas.

Mutations ciblées (sauvegarde hors dépôt, restauration sans Git, SHA-256 identique vérifié) : garde média rendue permissive (8 échecs), garde court-circuitée dans `PublicationImage` (5), directive client acceptée sous `src/components/` (3), sections permutées (3), cartes inversées (3), racines de composants retirées de la garde (9). Toutes détectées.

Navigateur (5 largeurs : 320, 390, 768, 1024, 1440 ; 9 pages dont accueil et 404 existantes) : aucun débordement horizontal global ; colonnes 1/1/2/3/3 ; ordre visuel = ordre DOM ; CLS 0 ; bloc de code à défilement interne ; focus visible (contour 3 px) sur lien d'évitement, navigation, titres de cartes, lien de retour ; lien d'évitement → `#contenu` ; contrastes ≥ 5,06:1 pour les textes secondaires (AA) ; cibles ≥ 44 px sauf le lien d'évitement (42 px, antérieur à S3, visible seulement au focus) ; 320 px de large ≈ zoom 400 % d'une fenêtre de 1280 px (reflow, simulation de largeur). Non fait : zoom texte seul, lecteur d'écran réel, autres navigateurs, appareils tactiles réels, `prefers-reduced-motion` (aucune animation introduite).

Error Boundary (S1-R02, route réelle `/galerie` sans variable de connexion) : message générique, aucune fuite dans le HTML, focus sur le H1, Tab → bouton « Réessayer » avec focus visible, Entrée relance la lecture sans exception, l'erreur persiste (attendu), focus conservé. HTTP mesurés : `/galerie` 500, `/galerie/slug-malforme` 404, `/galerie/slug-valide` 500 (lecture impossible), `/inexistante` 404. Ceci ne qualifie pas une base réellement indisponible ni le 404 d'une Publication retirée.

Nettoyage : processus lancés (serveur, Chrome) arrêtés et vérifiés ; `src/app/probe-s3/`, `public/` (créé pour l'occasion, contenant uniquement deux PNG synthétiques) supprimés ; profil navigateur, captures et journaux conservés hors dépôt.

## 11. Statut des invariants (implémenteur, avant revue)

| ID        | Statut             | Périmètre                                                                               |
| --------- | ------------------ | --------------------------------------------------------------------------------------- |
| S3-INV-01 | VERIFIED           | Graphe et garde : seules les routes importent T2 ; aucun SQL ailleurs.                  |
| S3-INV-02 | PARTIALLY VERIFIED | Ordre et limite préservés côté présentation ; ordre/limite réels = S4.                  |
| S3-INV-03 | VERIFIED           | Liens HTML et navigateur ; navigation HTTP réelle = S4.                                 |
| S3-INV-04 | VERIFIED           | HTML réel, 4 H2 ordonnés ; alimentation T2 réelle = S4.                                 |
| S3-INV-05 | VERIFIED           | Corpus adverse sur le HTML ; vraies routes = S4.                                        |
| S3-INV-06 | PARTIALLY VERIFIED | Garde, HTML, config, essais locaux ; octets d'image, droits, distribution non couverts. |
| S3-INV-07 | PARTIALLY VERIFIED | États testés ; statuts avec données réelles = S4.                                       |
| S3-INV-08 | PARTIALLY VERIFIED | Code et build ; retrait éditorial = S4.                                                 |
| S3-INV-09 | PARTIALLY VERIFIED | Voir limites du §10.                                                                    |
| S3-INV-10 | VERIFIED           | Garde étendue, mutations, bundle propre (limites S1-R03).                               |
| S3-INV-11 | VERIFIED           | Typage, tests, build ; suite PostgreSQL non lancée.                                     |
| S3-INV-12 | VERIFIED           | Réserves et limites documentées ici.                                                    |

## 12. Réserves et travaux S4

- **S1-R01** OPEN (PostgreSQL non qualifié). **S1-R02** OPEN : démontré en §10 (focus, clavier, retry, message), reste S4 (base réellement indisponible, retry avec lecture réussie). **S1-R03** ACCEPTED LIMITATION (garde statique, non exhaustive). **S2-R01** OPEN FOR REMEDIATION : H01 obligatoire avant S4 et toute diffusion.
- **Nouveau constat (S4)** : le jeu T3 référence des médias distants (`https://media.example.test/...`) : la politique S3 les refuse ; les cartes afficheront « Image indisponible » tant que les `web_url` ne sont pas locaux (`/media/...`, fichiers présents). Le jeu T3 n'a pas été modifié.
- **Nouveau constat (S4/exploitation)** : journaux du framework affichant la `cause` de `PublicReadError` (§6).
- À démontrer en S4 : visibilité et ordre SQL réels, limite 24 avec plusieurs Publications, 404 d'une Publication retirée et statut HTTP, retrait immédiat, mémoïsation par requête.

---

# S3-R1 — Remédiation ciblée après revue indépendante S3-D (CRITICAL)

**Statut :** remédiation de l'implémenteur, **non approuvée indépendamment** : elle attend la contre-revue ciblée S3-D1 et la décision du propriétaire. Ce n'est pas une clôture S3. Les §1 à §10 ci-dessus restent le compte rendu historique de S3-C et ne sont pas réécrits ; là où S3-R1 les complète ou les remplace, c'est dit ici.
**Baseline Git :** `60af9d32c6fbd23832c9a1752506297278d2f430` (inchangée ; aucune mutation Git).
**Verdict de la revue S3-D :** CHANGES REQUIRED. Constats traités : S3-F07 (BLOCKING), S3-F14 (IMPORTANT), S3-F10 et S3-F09 (MINOR).

Sources : le rapport S3-D de Codex (CHANGES REQUIRED) est la référence des constats ; il a été communiqué après la première passe de R1, et les matrices AC et INV ci-dessous reprennent ses statuts. Le manifeste S3-C n’a pas été retrouvé sur disque : l’inventaire initial R1 (37 fichiers) a été établi depuis l’état du dépôt, dont les empreintes du contrat et des notes concordaient avec le mandat, et la revue S3-D atteste indépendamment que les 37 fichiers concordaient avec le manifeste transmis.

## R1.1 S3-F07 — causes brutes de `PublicReadError` dans les journaux du framework

**Cause exacte.** T2 construit `new PublicReadError(error)` avec `{ cause }` : le message est générique, mais l'erreur d'origine reste attachée. Les routes laissaient cette erreur remonter ; Next.js écrit alors l'erreur **et sa chaîne `cause`** (message, propriétés, causes imbriquées) sur la sortie du serveur. Le §6 le constatait déjà ; ce n'était pas traité.

**Correction (frontière Web uniquement).** Nouveau fichier `src/app/galerie/sanitize-public-read.tsx` : `sanitizePublicRead(read)` appelle la lecture ; si elle lève une `PublicReadError` (`instanceof`, avec repli sur `name === "PublicReadError"` si le module T2 était évalué en double), il lève une **nouvelle** `PublicReadUnavailableError` construite d'une chaîne fixe. L'objet d'origine n'est ni attaché, ni copié, ni lu (hors `name`), ni journalisé ; aucun paramètre ne permet d'attacher une cause. Résultats, `null` et toute autre exception (signaux de contrôle Next.js, erreur interne S2) sont relayés tels quels. Ce n'est pas un second service de lecture : aucune requête, aucune reprise, aucun cache.

Points d'application, limités aux appels de lecture :

| Chemin                    | Mécanisme                                                                                            |
| ------------------------- | ---------------------------------------------------------------------------------------------------- |
| `/galerie`                | `sanitizePublicRead(() => listPublications(...))` dans `page.tsx`                                    |
| Détail                    | via `readPublication`                                                                                |
| `generateMetadata`        | via `readPublication` (même lecture)                                                                 |
| `readPublication` (cache) | l'assainissement est **à l'intérieur** de `cache()` : la promesse rejetée mémoïsée est déjà assainie |

Aucune trace applicative supplémentaire n'a été ajoutée (`anomalies.ts` inchangé) : le journal du framework note désormais une erreur générique avec son `digest`, ce qui suffit.

**Preuves synthétiques** (`tests/web/public-read-sanitization.test.tsx`, 10 tests). Marqueurs fictifs : cause interne, requête SQL, paramètre SQL, chaîne de connexion fictive (`postgres://MARK_…invalid`), cause imbriquée, propriété supplémentaire. Contrôles : l'erreur assainie n'est pas l'objet d'origine, `cause` absent (pas même `undefined`), propriétés propres limitées à `message`, `name`, `stack`, message identique quelle que soit l'entrée, et **aucun marqueur** dans `String()`, `message`, `stack`, `util.inspect` (profondeur 20, `showHidden`) et deux sérialisations JSON des propriétés et descripteurs. Un test témoin confirme que l'erreur brute contient bien les marqueurs (les assertions ne sont pas vides). Chemins réels sans PostgreSQL : sans `APP_DATABASE_URL`, T2 lève lui-même une vraie `PublicReadError` avant toute connexion ; `GalleryPage`, `PublicationPage`, `generateMetadata` et `readPublication` sont exécutés tels quels et rejettent l'erreur assainie, sans `digest` 404. La non-conversion en 404 et le `null` → `notFound()` restent couverts par `publication-route.test.tsx` (inchangé). Hors rendu serveur, `cache()` ne mémoïse pas : la mémoïsation par requête reste déduite de la sémantique de React et **non démontrée** (réserve héritée, §7).

Mutations ciblées (copie hors dépôt, restauration vérifiée par SHA-256) : adaptateur relayant l'erreur brute (7 échecs sur 10), adaptateur rattachant la cause (7 échecs sur 10). Détectées.

**Preuve framework** (`next build` + `next start`, 127.0.0.1:3218, sans variable PostgreSQL ; deux sondes temporaires sous `src/app/probe-s3r1/`, supprimées ; journaux conservés hors dépôt). Une sonde levait une `PublicReadError` synthétique **brute** (témoin), l'autre la même erreur **via l'adaptateur** :

| Sortie                          | Témoin brut                                                       | Via l'adaptateur et `/galerie`                                                                   |
| ------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Journal Next.js (stdout/stderr) | `[cause]`, 5 lignes à marqueurs : SQL, paramètres, chaîne fictive | `Error [PublicReadUnavailableError]`, message fixe, `digest` seul : 0 marqueur, pas de `[cause]` |
| HTTP                            | 500                                                               | 500 (jamais 404)                                                                                 |
| HTML et en-têtes                | 0 marqueur (Next masque déjà le message)                          | 0 marqueur                                                                                       |

Le témoin prouve que le journal est bien le canal de fuite et que la sonde le détecte. La vraie `/galerie` (sans variable) produit la même erreur générique et affiche l'Error Boundary.

**Réserves F07.** Seules les `PublicReadError` sont assainies. Toute autre exception levée par un appel de lecture est relayée telle quelle ; or, dans T2, tout le corps des deux fonctions est sous `try/catch → PublicReadError`, hors le test de slug (pur, avant tout accès base). Aucune extension de politique n'a donc été jugée nécessaire. Le journal d'un vrai incident PostgreSQL n'a pas été reproduit (interdit) : la preuve porte sur des causes synthétiques de forme équivalente. La corrélation d'un incident réel par `digest` reste un sujet S4/exploitation.

## R1.2 S3-F14 — focus visible du H1 de l'Error Boundary

**Diagnostic** (route réelle `/galerie`, sans variable de connexion, Chrome 158 headless piloté par CDP avec émulation de focus, fenêtre 1280×900) :

| Mesure                                | Résultat                                                                                                                            |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Document actif / visible              | `hasFocus() = true`, `visible`                                                                                                      |
| Élément actif au chargement           | `H1#titre-erreur`, `tabindex="-1"`, classe CSS Module `…_title`                                                                     |
| `:focus` / `:focus-visible` sur le H1 | `true` / `true`                                                                                                                     |
| Règles appliquées                     | `.title { font-size }` et `.title:focus { outline: var(--focus-ring); outline-offset: var(--focus-offset) }` présentes et appariées |
| Style calculé du H1                   | `outline-style: solid`, `outline-width: 3px`, `outline-color: rgb(38, 56, 74)`, `outline-offset: 3px`                               |
| Jetons                                | `--focus-ring: 3px solid #26384a`, `--focus-offset: 3px`                                                                            |
| Capture                               | contour sombre de 3 px nettement visible autour du titre                                                                            |
| Tab                                   | focus sur le bouton « Réessayer » (`:focus-visible`), même contour de 3 px mesuré                                                   |
| Contenu                               | texte générique seul ; aucun message technique, `digest` ni marqueur dans l'interface                                               |

**Écart avec la mesure de S3-C et cause identifiée.** La revue S3-D relève, dans `a11y-results.json` de S3-C, un H1 actif avec `outline: none`, offset 0, `focusVisible: false`. Cette mesure est **reproduite à l’identique** (`outline-style: none`, `3px`, `rgb(37, 37, 37)`, offset `0px`, `:focus` faux) en rejouant la même route **sans** émulation de focus : `document.hasFocus()` vaut alors `false`, la page n’a pas le focus système, `:focus` ne s’applique pas et la règle `.title:focus` est donc inactive, bien que `document.activeElement` soit le H1. Le script S3-C ne forçait pas le focus de la page. **Cause établie pour l’écart de mesure : artefact de mesure (page headless sans focus), non un défaut de la règle CSS.** Avec le focus système, le contour est appliqué, visible et mesuré.

Limite : cela démontre la règle dans une page qui a le focus ; cela ne dit pas ce que verrait un utilisateur dont la fenêtre n’a pas le focus (cas sans objet pour la navigation clavier réelle). Aucun contrôle sur navigateur de bureau non headless ni lecteur d’écran n’a été fait. `error.module.css`, `error.tsx` et le retry n’ont **pas** été modifiés. Conformément à la revue S3-D, le traitement du focus H1 reste rattaché à S1-R02 (avant clôture T4), qui n’est pas déclarée résolue : retry après rétablissement réel de PostgreSQL = S4. S3-D1 devra décider si la preuve ci-dessus suffit.

## R1.3 S3-F10 — condition de la note de limite

`GalleryView` utilisait `publications.length >= GALLERY_PAGE_SIZE`. La note dit « les 24 publications les plus récentes », fausse pour tout autre effectif. Remplacé par `=== GALLERY_PAGE_SIZE`. Inchangés : ordre reçu, limite demandée à T2, ensemble des cartes, aucune requête supplémentaire, aucune troncature. Test ajouté pour 23 (pas de note), 24 (note) et 25 (pas de note ; hors chemin nominal puisque T2 plafonne à la limite demandée : le cas ne documente que le comportement du composant). Mutation `===` → `>=` détectée (1 échec).

## R1.4 Qualification de non-régression S3-R1 (après nettoyage des sondes)

| Commande                                                       | Résultat                                                           |
| -------------------------------------------------------------- | ------------------------------------------------------------------ |
| `npm run format:check`                                         | conforme                                                           |
| `npm run typecheck:all`                                        | 0 erreur (NodeNext + Web)                                          |
| `npm run test:web-presentation`                                | 73 tests, 73 réussis (S3-C : 62 ; +10 F07, +1 F10)                 |
| `npm run test:web-boundaries`                                  | 95 tests, 95 réussis                                               |
| Sélection racine hors PostgreSQL (mêmes 12 fichiers qu'en §10) | 354 tests, 353 réussis, 1 ignoré, 0 échec                          |
| `npm run build:web` (après suppression de `.next`)             | OK ; `/galerie` et `/galerie/[slug]` dynamiques (ƒ) ; aucune sonde |
| `npm run check:client-bundle`                                  | 18 fichiers, aucun marqueur                                        |

Les tests éditoriaux et Markdown pertinents sont dans la sélection racine. Les totaux se recouvrent (`test:web-boundaries` ⊂ sélection racine) et ne s'additionnent pas ; `test:web-presentation` est distinct. Suites PostgreSQL non exécutées. Aucune dépendance ajoutée.

## R1.5 Matrice des dix critères T4-AC (point de départ : revue S3-D de Codex)

Les statuts sont ceux de la revue indépendante S3-D. S3-R1 **ne reclasse aucun statut** : la colonne « Apport S3-R1 » décrit seulement les nouvelles preuves de l'implémenteur, que S3-D1 évaluera. Légende : **R** = preuve de remédiation S3-R1, pas encore contre-revue.

| AC   | Exigence                                   | Preuve héritée         | Preuve S3 (revue S3-D)                        | Statut S3-D                    | Apport S3-R1                                                                                                          | Complément S4                           |
| ---- | ------------------------------------------ | ---------------------- | --------------------------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| AC01 | Publications publiques, ordre déterministe | Contrat et services T2 | Ordre reçu conservé, limite demandée          | PARTIALLY VERIFIED             | R : note de limite exacte (`=== 24`, tests 23/24/25).                                                                 | Visibilité et ordre PostgreSQL          |
| AC02 | Cartes vers détails correspondants         | Routage prévu          | Liens et slugs testés                         | PARTIALLY VERIFIED             | —                                                                                                                     | Navigation HTTP avec données réelles    |
| AC03 | Détail éditorial complet                   | Renderer S2            | Sections, métadonnées, crédits, médias testés | PARTIALLY VERIFIED             | —                                                                                                                     | Publication réelle, qualification média |
| AC04 | Aucun contenu non public exposé            | Frontière T2           | Usage de T2 et `null`, métadonnées génériques | PARTIALLY VERIFIED             | R : une erreur de lecture n'est jamais convertie en 404 (tests sur les chemins réels).                                | Brouillon, archive, futur, locale, HTTP |
| AC05 | Markdown inerte                            | Qualification S2       | HTML adverse des composants réexécuté         | PARTIALLY VERIFIED             | —                                                                                                                     | Vraies routes ; H01                     |
| AC06 | Frontières et privilèges préservés         | S1 et T2               | Garde étendue et média contrôlé               | PARTIALLY VERIFIED             | R : plus aucune cause brute transmise au framework (F07) ; garde S1 verte avec le nouveau fichier, sans modification. | Privilèges et contrôles finaux          |
| AC07 | États utilisables et accessibles           | Error Boundary S1      | États et clavier partiellement corroborés     | PARTIALLY VERIFIED             | R : focus H1 démontré avec focus système (R1.2) ; écart avec S3-C expliqué.                                           | Retry réel, erreurs et 404 réels        |
| AC08 | Cinq largeurs vérifiées                    | Socle responsive       | 45 relevés et captures conservés              | SUPPORTED BY REPORTED EVIDENCE | Non rejoué (aucun changement de mise en page).                                                                        | Pages réelles                           |
| AC09 | Retrait démontré                           | Stratégie P2           | Conception dynamique inspectée                | DEFERRED                       | —                                                                                                                     | Preuve PostgreSQL → HTTP obligatoire    |
| AC10 | Vérifications pertinentes et documentées   | Qualifications S1/S2   | Tests, typages, manifeste ; build rapporté    | PARTIALLY VERIFIED             | R : qualification R1.4 (commandes et résultats).                                                                      | Qualification complète T4               |

Aucun AC nécessitant S4 n'est clôturé par ce document.

## R1.6 Matrice des douze invariants (statuts de la revue S3-D, effet de S3-R1)

| INV       | Invariant            | Statut S3-D        | Effet de S3-R1                                                                                                              | Limite / complément                   |
| --------- | -------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| S3-INV-01 | Lecture via T2       | VERIFIED           | Maintenu : l'adaptateur enveloppe l'appel T2, sans nouvelle lecture.                                                        | Lecture réelle en S4                  |
| S3-INV-02 | Ordre et limite      | PARTIALLY VERIFIED | Note de limite exacte (`=== 24`).                                                                                           | Ordre et limite SQL en S4             |
| S3-INV-03 | Navigation           | PARTIALLY VERIFIED | Inchangé.                                                                                                                   | Galerie → détail avec données réelles |
| S3-INV-04 | Structure éditoriale | VERIFIED           | Inchangé ; `generateMetadata` propage l'erreur assainie.                                                                    | Alimentation T2 en S4                 |
| S3-INV-05 | Rendu inerte         | VERIFIED           | Inchangé.                                                                                                                   | Confirmation sur routes alimentées    |
| S3-INV-06 | Destinations média   | PARTIALLY VERIFIED | Inchangé.                                                                                                                   | Octets, SVG réel, distribution        |
| S3-INV-07 | États et anomalies   | PARTIALLY VERIFIED | R : erreur de lecture ≠ 404, cause supprimée (F07) ; focus H1 démontré (F14).                                               | Statuts réels                         |
| S3-INV-08 | Dynamique / retrait  | PARTIALLY VERIFIED | Inchangé.                                                                                                                   | Retrait HTTP et mémoïsation           |
| S3-INV-09 | Accessibilité        | PARTIALLY VERIFIED | R : mesure du focus H1 corrigée (R1.2).                                                                                     | Zoom texte, lecteur d'écran           |
| S3-INV-10 | Frontières S1/S2     | VERIFIED           | Maintenu : aucun alias, garde, analyseur AST, S2 ni T2 modifié.                                                             | Limites héritées S1-R03               |
| S3-INV-11 | Chaîne et build      | PARTIALLY VERIFIED | Re-qualifié (R1.4).                                                                                                         | PostgreSQL exclu                      |
| S3-INV-12 | Preuves et réserves  | PARTIALLY VERIFIED | Matrice AC fournie (F09) ; le §6 (« journaux du framework non couverts ») est remplacé par R1.1 pour les `PublicReadError`. | À rapprocher par S3-D1                |

## R1.7 Réserves et compléments

- **S1-R01** (qualification PostgreSQL), **S1-R02** (accessibilité interactive : retry après rétablissement réel de PostgreSQL ; la revue S3-D place le traitement du focus H1 dans S1-R02, avant clôture T4), **S1-R03** (limites de l'analyse statique), **S2-R01 / H01** (robustesse Markdown, obligatoire avant S4 et diffusion) : inchangées, aucune n'est fermée ici.
- S4 : retrait éditorial de bout en bout (AC09), mémoïsation `cache()` sur données réelles, visibilité et ordre réels, corrélation d'un incident réel par `digest`.
- Retenues de la revue S3-D, non traitées dans R1 : F08 (500 de l'optimiseur sur antislash, limite documentée), F11 (refus SVG non qualifié sur de vrais octets), F12 (mémoïsation), F13 (bornes média 200 caractères / 4 répertoires / 20 000 px à valider avec le catalogue), `localPatterns` plus large que la garde applicative, `public/media/` directement accessible, médias distants T3 incompatibles, apostrophes (cosmétique).
- Aucun de ces points n'est déclaré fermé par ce document : la fermeture relève de S3-D1 et du propriétaire.
