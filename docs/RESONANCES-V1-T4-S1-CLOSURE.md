# Résonances V1 — T4-P3/S1 : Bilan de clôture

**Identifiant :** T4-S1-CLOSURE-01  
**Version :** 1.0  
**Statut :** ACCEPTED WITH RESERVATIONS  
**Tranche :** T4-P3/S1 — Intégration Next.js et frontières serveur  
**Baseline Git :** `301a640749c2e9ccac55f1694661476a5e99bfe6`  
**Niveau de revue :** CRITICAL  
**Implémenteurs :** Claude Code — Sonnet 5.5 et Opus 5.5  
**Reviewer indépendant :** Codex

## 1. Objet

Le présent document formalise le bilan technique, les résultats de qualification et les réserves de clôture de T4-P3/S1.

Il complète :

- `docs/RESONANCES-V1-T4-DESIGN-CONTRACT.md`
- `docs/RESONANCES-V1-T4-P2-ARCHITECTURE-ADDENDUM.md`
- `docs/RESONANCES-V1-T4-S1-NOTES.md`

Il ne modifie aucune décision L0 et ne constitue pas une clôture de T4 dans son ensemble.

## 2. Verdict indépendant

La dernière contre-revue CRITICAL de Codex conclut :

**APPROVED WITH RESERVATIONS.**

Le constat S1-AST-04 est résolu.

Aucun nouveau constat BLOCKING ou IMPORTANT n'a été identifié.

S1 est jugé suffisamment conforme pour être intégré, sous réserve du suivi explicite des vérifications reportées.

L'acceptation du reviewer ne constitue pas à elle seule une autorisation de mutation Git.

## 3. Architecture réalisée

S1 prépare l'intégration du service public T2 avec Next.js, sans modification du circuit métier de lecture publique.

Les éléments réalisés comprennent :

- Une garde Web distinguant les zones `app`, `t2` et `client`.
- Une liste blanche explicite des quatre modules internes autorisés dans la fermeture T2.
- Une liste blanche des paquets externes autorisés en T2.
- La vérification de la fermeture réelle T2 comme racine indépendante.
- L'interdiction de l'accès au service T2 depuis un Client Component.
- Une analyse syntaxique fondée sur `@babel/parser` 8.1.0, ajouté comme dépendance directe de développement.
- Une extraction AST commune des imports, références à l'environnement et directives de module.
- Une politique restrictive applicable aux constructions sensibles.
- Quatre alias exacts Turbopack pour la résolution des imports `.js` de T2.
- Une suite de tests de couverture, correspondance et collision des alias.
- Un Error Boundary client minimal.
- Un contrat Node.js harmonisé à `>=24.11.0`.

La stratégie de rendu dynamique a été caractérisée par une sonde temporaire. Son application aux routes éditoriales interviendra en S3, avec qualification HTTP en S4.

## 4. Registre des constats de revue

| Référence | Sujet | Statut |
|---|---|---|
| F01 | Fermeture réelle T2 et autorisation des modules | RESOLVED |
| F02 | Analyse des accès à l'environnement | RESOLVED dans le périmètre statique convenu |
| F03 | Imports `.js` orphelins | RESOLVED |
| F04 | Parcours de vérification npm | RESOLVED |
| F05 | Indicateur de focus | RESOLVED dans le code |
| S1-AST-01 | Références exécutables JSX | RESOLVED |
| S1-AST-02 | Extraction commune des imports | RESOLVED |
| S1-AST-03 | Compatibilité Node.js | RESOLVED |
| S1-AST-04 | Détection du prologue de directives client | RESOLVED |

Aucun constat BLOCKING ou IMPORTANT ne demeure ouvert à l'issue de la dernière revue indépendante.

## 5. Résultats de qualification

### Dernière qualification Web

| Contrôle | Résultat |
|---|---|
| `npm run test:web-boundaries` | 65 réussites, 0 échec |
| Sélection explicite hors PostgreSQL | 272 réussites, 0 échec, 1 ignoré |
| Typage Node et Web | Réussi |
| Formatage | Réussi |
| Build Web | Réussi |
| Contrôle du bundle client | 16 fichiers analysés, aucun marqueur interdit |

Les résultats des tests Web, de la sélection hors PostgreSQL et du build ont été consultés dans les journaux par Codex.

Le typage et le contrôle Prettier ciblé ont été réexécutés indépendamment.

La reproduction du dernier contre-exemple, le parcours transitif et la comparaison avec Next.js/SWC ont également été réalisés indépendamment en mémoire.

Les expériences de mutation et le contrôle du bundle sont des preuves rapportées par l'implémenteur, non réexécutées pendant la dernière revue READ-ONLY.

