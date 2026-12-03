# Résonances V1 — T4-P3/S3 : Contrat opérationnel des pages publiques

**Identifiant :** T4-S3-IMPLEMENTATION-CONTRACT  
**Version :** 1.0  
**Statut :** APPROVED — 2 décembre 2026  
**Date :** 2 décembre 2026  
**Baseline :** `60af9d32c6fbd23832c9a1752506297278d2f430`  
**Branche :** `main`  
**Niveau de risque :** CRITICAL  
**Sous-tranche :** T4-P3/S3 — Galerie et Publication

## 1. Objet et autorité

Ce contrat définit les conditions opérationnelles d'implémentation, de qualification et de revue indépendante des pages publiques Galerie et Publication de Résonances V1.

Il traduit les arbitrages S3-B approuvés par le propriétaire à la suite du rapport T4-P3-S3-A-FEASIBILITY.

Il ne remplace ni les exigences de la spécification V1, ni le contrat éditorial, ni les critères d'acceptation T4.

Références d'autorité :

- AGENTS.md ;
- RESONANCES-V1-SPECIFICATION.md ;
- RESONANCES-V1-L0-DECISIONS.md ;
- RESONANCES-V1-DATA-CORE.md ;
- RESONANCES-V1-EDITORIAL-CONTRACT.md ;
- RESONANCES-V1-D03-IMPORT-DESIGN.md ;
- RESONANCES-V1-T4-DESIGN-CONTRACT.md ;
- RESONANCES-V1-T4-P2-ARCHITECTURE-ADDENDUM.md ;
- RESONANCES-V1-T4-S1-CLOSURE.md ;
- RESONANCES-V1-T4-S2-IMPLEMENTATION-CONTRACT.md ;
- RESONANCES-V1-T4-S2-CLOSURE.md.

Référence de faisabilité :

`docs/audits/T4-P3-S3-A-FEASIBILITY-60af9d3.md`

Le rapport de faisabilité constitue une source de constats et de recommandations. Ses propositions ne deviennent des exigences que lorsqu'elles sont explicitement retenues dans ce contrat ou dans une décision approuvée.

Toute contradiction matérielle entre les documents d'autorité doit être signalée au propriétaire avant implémentation du point concerné.

L'approbation du présent contrat n'autorise pas à elle seule une intervention technique ou une mutation Git.

## 2. Objectif et périmètre

S3 doit assembler les capacités existantes T2, S1 et S2 pour réaliser :

- `/galerie` ;
- `/galerie/[slug]` ;
- les composants de présentation associés ;
- l'affichage contrôlé des médias ;
- la navigation publique minimale ;
- les états vide, erreur, absence et média indisponible ;
- l'adaptation responsive ;
- les garanties d'accessibilité prévues par T4.

S3 ne doit pas introduire :

- lecture publique des Reflections ;
- GalleryQuestion ;
- recherche ;
- filtres ;
- pagination ;
- relations intertypes ;
- administration ou CMS ;
- comptes utilisateurs ;
- fonctionnalités sociales ;
- nouveau mécanisme de lecture publique ;
- import D03 ;
- migration SQL ;
- changement de privilèges ;
- fournisseur média définitif ;
- déploiement.

Aucune modification de T2, du modèle de données ou de la politique éditoriale D03 n'est autorisée.

La résolution de S2-R01 relève de T4-S2-H01, hors du périmètre de S3.

## 3. Baseline et préservation de l'environnement

Avant toute intervention ultérieure autorisée :

- vérifier HEAD sur la baseline obligatoire ;
- vérifier la branche main ;
- vérifier l'index vide ;
- préserver le stash GitHub Desktop ;
- identifier les fichiers non suivis préexistants ;
- vérifier l'absence de sondes temporaires résiduelles.

Le rapport S3-A conservé localement dans `docs/audits/` est un fichier préexistant autorisé hors candidat S3.

Le présent contrat, une fois enregistré et approuvé, constituera un ajout documentaire autorisé à prendre en compte dans l'inventaire initial.

Ces exceptions ne permettent pas de considérer d'autres modifications inattendues comme légitimes.

Le rapport S3-A doit rester inchangé pendant l'implémentation.

## 4. Registre des décisions S3-B

### S3-D01 — Architecture de présentation

**Décision : APPROVED — THIN PAGES AND SERVER PRESENTATION COMPONENTS.**

Les routes sont des Server Components minces.

Elles assurent :

- l'appel au service T2 ;
- la gestion des paramètres ;
- la distinction entre absence et erreur ;
- la délégation à des composants de présentation.

Les composants spécialisés sont organisés sous `src/components/`, conformément à la structure du projet.

Ils reçoivent des props structurelles minimales.

Ne pas dupliquer intégralement les DTO T2.

La compatibilité des props avec les données fournies doit être vérifiée par le typage Web.

Aucun composant de présentation n'accède directement à T2, aux repositories, à PostgreSQL ou aux modules privés D03.

### S3-D02 — Stratégie média

