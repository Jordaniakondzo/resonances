# Résonances V1 — T4-P3/S1 : notes d'intégration serveur

Statut : notes techniques de S1 (frontières Web). Elles ne modifient aucune décision validée ; elles documentent l'implémentation de T4-P2-D01/D02 et les contraintes préparées pour S3.

## 1. Garde de frontière (`tests/web-boundaries.test.ts`)

Le graphe d'imports relatifs est analysé par zone :

| Zone | Contenu | `pg` / `drizzle-orm` | `APP_DATABASE_URL` |
|---|---|---|---|
| `app` | Server Components sous `src/app/` | interdits | interdit |
| `t2` | fermeture de `src/services/public-publications.ts`, vérifiée **comme racine indépendante** (même sans page consommatrice) **et** lorsqu'elle est atteinte depuis une page serveur, uniquement par ce service | autorisés | autorisé dans `src/repositories/public-database.ts` seulement |
| `client` | fichiers `"use client"` et tout ce qu'ils importent | interdits | interdit |

Dans toutes les zones restent interdits : moteur D03, scripts, migrations, `drizzle-kit`, `postgres`.

**Fermeture T2 : liste d'autorisation par défaut-refus (S1-FIX-02).** En zone `t2`, tout module relatif atteint qui n'est pas dans `T2_ALLOWED_MODULES` est une violation, quel que soit son nom : le service, `src/repositories/public-publications.ts`, `src/repositories/public-database.ts` et `db/public-views.ts`. Un nouveau module privé (lecteur ou dry-run D03, utilitaire partagé) n'est donc jamais autorisé par omission ; l'étendre est une décision explicite à relire. Un test vérifie que la fermeture réelle est exactement cette liste (aucune autorisation morte). Les listes de préfixes interdits restent en défense en profondeur.