### Suite générale

La dernière exécution complète de `npm test` reste :

- 266 réussites ;
- 9 échecs attribués à l'absence de l'environnement PostgreSQL de test ;
- 1 test ignoré.

Une exécution complète antérieure avait produit 478 réussites, 0 échec et 1 test ignoré.

Cette exécution antérieure ne qualifie pas à elle seule l'état final de S1.

La sélection hors PostgreSQL ne doit pas être présentée comme un succès de la suite générale complète.

## 6. Réserves de clôture

### S1-R01 — Qualification PostgreSQL

**Statut :** OPEN — report acceptable pour S1.

Le cluster PostgreSQL de test dédié au port 55439 doit faire l'objet d'une qualification opérationnelle avant son prochain usage pour S4.

Le rejeu PostgreSQL complet n'a pas été exigé pour la clôture S1, compte tenu de l'absence de modification métier T2/D03, de migration ou de privilège.

La précédente difficulté opérationnelle du cluster doit rester traçable.

Aucune intervention sur le service PostgreSQL principal du port 5432 n'est autorisée par ce document.

**Échéance :** qualification opérationnelle avant S4 ; tests PostgreSQL et preuves HTTP obligatoires avant clôture T4.

### S1-R02 — Accessibilité interactive

**Statut :** OPEN — vérification différée.

L'indicateur de focus de l'Error Boundary est présent dans le code.

Les comportements suivants doivent encore être vérifiés dans un navigateur :

- focus programmatique et visibilité du focus ;
- navigation clavier ;
- action de reprise ;
- comportement lors d'une erreur réelle.

**Échéance :** S3/S4, avant clôture T4.

### S1-R03 — Limites de l'analyse statique

**Statut :** ACCEPTED LIMITATION — contrôles complémentaires requis.

La garde AST ne constitue pas une preuve universelle d'absence de divulgation.

Les limites concernent notamment :

- les flux indirects non analysés ;
- les dépendances externes ;
- les variables PostgreSQL consultées par le pilote `pg` ;
- la configuration réelle de l'environnement ;
- les mécanismes d'injection de valeurs Next.js ;
- la portée du contrôle par marqueurs dans le bundle client.

Le contrôle du bundle doit être renouvelé après intégration des pages éditoriales.

Les divergences documentées concernant certaines chaînes `"use client"` mal placées sont acceptées dans le périmètre actuel : Next.js/SWC refuse la compilation des formes examinées.

**Échéance :** contrôles complémentaires en S3/S4 et garanties de configuration au déploiement.

## 7. Préservation des acquis

La revue indépendante confirme l'absence de modification :

- des contrats métier T2 ;
- du circuit privé D03 ;
- des migrations PostgreSQL ;
- des rôles et privilèges ;
- des décisions L0.

La lecture publique des Reflections reste hors périmètre.

Le renderer Markdown, les pages de Galerie et les tests HTTP de visibilité et de retrait ne sont pas encore réalisés.

## 8. Retour d'expérience

Les cycles successifs de revue ont montré les limites d'une analyse de sécurité fondée uniquement sur des expressions régulières et un lexer maison.

La migration vers un AST maintenu et une politique restrictive a permis de traiter les causes structurelles des contournements identifiés.

Pour les prochaines sous-tranches :

- définir les invariants de sécurité avant l'implémentation ;
- préférer les mécanismes éprouvés aux analyseurs syntaxiques maison ;
- distinguer les preuves exécutées des garanties déduites ;
- utiliser des tests adverses dès la conception ;
- préserver la séparation entre implémentation et revue indépendante ;
- éviter les extensions de périmètre sans risque matériel démontré.

## 9. Décision d'intégration

**Décision du propriétaire : ACCEPTED WITH RESERVATIONS.**

Le propriétaire du projet a explicitement approuvé :

- la clôture technique de T4-P3/S1 ;
- le verdict indépendant APPROVED WITH RESERVATIONS ;
- les réserves S1-R01 à S1-R03 ;
- le présent document de clôture.

Les réserves doivent être reprises dans le suivi de T4 et traitées aux échéances définies dans la section 6.

L'acceptation technique ne constitue pas une autorisation automatique de mutation Git.

Le commit et le push nécessitent des autorisations distinctes du propriétaire.

La prochaine sous-tranche est T4-P3/S2 — Renderer CommonMark sécurisé. Elle fera l'objet d'un mandat séparé après intégration de S1 et établissement de la nouvelle baseline Git.

**S1 est techniquement accepté avec réserves. Son intégration Git reste à finaliser. T4 demeure en cours.**