**Décision : APPROVED — LOCAL-FIRST NEXT/IMAGE.**

Utiliser `next/image` avec des médias locaux contrôlés.

Aucun fournisseur distant n'est autorisé dans S3.

La configuration doit conserver une liste `remotePatterns` vide.

L0-D07, concernant la stratégie définitive d'hébergement des médias, reste ouverte.

L'utilisation d'un élément HTML `img` en remplacement de `next/image` nécessite un nouvel arbitrage.

Les données synthétiques T3 ne constituent pas une autorisation de diffusion.

### S3-D03 — Politique des destinations et anomalies média

**Décision : APPROVED WITH REFINEMENTS.**

Une garde applicative pure doit contrôler chaque destination média avant transmission à `next/image`.

La politique repose sur une liste positive restrictive.

Le préfixe local retenu est `/media/`.

Les formats initiaux proposés sont JPEG, PNG et WebP. Leur prise en charge effective doit être vérifiée dans le lot C2. Toute extension de cette liste doit être justifiée.

Refuser notamment :

- les URL distantes ;
- les URL relatives au protocole ;
- les schémas `data:`, `blob:` et `file:` ;
- les SVG ;
- les chemins hors du préfixe autorisé ;
- les segments ambigus ;
- les traversées de répertoires ;
- les caractères de contrôle ;
- les antislashs ;
- les séquences encodées ;
- les paramètres de requête et fragments.

La garde ne doit ni décoder ni normaliser une destination refusée pour la rendre acceptable.

La configuration de l'optimiseur doit appliquer une restriction locale cohérente avec cette politique.

Une destination autorisée par la garde n'est pas nécessairement un fichier existant, un contenu valide ou un média autorisé éditorialement.

Le texte alternatif doit être non nul et non blanc.

Les dimensions valides permettent de préserver les proportions. En leur absence, utiliser un conteneur à ratio réservé.

Les dimensions incohérentes ne doivent pas être transmises telles quelles au composant.

Une image refusée ou absente donne lieu à une présentation neutre :

« Image indisponible ».

Aucun chargement ne doit être déclenché pour une destination refusée.

L'échec d'une requête portant sur une destination autorisée doit être distingué du refus préalable de la destination.

Le comportement natif en cas d'échec de chargement est retenu initialement, sans nouveau Client Component.

Si la qualification démontre qu'il est insuffisant, demander un arbitrage.

### S3-D04 — Composition de la galerie

**Décision : APPROVED — REGULAR RESPONSIVE GRID.**

La galerie contient :

- un titre principal « Galerie » ;
- l'introduction approuvée ;
- une liste sémantique de cartes ;
- un état vide explicite.

Introduction officielle :

« Des images, des textes et des questions ouvertes pour explorer les multiples expressions de l'amour, de la présence et des liens humains. »

Les cartes présentent :

- le média contrôlé ou son état de remplacement ;
- le titre ;
- l'accroche lorsqu'elle est disponible ;
- les thèmes sous forme non interactive ;
- un lien vers la Publication.

Le titre constitue le lien principal de la carte.

Une extension CSS de sa zone cliquable est possible si elle ne compromet ni le focus, ni la sélection de texte, ni l'accessibilité.

Ne pas introduire de liens imbriqués.

Ne pas afficher la date dans la carte pour cette première version.

Ne pas tronquer arbitrairement le titre ou l'accroche.

Préserver l'ordre fourni par T2.

Ne pas retrier ni filtrer les résultats.

La limite reste 24 conformément à T4/P2.

Lorsque 24 éléments sont reçus, afficher :

« Affichage des 24 publications les plus récentes. »

Ne pas effectuer de requête supplémentaire afin de déduire un total.

État vide :

« Aucune publication n'est disponible pour le moment. »

La priorité de chargement de la première image doit être justifiée par sa position effective et la qualification visuelle. Ne pas précharger systématiquement les médias sans nécessité.

### S3-D05 — Composition de la Publication

**Décision : APPROVED — CONTRACTUAL EDITORIAL STRUCTURE.**

La page utilise une structure d'article sémantique.

Ordre attendu :

1. Navigation de retour vers la Galerie.
2. Thèmes.
3. Titre principal.
4. Accroche éventuelle.
5. Date de publication.
6. Média et métadonnées associées.
7. Observation.
8. Évocation.
9. Réflexion.
10. Question ouverte.

Les quatre sections éditoriales sont des sections sémantiques possédant chacune un titre H2.

Le renderer S2 traite leur contenu interne.

Le média est présenté dans une figure lorsque cela convient à sa structure.

La légende et les crédits utilisent les champs réellement exposés par T2.

Ne pas inventer d'auteur, de source ou de licence manquante.

Ne pas transformer automatiquement les métadonnées de crédit en liens actifs.

Les crédits disponibles doivent rester lisibles, y compris lorsque l'image ne peut pas être affichée.

Les dates doivent être formatées de manière déterministe, en français et avec un fuseau explicitement fixé.