**Analyse syntaxique (S1-F02-FIX-AST).** Chaque fichier atteint est analysé **une seule fois** par `@babel/parser` (devDependency directe, version exacte 8.1.0, MIT ; greffon `typescript` pour `.ts`, `typescript` + `jsx` pour `.tsx`, `jsx` pour `.js`/`.jsx`/`.mjs` ; `errorRecovery: false`). `tests/support/env-access.ts` ne fait que **collecter des faits** : imports (statiques, réexports, `import()` littéraux, `require()`), lectures d'environnement, constructions sensibles, mentions `*DATABASE_URL`. La **politique** par zone et le **parcours du graphe** restent dans `tests/web-boundaries.test.ts`. Le lexer maison et l'extraction des imports par expressions régulières ont été supprimés : ils ne distinguaient pas regex et division, ni texte JSX et code, ni `process` de `process`, et chaque erreur masquait silencieusement du code réel. **Un fichier non analysable est une violation**, jamais ignoré. Les syntaxes de types TypeScript et les déclarations `declare` (sans existence à l'exécution) ne sont pas analysées ; les commentaires, chaînes et textes JSX ne sont pas du code.

**Noms d'éléments JSX (S1-AST-01).** Un nom d'élément JSX est du code exécutable : les transformations JSX (React, TypeScript, SWC de Next.js) compilent `<a.b.c />` en l'expression `a.b.c` et `<Nom />` en la variable `Nom`. L'analyse traite donc `JSXMemberExpression` comme un accès membre (jamais calculé ni optionnel, donc jamais canonique en T2) et la racine `JSXIdentifier` comme une référence, soumise aux mêmes règles que le JavaScript ordinaire : `<process.env.SECRET_TOKEN />` est une lecture de `SECRET_TOKEN`, `<globalThis.process.env.X />` un accès à l'objet global, `<Card.constructor />` un accès `.constructor`. Ne sont pas des références : les propriétés d'une chaîne JSX (`Card` dans `<UI.Card />`), un nom simple en minuscule ou avec tiret (`<div>`, `<process />`, `<my-element>` : élément intrinsèque, c'est-à-dire une chaîne), les noms d'attributs et les noms à espace de noms (`<svg:rect>`). Toute autre position d'un `JSXIdentifier` est traitée comme une référence (refus par défaut). La balise fermante n'est pas réanalysée : `@babel/parser` rejette une balise fermante différente de l'ouvrante.

**Extraction partagée des imports (S1-AST-02).** `tests/web-resolve-aliases.test.ts` n'a plus d'extraction par expressions régulières : il consomme `analyseFile` / `importSpecifiers` de `tests/support/env-access.ts`, comme la garde. Chaque fichier atteint par son parcours est analysé une fois ; un fichier non analysable y est un problème signalé. Un `import(expression)` non littéral n'a pas de spécificateur : il reste une construction `computed-dynamic-import`, refusée dans toutes les zones par la garde.

Variables admises (inchangé) :

- `APP_DATABASE_URL` : seulement dans `src/repositories/public-database.ts`, zone `t2`.
- Variables de configuration Next.js (`NODE_ENV`, `NEXT_RUNTIME`, `NEXT_PUBLIC_*`) : toujours permises.
- Zone `t2` : toute autre variable est rejetée, qu'elle ressemble ou non à un secret.
- Zones `app` et `client` : rejet des noms ressemblant à un secret ou à une connexion (`DATABASE`, `POSTGRES`, `PG*`, `PASSWORD`, `SECRET`, `TOKEN`, `CREDENTIAL`, `CONNECTION`, `_DSN`, `API_KEY`, `PRIVATE_KEY`) ; les autres noms ne sont pas restreints.
- Tout identifiant, chaîne ou gabarit (hors texte JSX) nommant `*DATABASE_URL` est traité comme une lecture de ce nom.

**Zone `t2` : politique restrictive (refus par défaut).**

- Seule forme d'accès admise : `process.env.NAME`, non calculée et non optionnelle. Sont rejetés : `process?.env`, `process.env?.X`, `process.env["X"]`, `process.env[expr]`, la déstructuration de `process.env`, les alias, et tout autre usage de `process` (`process.cwd()`, `process.getBuiltinModule(...)`...).
- Constructions refusées sans analyse : `globalThis`, `global`, `Reflect`, `eval`, `Function`, `require` (y compris `import x = require(...)`), `module`, `exports`, `import.meta`, tout `import()` dynamique, les accès `.constructor` et les primitives de prototype (`getPrototypeOf`, `setPrototypeOf`, `getOwnPropertyDescriptor(s)`, `defineProperty`/`defineProperties`, `__proto__`, `__define/lookupGetter/Setter__`), y compris en déstructuration, et tout accès membre calculé à clé non littérale (`o[key]` ; `rows[0]` reste admis). Une **déclaration** de constructeur de classe (`PublicReadError`) n'est pas un accès et reste admise.
- Paquets externes : liste blanche exacte `pg`, `drizzle-orm`, `drizzle-orm/node-postgres`, `drizzle-orm/pg-core` (`T2_ALLOWED_PACKAGES`). Tout autre paquet est refusé, y compris `node:*` (`node:fs` pourrait lire un `.env`) et `dotenv`. La liste n'est pas déduite des imports rencontrés ; l'étendre est une décision relue.
- Le test de la fermeture réelle vérifie en plus : aucune construction sensible, toutes les lectures canoniques, paquets dans la liste blanche.

**Zones `app` et `client`.**

- Formes résolues : `process.env.X`, `process.env["X"]`, chaînage optionnel, `import.meta.env.X`, déstructuration à clés statiques de `process.env`. Les noms sont contrôlés comme ci-dessus.
- Signalées comme non résolubles : clé calculée, élément rest, alias (`const e = process.env`, `const p = process`), spread ou argument (`{ ...process.env }`, `Object.keys(process.env)`), `process[expr]`.
- Refusées : `process.X` autre que `env` (dont `getBuiltinModule`), `globalThis`/`global`, `Reflect`, `eval`, `Function`, `require`, `module`/`exports`, accès `.constructor`, `import(expr)` à destination non littérale, et les modules intégrés `process`, `module`, `vm`, `worker_threads`, `child_process` (avec ou sans `node:`).
- Restent admis : `import()` littéral (sa cible est contrôlée par le parcours du graphe), `import.meta` hors `env`, accès calculés ordinaires (`items[index]`).

Autres règles :

- Importer un repository ou `db/` directement depuis une page échoue (la fermeture T2 n'est entrée que par le service).
- `"use client"` n'est accepté que dans `src/app/error.tsx` ; ce fichier ne doit importer aucun module local (hors CSS).
- **Détection de la directive (S1-AST-04).** Un module est un Client Component lorsque `"use client"` appartient à son **prologue de directives**, à n'importe quelle position parmi les directives initiales (`"use strict"; "use client";` compris), commentaires intercalés admis. Le prologue est un fait de l'analyse AST (`directives`, issu de `program.directives` de Babel), comparé sur la **valeur décodée** (`"use \x63lient"` compte), comme Next.js ; l'ancienne expression régulière, qui n'acceptait que la première instruction, est supprimée. Chaque fichier n'est analysé qu'une fois par parcours : la classification, la politique de zone et le graphe partagent les mêmes faits. Ne classent pas un module : une chaîne ordinaire (`const s = "use client"`), une directive dans une fonction imbriquée, un texte JSX ou un gabarit. Un fichier non analysable n'a pas de prologue et reste rejeté (`cannot parse`). Comportement comparé, par une sonde jetable hors du projet, avec la transformation SWC de Next.js 16.4.5 installée : mêmes classifications pour la directive seule, après `"use strict"`, parmi plusieurs directives et commentaires, sans point-virgule, avec échappement, ainsi que pour les cas non client. **Divergence connue** : un `"use client"` placé après une autre instruction ou entre parenthèses n'est pas une directive pour la garde (module serveur), alors que Next.js refuse de compiler ce fichier (« The "use client" directive must be placed before other expressions ») ; le build échoue donc avant toute fuite, mais la garde ne le signale pas elle-même.
- Les ressources non sources (CSS Modules) ne sont ni parcourues ni analysées comme du code ; en zone `t2`, la liste blanche ne contient que des modules `.ts`.

**Preuves.** Un corpus adverse (`adversarial corpus` dans `tests/web-boundaries.test.ts`) exige au moins une violation **avec le motif attendu** pour chaque contournement connu (contre-exemple `globalThis?.["process"]`, échappements Unicode, pièges regex/division, JSX français, imports dynamiques avec espace, commentaire ou gabarit, réflexion, `node:fs`, `dotenv`, réexports, syntaxe invalide...), et zéro violation pour du code légitime (texte JSX, chaînes, commentaires, regex, constructeur de classe). Quatre mutations de la politique (liste blanche T2 des modules, formes non canoniques, liste blanche des paquets, imports dynamiques calculés) ont été vérifiées comme faisant échouer les tests attendus. S1-AST-01 ajoute un corpus JSX (`S1-AST-01: ...`), exécuté sur de vrais fichiers `page.tsx`, `page.jsx` et `error.tsx` client ; quatre mutations de l'analyseur (`JSXIdentifier` non inspecté, `JSXMemberExpression` hors accès membre, tout `JSXIdentifier` traité comme variable, règle des éléments intrinsèques supprimée) font chacune échouer au moins un de ces tests. Pour S1-AST-02, les nouveaux auto-contrôles du test d'alias (import commenté, `import()` littéral commenté, fichier non analysable) échouaient avec l'ancienne extraction par expressions régulières.

**Limites.** Analyse statique, pas une garantie contre toute fuite de secret :

- Pas d'analyse de flux : une valeur passée par variables, fonctions ou objets n'est pas suivie au-delà des formes décrites ; une obfuscation réflexive en plusieurs étapes hors des primitives interdites reste possible (en zones `app`/`client`, les accès calculés ordinaires sont permis, donc `x["constr" + "uctor"]` n'y est pas détecté). La revue humaine reste nécessaire.
- Les dépendances de `node_modules` ne sont pas analysées. En particulier, le pilote `pg` peut lire lui-même `PGHOST`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`, `PGSSLMODE`... lorsque la chaîne de connexion ne les fournit pas : l'environnement d'exécution Web ne doit contenir aucune variable `PG*` d'un rôle privilégié.
- La configuration réelle du déploiement (contenu de l'environnement, privilèges du rôle) n'est pas vérifiée ici ; elle doit rester à privilèges minimaux indépendamment de la garde.
- Next.js injecte au build les `NEXT_PUBLIC_*` et toute clé `env` de `next.config` ; un secret nommé `NEXT_PUBLIC_*` ou ajouté à `env` serait publié. `next.config.ts` n'est pas analysé par cette garde.
- `check:client-bundle` ne cherche que des marqueurs (noms, préfixes `postgres://`), pas les valeurs réelles des secrets, ni le HTML produit côté serveur.
- Les alias de chemins (`paths`) ne sont pas suivis (aucun n'est défini aujourd'hui) ; un import dynamique littéral vers un module relatif inexistant n'est pas parcouru.
- Contrat Node (S1-AST-03) : `@babel/parser` 8.1.0 exige Node `^22.18.0 || >=24.11.0`. `engines.node` du projet (et la racine du lockfile) est donc `>=24.11.0`, intersection avec l'ancien `>=24` ; aucune autre dépendance directe n'est plus stricte (Next.js `>=20.9.0`, TypeScript `>=16.20.0`, tsx `>=18.0.0`).

## 2. `error.tsx` (T4-P2-D02)

Composant client minimal : message fixe, bouton « Réessayer » (`retry()`), focus déplacé sur le titre, avec un indicateur de focus explicite (les tokens `--focus-ring` / `--focus-offset`). Le comportement clavier et visuel doit encore être vérifié dans un navigateur sur une erreur réelle (non fait à ce stade). Il n'affiche ni `error.message` ni `error.digest`. Une ressource inexistante relève de `not-found.tsx` (404), pas de cette frontière.

## 3. Rendu dynamique (T4-P2-D08) — contraintes pour S3

Vérifié sur une page de sonde temporaire (supprimée) : `export const dynamic = "force-dynamic";` donne une route `ƒ (Dynamic)` au build Next.js 16.4.5, et le build réussit **sans** `APP_DATABASE_URL` (la connexion est ouverte paresseusement).

Pour S3 : déclarer `dynamic` dans chaque `page.tsx` de `/galerie` et `/galerie/[slug]` (pas dans le layout racine, pour ne pas rendre dynamiques Home et 404) ; aucun cache éditorial ; pas de Suspense/streaming sans test du statut HTTP. La preuve de retrait relève de S4.

## 4. Imports `.js` de T2 et Turbopack (T4-S1-RESOLVE-01)

Les modules T2 importent `./x.js` pour `x.ts` (NodeNext, requis par `npm run build` et `tsx`). Turbopack (Next 16.4.5) ne réécrit pas `.js` → `.ts` : une page important le service échoue avec `Module not found: Can't resolve '../repositories/public-publications.js'`, y compris pour les imports imbriqués. `experimental.extensionAlias` est réservé à webpack ; `turbopack.resolveAlias` résout ses cibles depuis la racine du projet.

**Correction retenue** : quatre alias à clé exacte dans `next.config.ts` (`turbopack.resolveAlias`), sans changer de bundler ni les sources T2.

| Spécificateur | Cible |
|---|---|
| `../../db/public-views.js` | `./db/public-views.ts` |
| `../repositories/public-database.js` | `./src/repositories/public-database.ts` |
| `../repositories/public-publications.js` | `./src/repositories/public-publications.ts` |
| `./public-database.js` | `./src/repositories/public-database.ts` |

Les clés s'appliquent à tout le graphe Web. `tests/web-resolve-aliases.test.ts` vérifie l'exhaustivité (tout `.js` qui ne résout qu'en `.ts` a un alias, aucun alias inutile), la correspondance exacte clé → fichier pour chaque occurrence (collision) et l'absence de motif générique. Ajouter un import `.js` en T2 sans alias fait échouer ce test. Un import `.js` orphelin (ni fichier `.js`, ni cible `.ts`/`.tsx`) est signalé séparément. Ce test est exécuté par `npm run test:web-boundaries`, avec les tests de frontière.

Les pages et composants de `src/app/` importent **sans extension** (résolution `bundler`) : ils n'ont pas besoin d'alias. Un `.js` écrit dans une page est signalé par le test.

Limites : seul le graphe du projet est analysé ; une recherche ponctuelle n'a trouvé aucune de ces chaînes dans `node_modules`.

## 5. Sélection de tests hors PostgreSQL (T4-S1-I1)

Commande réellement exécutée lors de T4-S1-I1 (Node 24.15.0, sans variable de connexion PostgreSQL dans l'environnement), liste de fichiers développée :

```bash
env -u APP_DATABASE_URL -u DATABASE_URL -u TEST_DATABASE_URL -u PGHOST -u PGPASSWORD \
  npx tsx --test tests/connection-cleanup.test.ts tests/dry-run.test.ts \
  tests/editorial.test.ts tests/import-plan.test.ts tests/public-read.test.ts \
  tests/snapshots.test.ts tests/source-loader.test.ts \
  tests/web-boundaries.test.ts tests/web-resolve-aliases.test.ts
```

Les neuf fichiers ci-dessus sont ceux de `tests/*.test.ts`, après deux exclusions :

- tous les fichiers `*.pg.test.ts` ;
- `tests/schema.test.ts` et `tests/import-reader.test.ts`, qui ne portent pas le suffixe `.pg` mais exigent `TEST_DATABASE_URL` dès leur chargement.

Résultat : 272 réussites, 0 échec, 1 ignoré (liens symboliques de fichiers non permis sur la plateforme Windows).

Cette sélection ne remplace pas la suite générale `npm test`, qui exige l'instance PostgreSQL de test dédiée (réserve S1-R01).