UTC constitue la proposition opérationnelle initiale, sous réserve d'une exigence documentaire contraire.

Les métadonnées Next.js restent limitées aux besoins de titre et de description de T4.

Canonical, Open Graph, sitemap et autres extensions SEO restent hors périmètre lorsqu'ils ne sont pas exigés par T4.

Ne pas ajouter de sous-texte éditorial à Évocation sans approbation.

### S3-D06 — Titre et accroche

**Décision : APPROVED — ESCAPED PLAIN TEXT.**

Afficher les titres et accroches en texte React échappé.

Ne pas les interpréter en Markdown, MDX ou HTML.

Les caractères de syntaxe Markdown éventuels restent littéraux.

Ne pas étendre le renderer S2 pour cette finalité.

Documenter la convention éditoriale de texte brut sans modifier les règles d'import D03.

### S3-D07 — Locale et navigation

**Décision : APPROVED — FRENCH AND MINIMAL NAVIGATION.**

L'interface est en français.

La Galerie et le détail utilisent la même locale publique, `fr`.

L'usage explicite de la locale ou du défaut T2 est acceptable si la cohérence est démontrée et protégée par les tests pertinents.

Aucune nouvelle route internationalisée.

Navigation principale :

- Accueil ;
- Galerie.

La page de détail propose un retour vers la Galerie.

Aucun lien vers des fonctionnalités inexistantes.

Ne pas introduire de menu hamburger ou de Client Component uniquement pour cette navigation.

Préserver le lien d'évitement et les garanties d'accessibilité existantes.

### S3-D08 — Rendu dynamique et cache

**Décision : APPROVED WITH REFINEMENTS.**

Les deux routes publiques doivent respecter une stratégie dynamique conservatrice.

Utiliser `force-dynamic` par page, conformément à la version et à la configuration Next.js inspectées.

Ne pas rendre dynamiques sans nécessité les autres routes.

Ne pas introduire :

- génération statique des Publications ;
- cache persistant de données ;
- revalidation planifiée ;
- `generateStaticParams` ;
- `unstable_cache` ;
- `loading.tsx` ;
- Suspense explicite autour des lectures publiques ;
- configuration globale de streaming ou de cache non justifiée.

La mémoïsation React limitée à une requête peut être étudiée si les métadonnées dynamiques conduisent effectivement à une double lecture.

Son introduction doit préserver les garanties de visibilité, être documentée et rester distincte d'un cache persistant.

Étudier la désactivation du prefetch des liens de Publication.

Ne pas prétendre qu'elle constitue à elle seule une preuve de retrait éditorial.

Les métadonnées doivent respecter les mêmes conditions d'accès que la page de détail.

Aucune information relative à une Publication inaccessible ne doit être exposée dans les métadonnées.

Le statut HTTP réel des pages absentes reste à démontrer.

Un éventuel HTTP 200 accompagné de `noindex` ne doit pas être présenté comme un HTTP 404 conforme.

Ne pas introduire `htmlLimitedBots: /.*/` préventivement.

Toute adaptation globale nécessaire à la conformité du statut HTTP doit faire l'objet d'un arbitrage.

### S3-D09 — États, anomalies et journalisation

**Décision : APPROVED WITH CORRECTIONS.**

Comportements retenus :

| Situation | Comportement |
|---|---|
| Galerie vide | Message explicite |
| Titre nul ou blanc dans la Galerie | Carte conservée avec « Publication sans titre » |
| Titre nul ou blanc au détail | Erreur de présentation contrôlée |
| Accroche absente ou blanche | Absence de bloc d'accroche |
| Section nulle ou blanche | H2 conservé et mention neutre |
| Média absent ou refusé | Présentation « Image indisponible » |
| Chargement média échoué | Comportement natif à qualifier |
| Publication inaccessible | Mécanisme notFound |
| Erreur de lecture T2 | Error Boundary |
| Diagnostic de neutralisation S2 | Rendu sûr conservé, diagnostic serveur minimal |
| Erreur interne S2 | Propagation vers Error Boundary |

La mention neutre de section absente est :

« Cette section n'est pas disponible. »

Une section neutralisée sans contenu résiduel doit faire l'objet d'un traitement explicite cohérent avec cette politique, sans afficher de diagnostic technique.

Une carte anormale ne doit pas être omise silencieusement.

L'anomalie de titre au détail ne doit pas être transformée en 404.

La réutilisation de la page 404 existante est prioritaire. Une page 404 spécifique à la Galerie peut être créée si son utilité est démontrée.

Les journaux applicatifs doivent rester minimaux et assainis.

Ils peuvent contenir, lorsque pertinent :

- une catégorie d'anomalie ;
- un identifiant public validé ;
- un nom de section contractuel ;
- un code de diagnostic S2 ;
- un numéro de ligne.

Ne jamais journaliser :

- le contenu éditorial brut ;
- une destination média refusée sous sa forme brute ;
- les données privées ;
- les secrets ;
- la propriété `cause` brute de `PublicReadError` ;
- des messages SQL ou informations de connexion.

Ne pas introduire de télémétrie externe.

### S3-D10 — Identité visuelle

**Décision : APPROVED — ALIGN WITH SPECIFICATION.**

Conserver la palette et les choix typographiques déjà approuvés.

Titres : Playfair Display.

Texte courant : Inter.

Valeurs opérationnelles :

| Paramètre | Valeur |
|---|---|
| Largeur maximale de page | 1360 px |
| Gouttière mobile minimale | 20 px |
| Largeur de lecture | 68ch |
| Rayon des images | 8 px |
| Ratio média des cartes | 3:2 |
| Ratio média du détail | Proportions originales lorsque connues |
| Ombres des cartes | Aucune par défaut |
| Couleurs par thème | Aucune |

La modification des tokens de largeur et de gouttière est autorisée dans le futur mandat S3-C afin de résoudre l'écart X-1 identifié dans S3-A.

Les effets de ces changements sur l'accueil et les états existants doivent être vérifiés.

La grille utilise une, deux ou trois colonnes en fonction de la largeur disponible.

Les seuils CSS définitifs doivent résulter de la qualification responsive, sans modifier la direction visuelle approuvée.

Les images de détail doivent préserver autant que possible la composition originale.

Les styles Markdown restent limités au périmètre de lecture concerné.

Ne pas modifier globalement les éléments HTML d'une manière susceptible d'affecter les pages existantes.

Ne pas ajouter de bibliothèque de composants.

### S3-D11 — Qualification sans PostgreSQL

**Décision : APPROVED — DEDICATED WEB TEST PIPELINE.**

Une chaîne de qualification Web dédiée est retenue pour les composants `.tsx`.

Orientation :

- tests sous `tests/web/` ;
- configuration Bundler et JSX ;
- extension ciblée de `tsconfig.web.json` ;
- script `test:web-presentation` ;
- traitement des CSS Modules exclusivement dans les tests.

Préserver le programme TypeScript racine NodeNext.

La modification ciblée de `tsconfig.web.json` et l'ajout du script de test pourront être autorisés par le mandat S3-C.

Aucune modification de dépendance ou de lockfile.

Le lot C1 doit démontrer la faisabilité de cette chaîne avant de construire les composants fonctionnels.

Les tests utilisent des DTO synthétiques transmis aux composants.

Aucun chemin de lecture fictif ne doit devenir accessible depuis les routes publiques finales.

Une sonde temporaire de présentation est envisageable pour la qualification navigateur, sous autorisation explicite dans le mandat S3-C.

Les preuves de sonde restent distinctes des preuves des véritables pages.

### S3-D12 — Extension de la garde S1

**Décision : APPROVED — RESTRICTIVE BOUNDARY EXTENSION.**

Étendre la couverture de la garde aux composants sous `src/components/`.

Le contrôle doit s'appliquer également aux composants qui ne sont pas encore importés par les routes.

Étendre la politique restrictive relative aux directives `"use client"` à cette arborescence.

L'unique module applicatif client explicitement autorisé demeure l'Error Boundary S1 existante.

Cette restriction n'interdit pas l'utilisation des composants maintenus de Next.js depuis un Server Component.

Préserver :

- les règles AST existantes ;
- les racines indépendantes T2 et S2 ;
- les protections contre les imports privés ;
- les contrôles de variables sensibles ;
- les six alias Turbopack existants ;
- la politique de refus par défaut applicable au renderer S2.

Tout nouvel alias doit être exact, justifié et couvert par les tests.

Aucun alias générique ni assouplissement de la garde n'est autorisé.

## 5. Intégration de T2

Les deux routes consomment les points d'entrée publics existants du service T2 :

```ts
listPublications(...)
getPublicationBySlug(...)
```

Respecter leurs signatures et leur comportement effectifs.

La Galerie conserve la limite et l'ordre déterministe de T2.

La page de détail convertit une absence en mécanisme Next.js `notFound()`.

Ne pas distinguer publiquement les Publications inconnues, non publiées, retirées ou appartenant à une locale non servie.

Ne pas intercepter une erreur de lecture pour la convertir en absence.

Ne pas ouvrir de connexion supplémentaire vers PostgreSQL depuis la présentation.

Ne pas modifier les vues, le repository, les règles de visibilité ou la politique de privilèges.

Le build doit rester réalisable sans connexion PostgreSQL.

## 6. Intégration du renderer S2

Utiliser exclusivement la façade :

```ts
renderMarkdownSection(markdown: string | null): RenderedSection
```

Effectuer les quatre rendus séparément.

Centraliser leur composition en un point d'intégration identifiable afin de faciliter H01.

La page ou le composant éditorial produit les titres H2.

Le renderer produit les constructions internes autorisées.

Ne pas :

- concaténer les quatre sections avant parsing ;
- appeler la conversion React privée ;
- interpréter les métadonnées comme Markdown ;
- introduire un deuxième parseur ;
- utiliser `dangerouslySetInnerHTML` ;
- modifier la politique des liens Markdown ;
- modifier la politique D03.

Une erreur interne de transformation n'est pas une neutralisation normale.

Ne pas masquer une RangeError ou modifier S2 dans le cadre de S3.

## 7. Politique média : obligations de sécurité

La garde applicative et la configuration Next.js constituent deux protections distinctes et complémentaires.

La garde doit être appliquée à tous les chemins de rendu des médias, en Galerie comme en détail.

Le préfixe `/media/` doit être contrôlé selon une grammaire positive de chemin local.

Le lot C2 doit documenter précisément :

- les extensions retenues ;
- les caractères autorisés ;
- les règles relatives aux segments ;
- les conditions de refus ;
- le traitement des dimensions ;
- la configuration `localPatterns` ;
- l'absence de destinations distantes autorisées.

La politique des liens Markdown ne doit pas être réutilisée comme politique média.

Ne pas activer les options autorisant SVG ou accès à des destinations réseau locales arbitraires.

Ne pas introduire de loader personnalisé ou d'option `unoptimized` pour contourner les restrictions.

Examiner séparément l'accès direct à l'optimiseur `/_next/image` : une garde présente dans les composants ne protège pas nécessairement les requêtes directement adressées à cet endpoint.

Ne pas prétendre que le contrôle d'extension démontre la validité du format des octets servis.

Les preuves doivent distinguer :

1. Refus de la destination avant rendu.
2. HTML réellement produit.
3. Restrictions de l'optimiseur.
4. Chargement effectif d'un fichier local contrôlé.
5. Échec de chargement d'un fichier inexistant.
6. Comportement du navigateur.

Les preuves HTTP nécessitant un serveur local sont réservées à une intervention explicitement autorisée.

La sécurité de la distribution des médias, leur provenance et leur révocation définitive ne sont pas déduites de leur seule compatibilité avec `next/image`.

## 8. Composition et accessibilité

Les cartes préservent l'ordre DOM et l'ordre fourni par T2.

Les liens sont compréhensibles et utilisables au clavier.

Les titres et accroches restent lisibles avec des contenus longs.

Chaque page possède un titre principal pertinent.

Les quatre sections de détail respectent la hiérarchie éditoriale.

Toute image effectivement rendue possède un attribut alt non blanc.

Les crédits et légendes restent lisibles.

Préserver :

- le focus visible ;
- le lien d'évitement ;
- la navigation au clavier ;
- la préférence de réduction des animations ;
- les niveaux de contraste exigés ;
- la cohérence des états d'erreur.

Les vérifications responsive couvrent :

- 320 px ;
- 390 px ;
- 768 px ;
- 1024 px ;
- 1440 px.

Tester également le zoom et le reflow.

Un bloc de code peut disposer de son propre défilement horizontal lorsqu'il est nécessaire.

La page elle-même ne doit pas subir de débordement horizontal non maîtrisé.

Une grille visuellement fonctionnelle ne constitue pas à elle seule une qualification d'accessibilité.

## 9. Visibilité et cache

Distinguer explicitement :

- lecture publique T2 ;
- cache de données ;
- cache de route ;
- mémoïsation par requête ;
- cache de navigation ;
- historique du navigateur ;
- cache des images optimisées.

Le retrait éditorial doit empêcher l'accès à une ancienne représentation publique persistante lors d'une nouvelle requête serveur, conformément à T4.

La preuve de cette garantie appartient à S4.

Le retrait éditorial ne constitue pas une garantie d'effacement des contenus déjà reçus par un lecteur ou un tiers.

Le retrait d'une Publication ne garantit pas la révocation immédiate de son média.

Les limites liées au stockage et au cache des images doivent rester documentées.

## 10. Stratégie de qualification

### 10.1. Tests de présentation

Tester le HTML réellement produit par les composants.

Les assertions doivent être indépendantes des fonctions qu'elles contrôlent.

Les DTO synthétiques doivent notamment couvrir :

- données nominales ;
- plusieurs Publications ;
- 24 Publications ;
- liste vide ;
- titres et accroches longs ;
- titre nul ou blanc ;
- métadonnées contenant des caractères HTML ;
- média absent ;
- média refusé ;
- dimensions absentes ;
- texte alternatif absent ;
- légende et licence longues ;
- quatre sections complètes ;
- section absente ;
- contenu Markdown neutralisé.

Vérifier l'ordre des éléments reçus.

Une série synthétique ordonnée ne constitue pas une preuve de l'ordre SQL.

### 10.2. Tests de politique média

Utiliser un corpus indépendant de destinations autorisées et refusées.

Tester notamment les chemins :

- hors préfixe ;
- ambigus ;
- encodés ;
- distants ;
- comportant des caractères de contrôle ;
- comportant des segments de traversée ;
- associés à des formats non autorisés.

Vérifier que les destinations refusées n'apparaissent pas dans les attributs ou URL de chargement du HTML produit.

Vérifier séparément la cohérence de la configuration de l'optimiseur.

### 10.3. Tests des frontières

Renouveler les contrôles S1/S2.

Ajouter des tests positifs et négatifs concernant `src/components/`.

Inclure notamment :

- composant serveur conforme ;
- composant client interdit ;
- composant client interdit non importé ;
- directive client dans ses variantes déjà couvertes par l'analyseur ;
- import privé interdit ;
- accès sensible interdit ;
- graphe valide consommant la façade S2.

Les tests doivent démontrer la détection réelle des violations, et non uniquement l'existence de nouvelles règles.

Préserver la couverture des points d'entrée indépendants T2 et S2.

### 10.4. Build et bundle

Exécuter, lors de la qualification S3-C autorisée :

- tests éditoriaux ;
- tests Markdown ;
- tests Web et alias ;
- tests de présentation ;
- sélection pertinente hors PostgreSQL ;
- typecheck:all ;
- format:check ;
- build:web ;
- check:client-bundle.

Documenter la composition exacte de la sélection hors PostgreSQL.

Ne pas omettre les nouveaux tests de présentation du protocole global de qualification.

Ne pas déclarer la suite générale entièrement qualifiée si les tests nécessitant PostgreSQL n'ont pas été exécutés.

La dépendance réseau préexistante liée aux polices Next.js doit être distinguée d'une dépendance à PostgreSQL.

Ne pas introduire de changement de politique des polices sans arbitrage.

## 11. Sonde temporaire et qualification navigateur

Sous réserve d'autorisation explicite dans le mandat S3-C, une sonde temporaire peut servir à la qualification visuelle.

Elle doit :

- utiliser uniquement des DTO synthétiques ;
- réutiliser les véritables composants S3 ;
- rester accessible localement uniquement ;
- ne lire aucune donnée PostgreSQL ;
- ne contenir aucun contenu éditorial privé ;
- ne constituer aucun chemin alternatif de production ;
- être supprimée avant le build final.

Les médias de test doivent être locaux, contrôlés et temporaires.

Ne pas intégrer de fichier synthétique permanent dans `public/`.

Les fichiers temporaires éventuellement servis depuis `public/` pendant l'expérience doivent être explicitement autorisés, inventoriés puis supprimés.

Ne pas supprimer de fichier préexistant pour préparer ou nettoyer la sonde.

Prévoir des essais sur les cinq dimensions contractuelles, ainsi que :

- navigation clavier ;
- focus ;
- lien d'évitement ;
- comportement des images absentes ou cassées ;
- lisibilité ;
- états d'anomalie ;
- comportement de retry de l'Error Boundary.

La véritable Error Boundary peut également être examinée dans un lancement local sans variable de connexion, sans établir de connexion PostgreSQL.

Le comportement du service dans cette situation doit être vérifié avant l'essai.

Cette expérience ne démontre pas à elle seule le comportement face à une base réellement indisponible.

Après la sonde :

- arrêter les processus lancés pour l'expérience ;
- vérifier la suppression des fichiers temporaires autorisés ;
- renouveler le build final ;
- renouveler le contrôle du bundle ;
- vérifier l'inventaire du candidat.

Les artefacts et journaux doivent être distingués des fichiers versionnables.

## 12. Invariants opérationnels S3

| ID | Garantie | Rattachement |
|---|---|---|
| S3-INV-01 | Lecture publique exclusivement via T2 | AC01, AC04, AC06 |
| S3-INV-02 | Ordre et limite T2 préservés | AC01 |
| S3-INV-03 | Navigation cohérente entre Galerie et détail | AC02 |
| S3-INV-04 | Structure des quatre sections et métadonnées conformes | AC03 |
| S3-INV-05 | Markdown et métadonnées rendus de manière inerte | AC05 |
| S3-INV-06 | Destinations média contrôlées avant rendu | AC03, AC06 |
| S3-INV-07 | États et anomalies correctement distingués | AC07 |
| S3-INV-08 | Stratégie dynamique compatible avec le retrait | AC04, AC09 |
| S3-INV-09 | Accessibilité et responsive | AC07, AC08 |
| S3-INV-10 | Frontières S1/S2 préservées et étendues | AC06 |
| S3-INV-11 | Chaîne Web et build qualifiés | AC10 |
| S3-INV-12 | Réserves et niveaux de preuve correctement documentés | AC10 |

Ces invariants opérationnels ne remplacent pas les critères AC du contrat T4.

Ils facilitent la qualification de S3.

Leur validation reste limitée aux preuves effectivement disponibles.

## 13. Répartition des preuves S3/S4

| AC | Preuve S3 | Preuve complémentaire S4 |
|---|---|---|
| AC01 | Ordre reçu préservé, structure de liste, limite | Ordre réel, visibilité et limite PostgreSQL |
| AC02 | Liens de détail correctement générés | Navigation et HTTP réel |
| AC03 | HTML de détail, sections, médias et crédits | Détail alimenté par T2 réel |
| AC04 | Intégration correcte de T2 et gestion de null | Non-exposition vérifiée par PostgreSQL et HTTP |
| AC05 | Rendu final inerte des métadonnées et sections | Confirmation sur les vraies routes |
| AC06 | Frontières, tests de garde et bundle | Privilèges et contrôles finaux |
| AC07 | États de présentation et essais interactifs possibles | Statuts et erreurs réels |
| AC08 | Qualification responsive sur composants et sonde | Confirmation des véritables pages |
| AC09 | Conception dynamique, absence de cache ajouté | Retrait éditorial démontré par HTTP |
| AC10 | Qualification Web documentée | Qualification complète T4 |

Ne pas clôturer un AC nécessitant une preuve S4 sur la seule base de tests synthétiques S3.

Ne pas modifier les exigences exactes du contrat T4.

## 14. Découpage d'implémentation

L'ordre retenu privilégie les risques d'intégration et de sécurité.

### C1 — Outillage et frontières

- Vérifier les points ciblés des contrats D03 et éditorial.
- Qualifier une chaîne de test `.tsx` minimale.
- Adapter la configuration Web autorisée.
- Étendre la garde S1.
- Démontrer les non-régressions.
- Préserver le programme NodeNext.

Point de contrôle obligatoire avant C2.

### C2 — Médias

- Formaliser la politique positive.
- Implémenter la garde pure.
- Adapter la configuration Next.js.
- Construire le composant média.
- Vérifier le HTML nominal et adverse.
- Documenter les limites de l'optimiseur.

Point de contrôle de sécurité obligatoire avant consommation des médias par C3 et C4.

### C3 — Galerie

- Construire la route publique.
- Intégrer le service T2.
- Réaliser les cartes et la grille.
- Appliquer l'introduction approuvée.
- Préserver l'ordre, la limite et les anomalies.

### C4 — Publication

- Construire la route de détail.
- Intégrer les paramètres et l'absence.
- Composer les quatre sections.
- Intégrer le renderer S2.
- Traiter les métadonnées et diagnostics.
- Préserver les règles de visibilité.

### C5 — Navigation et états

- Ajouter la navigation minimale.
- Préserver les pages existantes.
- Intégrer les états nécessaires.
- Appliquer les tokens visuels approuvés.

### C6 — Qualification technique et visuelle

- Exécuter les suites pertinentes.
- Effectuer les expériences locales autorisées.
- Qualifier le responsive et l'accessibilité.
- Supprimer les sondes temporaires.
- Renouveler build et contrôle du bundle final.

### C7 — Documentation

- Produire les notes S3.
- Mettre à jour README dans le périmètre autorisé.
- Documenter les preuves.
- Documenter les limites.
- Préparer la revue indépendante.

Les points de contrôle C1 et C2 constituent des conditions de poursuite internes à l'implémentation.

Ils ne nécessitent pas automatiquement une revue indépendante supplémentaire si les résultats sont conformes.

## 15. Périmètre prévisionnel des modifications

Créations envisagées :

- routes sous `src/app/galerie/` ;
- composants sous `src/components/gallery/` ;
- composants sous `src/components/editorial/` ;
- composants et politique média sous `src/components/media/` ;
- CSS Modules associés ;
- tests sous `tests/web/` ;
- support de test CSS si nécessaire ;
- notes S3.

Modifications ciblées envisagées :

- `src/app/layout.tsx` ;
- styles associés au layout ;
- `src/styles/tokens.css` ;
- `next.config.ts` ;
- `tsconfig.web.json` ;
- `package.json`, uniquement pour l'outillage approuvé ;
- `tests/web-boundaries.test.ts` ;
- `tests/web-resolve-aliases.test.ts` ;
- README.md.

L'inventaire définitif sera fixé par le mandat S3-C et les besoins réels.

Ne pas créer de fichier simplement parce qu'il figure dans un inventaire prévisionnel.

Toute extension matérielle doit être justifiée et, si nécessaire, autorisée.

Le rapport local S3-A reste hors candidat.

## 16. Éléments à préserver

Sauf nouvel arbitrage explicite, ne pas modifier :

- service T2 ;
- repositories ;
- schéma de données ;
- migrations ;
- vues SQL ;
- politiques de privilèges ;
- renderer S2 ;
- validation URL D03 ;
- analyseur AST S1 ;
- `tsconfig.json` racine ;
- dépendances ;
- lockfile ;
- `sources/` ;
- fixtures T3 existantes ;
- contrats S1/S2 approuvés.

L'adaptation des tests de garde ne constitue pas une autorisation de réécrire l'analyseur AST.

La modification des scripts de test dans package.json ne constitue pas une autorisation d'installer des dépendances.

## 17. Conditions d'arrêt

Arrêter le lot concerné et solliciter un arbitrage si :

- la baseline ne correspond pas ;
- un conflit contractuel matériel est identifié ;
- la chaîne `.tsx` ne peut fonctionner sans modification non autorisée du programme NodeNext ;
- une nouvelle dépendance devient nécessaire ;
- la politique média ne peut être rendue suffisamment restrictive ;
- une destination distante doit être autorisée ;
- `next/image` ne satisfait pas les exigences ;
- un nouveau Client Component applicatif devient nécessaire ;
- T2, D03, S2 ou le modèle de données doivent être modifiés ;
- la garde doit être assouplie ;
- le build exige une connexion PostgreSQL ;
- une preuve de sécurité révèle un comportement non maîtrisé ;
- une modification hors périmètre devient indispensable ;
- une réserve est présentée comme résolue sans preuve suffisante.

Ne pas modifier les exigences ou les tests pour masquer un résultat non conforme.

## 18. Réserves héritées

### S1-R01 — Qualification PostgreSQL

**Statut : OPEN.**

Qualification du cluster dédié obligatoire avant S4.

Aucune intervention PostgreSQL pendant S3.

Les tests PostgreSQL et preuves HTTP de bout en bout restent à réaliser.

### S1-R02 — Accessibilité interactive

**Statut : OPEN.**

Qualifier autant que possible en S3 :

- focus ;
- navigation clavier ;
- lien d'évitement ;
- comportement de retry ;
- utilisabilité des états d'erreur.

Documenter les preuves exécutées et les compléments nécessaires en S4.

### S1-R03 — Limites de l'analyse statique

**Statut : ACCEPTED LIMITATION.**

Renouveler les contrôles du graphe Web et du bundle des véritables pages.

Ne pas présenter ces contrôles comme une preuve exhaustive de sécurité des dépendances, de l'environnement ou des réponses serveur.

### S2-R01 — Robustesse Markdown

**Classification : IMPORTANT.**

**Statut : OPEN FOR REMEDIATION.**

Le défaut de robustesse face aux imbrications extrêmes reste non résolu.

T4-S2-H01 doit être réalisé et accepté avant S4 et toute diffusion publique.

L'orientation approuvée demeure l'étude prioritaire des parcours itératifs.

Ne pas commencer H01 dans S3.

Ne pas considérer un Error Boundary comme une résolution du défaut.

## 19. Revue indépendante CRITICAL

Après l'implémentation et la qualification locale de S3, solliciter une revue indépendante consolidée.

La revue doit examiner notamment :

- conformité aux douze décisions S3-B ;
- respect des invariants ;
- intégration T2 et S2 ;
- sécurité des médias ;
- politique des destinations ;
- couverture des frontières ;
- intégration réelle Next.js ;
- gestion des anomalies ;
- métadonnées et échappement ;
- stratégie de cache ;
- résultats de qualification ;
- preuves visuelles et d'accessibilité ;
- préservation des réserves.

La revue doit distinguer :

- preuves vérifiées indépendamment ;
- preuves rapportées ;
- preuves corroborées ;
- conclusions déduites ;
- garanties différées à S4.

La revue ne doit pas transformer une absence de preuve en garantie acquise.

## 20. Gouvernance documentaire et clôture

Le rapport S3-A reste conservé localement sous :

`docs/audits/T4-P3-S3-A-FEASIBILITY-60af9d3.md`

Il ne fait pas partie du futur commit S3.

Ne pas modifier `.gitignore` uniquement pour ce rapport.

Ne pas supprimer le rapport sans décision distincte du propriétaire.

Le contrat opérationnel, une fois approuvé et enregistré, doit être identifié par :

- son chemin ;
- sa version ;
- son statut ;
- son empreinte SHA-256.

L'empreinte doit être calculée sur le fichier réellement enregistré après approbation.

Elle servira de référence d'intégrité pour les interventions ultérieures.

Ne pas présenter une empreinte stable comme une preuve de correspondance avec un texte historique non comparé.

La clôture S3 nécessitera :

1. Qualification locale documentée.
2. Revue indépendante CRITICAL.
3. Arbitrage des éventuels constats.
4. Acceptation explicite du propriétaire.
5. Document de clôture.
6. Pré-intégration Git.
7. Autorisation distincte du commit.
8. Autorisation distincte du push.
9. Confirmation de la nouvelle baseline.

L'autorisation d'intégration du code source ne constitue pas une autorisation de déploiement.

## 21. Autorisations

Le présent contrat définit un périmètre opérationnel proposé à approbation.

À ce stade :

- aucune implémentation n'est autorisée ;
- aucune modification technique n'est autorisée ;
- aucune création de sonde n'est autorisée ;
- aucune mutation Git n'est autorisée ;
- aucune installation de dépendance n'est autorisée ;
- aucune intervention PostgreSQL n'est autorisée ;
- aucun déploiement n'est autorisé.

Le démarrage de S3-C nécessite un mandat distinct et une autorisation explicite du propriétaire.

S3 doit préserver les garanties de T2, S1 et S2.

H01 et S4 demeurent hors périmètre.

**Fin du contrat opérationnel T4-S3-IMPLEMENTATION-CONTRACT v1.0.**
