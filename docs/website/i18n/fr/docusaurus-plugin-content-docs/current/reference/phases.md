---
title: "Phases"
description: "Chaque phase de DISCOVER à PUBLISH : qui la conduit, entrées, sorties et chemins, agents, lentilles et gates, arêtes de retour et décisions humaines."
persona: software-engineer
---

# Phases

Pour chaque phase : ce qui entre, ce qui sort et où, qui produit, qui vérifie, et ce qu'un humain décide.

Le rôle de chaque phase dans le parcours et le choix entre les parcours :
[Le pipeline SKRAFT](../explanation/pipeline/index.mdx). La syntaxe du workflow
qui les enchaîne : [Le workflow DOT](./workflow-dot.mdx). Le
détail de chaque gate citée : [Gates](./gates.md).

## Vue d'ensemble <!-- #overview -->

| Phase | Plugin | Conduite par | Agent producteur | Vérification | Décision humaine |
| --- | --- | --- | --- | --- | --- |
| DISCOVER | `skraft-backlog` | l'agent, lancé par le développeur | `backlog-discoverer` | 3 lentilles, verdict de `review-verdict.mjs` | dépôt cible, capacité |
| DISCUSS | `skraft-backlog` | l'agent, lancé par le développeur | `backlog-planner` | 4 lentilles, verdict de `review-verdict.mjs` | — |
| RESEARCH | `skraft` | le moteur | `solution-researcher` | sortie remplie, traces RESEARCH | — |
| DESIGN | `skraft` | le moteur | `solution-architect` | traces DESIGN, scan structurel, revue à 3 lentilles | `adr-ratification` |
| DISTILL | `skraft` | le moteur | `acceptance-designer` | tableau `## Scenarios`, groupes de livraison, un commit rouge, revue à 4 lentilles | `scenario-review` |
| DELIVER | `skraft` | le moteur | `software-engineer` | un seul commit vert pour l'histoire, les groupes travaillés dans l'ordre du plan, en un passage, ses gates lancées et tracées ; revue `review` | — |
| PUBLISH | `skraft` | le moteur | `pr-writer` | prose de la pull request | — |

DISCOVER et DISCUSS ne passent pas par le moteur : aucun journal, aucune exécution de gate.
Les phases RESEARCH à PUBLISH sont celles de `workflows/pipeline.skraft.dot` ; un workflow
éjecté peut en ajouter. Un run de design suit `workflows/design.skraft.dot` à la place
([Le run de design](#design-run)). À toute phase du moteur, un humain peut recevoir les questions
`environment` et `blocked` ([ci-dessous](#human-questions)).

Tous les chemins relatifs sont sous le dossier de suivi
`.copilot-tracking/skraft-plans/<slug>/` ; `{date}` est un dossier `AAAA-MM-JJ`. Un chemin qui
commence par `docs/` est dans le dépôt, hors du dossier de suivi : c'est la documentation durable
du dépôt ([Documentation durable](./run-journal.md#durable-docs)).

Le brief de chaque agent lui dit d'envoyer ce qu'affichent les commandes qu'il lance dans des
fichiers sous `logs/` et de garder ses fichiers temporaires sous `.tmp/`, sans rien écrire sous
`/tmp` ni hors de la copie de travail. Aucun de ces dossiers n'est un document d'une phase : ni
lentille ni revue ne les reçoit ([Logs](./run-journal.md#logs)).

## DISCOVER <!-- #discover -->

| | |
| --- | --- |
| Agent | `backlog-discoverer` (`user-invocable`, hors du pipeline d'ingénierie) |
| Modes | `user-assigned` (défaut, `assignee:@me is:open is:issue`), `artifact-driven` (termes tirés de `git log` des 7 derniers jours), `search-based` (labels, milestone, mots-clés) |
| Entrées | issues GitHub (outils MCP GitHub) ; contexte : milestones, `git log` |
| Sorties | `research/{date}/triage-{date}.md`, `research/{date}/sprint-proposal.md` |
| Revue | `reviews/{date}/discover-lens-<lentille>-<N>.yaml` (une réponse par lentille), `reviews/{date}/discover-review-<N>.md` |
| Effets GitHub | labels de type, priorité et effort ; `status/ready` ; jamais d'issue créée ni de corps modifié |
| Plafond | 20 issues par run |

| Lentille | Gates |
| --- | --- |
| `discovery-completeness-lens` | G1, G2 |
| `discovery-prioritization-lens` | G3, G4 |
| `discovery-duplicate-lens` | G5, G6 |

Verdict : `node <skill backlog-review-lenses>/scripts/review-verdict.mjs --phase discover …`.
`APPROVED` termine ; `NEEDS_REWORK` ou `REJECTED` relance le triage, 3 tentatives au plus,
puis les findings non résolus sont rapportés au développeur.

## DISCUSS <!-- #discuss -->

| | |
| --- | --- |
| Agent | `backlog-planner` (`user-invocable`, hors du pipeline d'ingénierie) |
| Entrées requises | `research/{date}/triage-{date}.md`, issues portant les labels de triage |
| Contexte | `research/{date}/sprint-proposal.md`, `research/{date}/triage-ingest-{date}.md` (DISCOVER sauté par un transfert amont) |
| Sorties | `plans/{date}/stories-{milestone}.md`, `plans/{date}/ac-draft-{story}.md` |
| Revue | `reviews/{date}/discuss-lens-<lentille>-<N>.yaml`, `reviews/{date}/discuss-review-<N>.md` |
| Effets GitHub | label `status/ready` (DoR passée) ou `status/needs-refinement` |
| Arrêt | entrée requise absente : blocage `missing_artefact` |

| Lentille | Gates |
| --- | --- |
| `planning-invest-lens` | G1, G2 |
| `planning-ac-quality-lens` | G3, G4 |
| `planning-coherence-lens` | G5, G6 |
| `planning-dor-lens` | G7, G8 |

Verdict : `review-verdict.mjs --phase discuss`, mêmes règles et même budget que DISCOVER.

`skraft init <slug> --from-artifacts` démarre un run du moteur en DESIGN depuis
`plans/{date}/stories-{milestone}.md` ([CLI](./cli.md)).

## RESEARCH <!-- #research -->

| Nœud | Type | Rôle |
| --- | --- | --- |
| `research` | agent `solution-researcher` | le document de recherche |

| | |
| --- | --- |
| Entrées | la story (`plans/{date}/issue-<numéro>.md` quand le run a démarré avec `--issue`) ; la documentation durable sous `docs/`, lue d'abord |
| Sortie | `research/{date}/{slug}-research.md`, pré-créé depuis `research.template.md` |
| Écriture permise | le dossier de suivi seulement |
| `docs/` couvre déjà la story | le document de recherche le dit et cite les fichiers de `docs/` avec `#file:` ; le moteur lit ces citations, donc un fichier qu'elles nomment doit exister |
| Contrôle | sortie remplie : non vide, différente du gabarit, sans `{{…}}`. Traces RESEARCH après chaque tentative : le document cite un fichier de la copie de travail sous la forme `#file:<chemin depuis la racine du dépôt>[:début[-fin]]` (une source externe par son URL). Chaque citation `#file:` — barres obliques ou inverses, un chemin nommé une seule fois quel que soit le nombre de citations — nomme un fichier lisible de la copie de travail (un chemin absolu, un chemin à segment `..` ou situé dans `.copilot-tracking/` n’est jamais lu et échoue de la même façon), et ses lignes `début` et `fin` tiennent dans la longueur de ce fichier. Un chemin écrit depuis la racine d'un composant (`#file:src/…` pour le composant `web`) échoue avec son chemin depuis la racine du dépôt (`#file:web/src/…`), chaque composant du dépôt qui le contient nommé. Un texte sans `#file:` n'est pas une citation et n'est jamais contrôlé. Les titres requis du gabarit sont présents ; les URL des sources externes utilisent HTTP(S), avec un hôte à point ou `localhost` ; exactement une approche est recommandée et au moins une est rejetée ; chaque nom de Existing tests et du Handoff apparaît dans son fichier cité (`research-records`) |
| Tentatives | 3 (défaut de `max_attempts`), moins quand deux tentatives de suite sont refusées de la même façon ; ensuite la question `blocked` sur `research` : une consigne relance le chercheur sur un nouveau passage, `STOP` termine le run avec `missing-outputs`, ou `research-records` quand le document est là et que ses citations échouent encore |

## DESIGN <!-- #design -->

| Nœud | Type | Rôle |
| --- | --- | --- |
| `design` | agent `solution-architect` | modèle d'événements, conception stratégique et tactique, ADR, matrice de cohérence |
| `design_review` | revue | lentilles `consistency`, `architecture-compliance`, `fitness` |
| `adr` | question `adr-ratification` | ratification des ADR `Proposed` |

| | |
| --- | --- |
| Entrées | la documentation durable sous `docs/`, lue d'abord ; document de recherche ; `details/{date}/structural-scan.json`, écrit par le moteur avant chaque tentative ; story |
| Sortie déclarée | `details/{date}/consistency-matrix-{slug}.md` |
| Autres sorties | dans le dossier de suivi : `details/{date}/supersession-plan-{story}.md` (quand un ADR `Accepted` est remplacé) ; dans le dépôt : `docs/architecture/context-map.md`, `docs/architecture/contexts/{bounded-context}/tactical-design.md`, `docs/architecture/contexts/{bounded-context}/event-model/{slice}.md` (un document que le dépôt garde à un ancien chemin, `docs/architecture/{bounded-context}.md` ou `docs/domain/event-model/{bounded-context}.md`, y reste), `docs/adr/adr-{NNN}-{sujet}.md`, `docs/adr/decisions-index.md`, `docs/adr/supersessions.md` |
| Écriture permise | le dossier de suivi, `docs/adr/`, `docs/architecture/` et `docs/domain/event-model/` ; dans un [run de design](#design-run), aussi le dossier des contrats que le run a établi, quand il est dans la copie de travail |
| Commits | aucun par l'architecte, qui n'a pas de shell : une fois `design` réussi, le moteur commite ce qu'il a changé dans ses chemins permis en `docs(<story>): design <story>`, terminé par `Refs: #<issue>` quand la story en a une, et le journalise en `committed` sur le `step.recorded` de l'étape |
| Documentation existante | consigne à l'agent : un fichier de `docs/` est complété, pas réécrit. Quand `docs/` couvre déjà la story, la matrice de cohérence le dit et cite les fichiers de `docs/`, et la phase passe à la suite. Contrôle du moteur : la ligne `docs-relied-on:` de la matrice liste au moins un fichier de `docs/adr`, `docs/architecture`, `docs/domain/event-model` ou `docs/features`, ou un `.feature` là où son composant le garde, et chaque fichier listé existe dans la copie de travail |
| Contrôles du moteur | traces DESIGN après chaque tentative : matrice de cohérence `consistency-gate: PASS` (G10), aucun ADR nommé `*-rejected.md`, `*-accepted.md`, `*-deprecated.md` ou `*-superseded.md` (G14), chaque `**Supersedes:**` avec sa ligne de registre (G2, G12), la ligne `docs-relied-on:` de la matrice (fichiers des dossiers durables de `docs/`, et les `.feature` là où leur composant les garde, qui existent) ; une ligne d'index pour chaque ADR écrit (`design-records`) ; ADR brouillons : `Proposed`, aucune version, aucun fichier de code, identifiant de critère d'acceptation, ticket ni autre ADR cité (seulement l'ADR qu'il remplace, sur sa ligne `Supersedes:`/`Amends:`), un `decision` d'une phrase, aucun historique de brouillon ; ADR de la base : seules leurs lignes de statut changent, `Accepted` seulement vers `Superseded by ADR-NNN` ou `Deprecated`, jamais supprimés ; un statut du jeu fermé (`adr-lifecycle`) |
| Échec persistant | après la dernière tentative, ou deux tentatives de suite refusées de la même façon, la question `blocked` sur `design` ; `STOP` termine le run avec `missing-outputs` quand la matrice de cohérence manque, `design-records` sinon |

| Lentille | Gates |
| --- | --- |
| `consistency` | G1, G2, G10, G12, G14, C1 |
| `architecture-compliance` | G3, G4, G5, G6, G16 |
| `fitness` | G7, G8, G9, G11, G15, G17, G18, F1 |

| Arête | Étiquette | `max_visits` |
| --- | --- | --- |
| `design_review -> design` | `NEEDS_REWORK` | 2 |
| `design_review -> adr` | `APPROVED` | — |
| `adr -> distill` | `RATIFIED` | — |
| `adr -> design` | `REJECTED` (raison obligatoire, renvoyée à l'architecte) | 1 |

`RATIFIED` passe chaque ADR en `Accepted` (`status: Accepted`, `ratified_by: "human AAAA-MM-JJ"`,
ligne `**Status:**`, ligne de `docs/adr/decisions-index.md`) et les commite seuls en
`docs(adr): ratify ADR-001, ADR-002`. Sans ADR `Proposed`, la question est sautée.

## DISTILL <!-- #distill -->

| Nœud | Type | Rôle |
| --- | --- | --- |
| `distill` | agent `acceptance-designer` | un passage : chaque scénario de l'histoire, le plan de test et son tableau `## Scenarios`, le plan d'implémentation et son tableau `| Group | Scenarios |`, le [walking skeleton](../explanation/deep-dive/walking-skeleton.md) en échec, le test d'acceptation en échec de chaque scénario et le squelette qu'ils appellent |
| `distill_review` | revue | lentilles `coverage`, `business-alignment`, `testability`, `boundary-enforcement` ; elles jugent les critères, la forme du Gherkin, le tag walking skeleton et les groupes ; tourne une fois, après le passage |
| `scenario_review` | question `scenario-review` | un humain lit les scénarios, leurs groupes et le rouge de leurs tests (ou l'exemption) avant que DELIVER les construise |

| | |
| --- | --- |
| Entrées | stories, documents de DESIGN (dans le dossier de suivi et sous `docs/`) |
| Sortie déclarée | `details/{date}/test-plan-{slug}.md` |
| Autres sorties | `details/{date}/impl-plan-{story}.md`, son tableau `| Group | Scenarios | Rule | … |` (sans tableau : un scénario par groupe) ; le `.feature` à côté des tests d'acceptation, dans le dossier de la feature de l'emplacement des tests unitaires du composant, en `{feature}.feature` (scénarios Gherkin, mots-clés en anglais) ; dans les composants : le walking skeleton en échec (place des tests d'intégration, chemins `tests`), le test d'acceptation en échec de chaque scénario, son nom commençant par le numéro du scénario (place des tests unitaires, chemins `tests`), et le squelette qu'ils appellent (chemins `src`) |
| Brief | le `git commit` exact du rouge, l'instruction de lancer une fois les tests d'acceptation par `skraft_repl` avec l'étiquette `red`, une garde échouant dans son propre run étiqueté `guard`, et la [politique d'infrastructure](./skraft-config.md#infrastructure) effective de chaque composant |
| Écriture permise | le dossier de suivi, les chemins `src` et `tests` de chaque composant, et les fichiers à la racine de ces composants |
| Commits | mode `red`, un par passage : `test(<story>): acceptance tests S1–S<n>`, le walking skeleton, chaque test d'acceptation, le squelette qu'ils appellent et le `.feature` de leurs composants ensemble, dans les seuls composants que nomment les scénarios, aucun `feat`, `fix` ni `refactor` (une histoire exemptée de walking skeleton commite ses seuls tests d'acceptation)  ([Commits](./gates.md#commits)) ; le moteur ne lance aucun test ; un changement des seuls scénarios, hors des chemins `src` et `tests` des composants, dans un commit `docs(<story>): …` ; un changement laissé non commité est refusé (`uncommitted`) |
| Contrôles du moteur | un passage sans rouge commité, ni d'un passage précédent (`the story has no failing acceptance tests committed: …`) ; un groupe du plan d'implémentation qui ne nomme aucun scénario (`scenarios`) ; emplacement des fichiers de test ajoutés (`testability#layout`, G11) ; le tableau `## Scenarios` du plan de test, lu et refusé seulement quand il est illisible ([plus bas](#scenarios), `scenarios`). Non contrôlés par le moteur : les critères d'acceptation face aux scénarios (G1) et la forme du Gherkin (T4), que les lentilles jugent. |

| Lentille | Gates |
| --- | --- |
| `coverage` | G1, G2 |
| `business-alignment` | G3, G4, B1 |
| `testability` | G5, G6, G11, T1, T2, T3, T4 |
| `boundary-enforcement` | G7, G8, E1, E2 |

| Arête | Étiquette | `max_visits` |
| --- | --- | --- |
| `distill_review -> distill` | `NEEDS_REWORK` | 2 |
| `distill_review -> scenario_review` | `APPROVED` | — |
| `scenario_review -> deliver` | `APPROVED` | — |
| `scenario_review -> distill` | `REVISE` (corrections exigées, renvoyées à l'acceptance designer) | 2 |

Après `APPROVED`, aucune arête ne mène les groupes : le moteur lance `deliver` une seule fois
pour l'histoire, le software engineer travaillant les groupes dans l'ordre du plan ; `deliver` sort ensuite par son arête vers `deliver_review`.

### Un designer par composant <!-- #distill-by-component -->

Quand le brief lié par une livraison donne ses critères à plusieurs composants, `distill` tourne une fois par composant, l'un après l'autre, dans la même copie de travail. Une story sur un seul composant, ou sans brief, garde un seul passage pour toute la story.

| | |
| --- | --- |
| Composants | ceux qu'un critère du brief nomme et que `skraft-config.json` liste, dans l'ordre du brief, les back avant les front (stack `react`) |
| Écriture permise | le dossier de suivi, les chemins `src` et `tests` de ce composant et les fichiers à sa racine, ceux d'aucun autre composant |
| Sorties | `test-plan-{slug}-<composant>.md`, et `impl-plan-{slug}-<composant>.md` à côté |
| Numéros des scénarios | une seule numérotation pour la story : le deuxième composant continue après le premier. Un numéro d'un autre composant est refusé (`<plan>: S<n> is a scenario of another component; number yours from S<m>`), une ligne dans le désordre aussi |
| Walking skeleton | un par back, sur son premier scénario, ou sa propre exemption ; un front React n'en a pas. Quand le back a [`contractTesting`](./skraft-config.md), DELIVER ajoute son test de contrat, sur son propre Microcks |
| Commits | un rouge par composant : `test(<story>): acceptance tests of <composant>, S<m>–S<n>` |
| Revue | `distill_review` et `scenario_review` tournent une fois, après le dernier composant ; la question liste chaque scénario, chaque rouge et chaque run tracé |
| `NEEDS_REWORK` | renvoie les composants dont les constats citent les fichiers ou les plans, chacun avec ses constats ; un constat hors de tout composant va à tous |
| `REVISE` | renvoie chaque composant avec les corrections |
| `blocked` | une instruction relance le composant bloqué, puis ceux qui restent |

DELIVER fait ensuite passer les groupes de chaque composant, dans l'ordre des composants, en un passage. Un run dont le composant a quitté `skraft-config.json` s'arrête avec `component-gone`.

### Le tableau `## Scenarios` <!-- #scenarios -->

Le plan de test liste les scénarios dans l'ordre où DELIVER les construit :

```text
## Scenarios

| # | Scenario | Component | Tags |
|---|---|---|---|
| S1 | Customer pays an order by card | api | @walking-skeleton @happy-path @AC-1 |
| S2 | Customer is refused an expired card | api | @error-case @AC-2 |

Walking skeleton exemption: none
```

| Règle | Refusé avec |
| --- | --- |
| un titre `## Scenarios` suivi d'un tableau aux colonnes `#`, `Scenario`, `Component`, `Tags` | `<plan> lists no scenario: write …` |
| identifiants `S1`, `S2`, … dans l'ordre des lignes | `<plan>: row <n> is not S<n>; number the scenarios S1, S2, … in the order DELIVER builds them` |
| un titre sur chaque ligne | `<plan>: S<n> has no title` |
| `Component` : un nom de composant de `skraft-config.json` | `<plan>: S<n> names component "<c>", which is none of <composants>` |

Le moteur ne lit rien de plus du tableau. Que S1 seul soit tagué `@walking-skeleton`, que le walking skeleton
soit dans un composant back, qu'une exemption (`library`, `refactoring`, `docs-only`) soit valide et
confirmée par les commits de l'histoire, que deux lignes partagent un titre : ce sont les lentilles `boundary-enforcement` (G8) et
`testability` (G6) qui en jugent.

Le plan d'implémentation à côté (`impl-plan-…` pour `test-plan-…`) regroupe les scénarios que
DELIVER fait passer, dans son ordre, sous n'importe quel titre ; le tableau donne l'ordre de travail, et l'histoire prend un seul commit vert :

```text
| Group | Scenarios | Rule |
|---|---|---|
| 1 | S1, S2 | paiement par carte |
| 2 | S3–S5 | cartes expirées |
```

Le moteur lit le tableau pour l'ordre de travail de DELIVER et ne le refuse que si un groupe ne nomme aucun scénario
(`<plan>: group <g> names no scenario`). Que chaque scénario soit dans un seul groupe, aucun que le plan de test ne liste pas,
S1 dans le premier groupe : c'est à la lentille `testability` (G6).

Un plan sans tableau aux colonnes `Group` et `Scenarios` travaille un scénario par groupe.

Chaque échec renvoie l'agent du passage avec la ligne ; après sa dernière tentative, ou deux
tentatives de suite refusées de la même façon, le run pose la question `blocked`, et `STOP` le
termine avec `scenarios`. Pourquoi le walking skeleton parcourt S1 :
[Walking Skeleton](../explanation/deep-dive/walking-skeleton.md).

## DELIVER <!-- #deliver -->

| Nœud | Type | Rôle |
| --- | --- | --- |
| `deliver` | agent `software-engineer` | un seul passage par histoire : travaille chaque groupe du plan d'implémentation dans l'ordre du plan et commite un seul vert pour toute l'histoire (un deuxième est refusé, `green-split`) ; ce vert fait passer aussi le walking skeleton ; après le dernier, les passages que renvoie la revue, sur toute l'histoire. L'ingénieur lance chaque gate de chaque composant que l'histoire a modifié par `skraft_repl` ; le moteur journalise les exécutions tracées et la revue DELIVER les juge ([Gates](./gates.md#command-gates)) |
| `deliver_review` | appel `workflow="review"` | lentilles `test-integrity`, `architecture-boundaries`, `cold-reader`, `quality-gates` (`when="delivery"`), `mock-fidelity` (`when="mock"`), `contract-fidelity` (`when="contract"`) |
| `visuals` | publication `playwright-visuals`, `when="frontend"` | commite les captures de la dernière exécution e2e tracée (`gate('e2e', …)`) de chaque front end |

| | |
| --- | --- |
| Brief | les groupes, dans l'ordre où l'ingénieur les travaille (`- <g> of <G> — S1 "<titre>" (component <c>, tags …) ; …`) ; le commit des tests d'acceptation que DISTILL a commités, walking skeleton compris (`<sha> "<sujet>": <fichiers>`), que l'agent ne change jamais (s'il en trouve un faux, ou en échec sur une erreur de build ou de setup, il s'arrête `blocked` en le nommant) ; une seule ligne de commit, exactement : `<la commande de test de chaque composant> && git add <chaque fichier changé> && git commit -s -m "feat(<story>): S1–S<n> <les règles de l'histoire>" -m "Refs: #<issue>"`. Un passage que la revue a renvoyé ne liste aucun groupe : seulement les tests d'acceptation qu'il ne change jamais, et les règles de commit du cycle |
| Sortie déclarée | `changes/{date}/change-log.md` |
| Preuves | `logs/runs/<step>-<visit>-<attempt>/runs.jsonl` et les logs des exécutions tracées, remis à la revue ; l'`evidence.checked` du journal ([Gates](./gates.md#command-gates)) ; `visuals/<composant>/e2e-<n>.log` |
| Écriture permise | le dossier de suivi, les chemins `src` et `tests` de chaque composant, et les fichiers à leur racine ; un changement hors de lui est refusé |
| Commits | `deliver`, passage de l'histoire : un seul `feat(<story>): …` (ou `fix`) pour toute l'histoire, quoi que nomme son sujet, enchaîné à la commande de test comme l'écrit le brief, pour sh ou PowerShell 7 et pour Windows PowerShell 5.1 ; aucun commit `test`, `refactor`, `style` ni `perf`, la boucle TDD interne restant non commitée ; aucun changement aux tests d'acceptation ni au walking skeleton hors des chemins `src` du composant ; le moteur ne lance aucun test ([Commits](./gates.md#commits)). `deliver` renvoyé par la revue : chaque cycle un `feat` ou `fix` qui porte son test et son code, sans commit `test(<story>): …` à part (`test-apart`, `green-without-test`), `refactor` permis. Un journal DELIVER d'une alpha V2 antérieure, un passage par groupe, n'est pas repris. Chaque message conventionnel finit par `Refs: #<issue>` et ne ferme aucune issue ; un changement laissé non commité est refusé (`uncommitted`) |
| Mutation | aucune : ni le pipeline ni le moteur ne lancent la mutation ; c'est une recette de la session du développeur ([Lancer la mutation](../how-to/run-mutation.md)) |

| Lentille (`review`) | Gates |
| --- | --- |
| `test-integrity` | G7, G9 ; plus les findings G9 que le moteur lit dans le patch (`test-integrity#patch`) |
| `architecture-boundaries` | G4, G5, G10 |
| `cold-reader` | G11 |
| `quality-gates` | Q1, Q2, Q3, Q4 |
| `mock-fidelity` | M1, M2, M3, M4 |
| `contract-fidelity` | K1, K2, K3, K4, K5 |

| Arête | Étiquette | `max_visits` |
| --- | --- | --- |
| `deliver_review -> deliver` | `NEEDS_REWORK` | 2 |
| `deliver_review -> visuals` | `APPROVED` | — |

## PUBLISH <!-- #publish -->

| Nœud | Type | Rôle |
| --- | --- | --- |
| `pr_writer` | agent `pr-writer` | prose de la pull request |
| `publish` | publication `pull-request` | pousse la branche, ouvre ou met à jour la pull request |

| | |
| --- | --- |
| Sortie déclarée | `details/{date}/pull-request-prose-{slug}.md`, pré-créé depuis `pull-request-prose.<langue>.template.md` (`en` ou `fr`, la langue de la story) |
| Écriture permise | le dossier de suivi seulement |
| Contrôle du moteur | ligne de résumé d'au plus 72 caractères, aucune section vide |
| Publication | avec `publish.pullRequest` accepté : pull request en brouillon (sauf `publish.draft: false`), décrite depuis le journal ; sans consentement, remote ou `gh` : `pull-request.md` reste, et `skraft publish` l'ouvre plus tard |
| Fin | `run.finished` `completed`, raison `PUBLISH closed` |

## Le run de design <!-- #design-run -->

Un run de design ([`skraft design`](./cli.md), l'outil `skraft_design`) conçoit l'architecture
d'une story, ou des stories ouvertes d'un epic, et ne publie que des documents. Son journal
s'ouvre avec le genre `design`, et il suit `workflows/design.skraft.dot`
(`.skraft/design.skraft.dot` quand la copie de travail en porte un) à la place du pipeline : les
phases RESEARCH, DESIGN et PUBLISH, avec les agents, les lentilles et les contrôles décrits plus
haut, et ce que cette section ajoute.

| Nœud | Type | Rôle |
| --- | --- | --- |
| `contracts_location` | question `contracts-location` | où vivent les contrats entre les composants (OpenAPI, AsyncAPI, Arazzo) : la ligne `Contracts: <dossier>` d'`AGENTS.md`, un dossier relatif à la copie de travail. Le moteur continue de lui-même quand cette ligne en nomme un, ou quand la copie de travail ne contient qu'un composant, dont les contrats vivent dans `docs/contracts/` ; sinon il pose la question une fois, avant tout agent, écrit la ligne et committe `AGENTS.md` (`docs(<run>): record where the contracts live`) |
| `research` | agent `solution-researcher` | la recherche. Avant de lancer l'architecte, avec `publish.pullRequest` accepté, le moteur la garde dans un commentaire de l'issue d'où le run est parti, dont la première ligne est `<!-- skraft:research:v1 -->`, et réécrit ce commentaire quand la recherche a changé ; il l'y garde aussi chaque fois que le run attend une personne, y compris quand le chercheur ne peut pas continuer ; le prochain run de design de cette issue la reçoit dans `plans/prior-research.md`. Un commentaire que la forge refuse termine l'appel en `blocked` (`research-publication-failed`) |
| `design` | agent `solution-architect` | les stories de la passe : les documents partagés, les ADR, un brief par story |
| `blocked_stories` | question `architecture-blocked` | les stories que l'architecte liste dans `details/blocked-stories.json` ; le moteur répond lui-même `CONTINUE` quand la liste est vide |
| `open_questions` | question `architecture-questions` | dans un run de CI seulement (`--mode ci`), les questions ouvertes que l'architecte liste dans `details/open-questions.json`, chacune avec ses options et l'option qu'il a supposée ; le moteur répond `NONE` lui-même quand il n'y en a pas, dans le run d'un développeur, ou quand ce sont celles auxquelles une personne a déjà répondu |
| `design_review` | revue | lentilles `consistency`, `architecture-compliance`, `fitness` |
| `adr` | question `adr-ratification` | ratification des ADR `Proposed` |
| `architecture_pass` | question `architecture-pass`, à laquelle le moteur répond lui-même | fait le compte des stories de la passe (`architecture.pass-completed`) et donne les suivantes à l'architecte : `NEXT` tant qu'il reste des stories, sinon `COMPLETE`. Avant de faire le compte de la dernière passe, il épingle dans chaque brief du run les documents qu'il cite et commite les briefs (`docs(<run>): pin the documents its briefs cite`) ; quand Git refuse ce commit, le nœud demande à une personne de réparer la machine (`RETRY`, `ABORT`) |
| `concurrent_designs` | question `architecture-concurrent` | les autres branches `design/*` d'`origin` qui modifient un bounded context que le run modifie |
| `pr_writer`, `publish` | comme dans [PUBLISH](#publish) | la pull request, titrée `docs: …`, qui commence par `Refs #<issue>` et jamais par `Closes` |

| | |
| --- | --- |
| Périmètre | `plans/architecture-scope.json` : l'issue d'où le run est parti, ses stories (chacune telle que la forge l'a donnée : numéro, titre, corps, état, labels, `forge`, `repository` ; et `bodySha256`, le SHA-256 du corps où `\r\n` se lit `\n`) et les stories laissées de côté parce que fermées |
| Passe | `plans/architecture-pass.json` : les stories que l'architecte conçoit maintenant, vingt au plus. Une passe est conçue, revue et ratifiée avant que la suivante commence |
| Disposition | `docs/architecture/context-map.md` (la carte et son tableau `## Glossary`) ; `docs/architecture/contexts/<contexte>/tactical-design.md` ; `docs/architecture/contexts/<contexte>/event-model/<tranche>.md` ; noms en kebab-case. Un document que le dépôt portait à la base du run garde son chemin |
| Brief | un par story, `docs/architecture/runs/<run>/<issue>-<titre en kebab-case>.md` : la ligne `<!-- skraft-architecture-brief:v1`, un en-tête JSON, une ligne `-->`, puis le design de la story |
| En-tête du brief | `version`, `1` tel que l'architecte l'écrit, `2` une fois que le moteur a épinglé ses documents ; `issue`, `forge`, `repository`, `bodySha256`, copiés de l'entrée de la story dans le fichier de passe ; `components`, au moins un, chacun une fois ; `criteria`, au moins un, chacun `{ id, components, adrs }` avec un `id` unique et seulement des composants et des ADR que l'en-tête liste ; `adrs`, des fichiers `docs/adr/adr-<numéro>-*.md` ; `documents`, des fichiers Markdown de `docs/architecture/`, `docs/adr/` ou `docs/domain/event-model/`, et des contrats (`.yaml`, `.yml` ou `.json`) du dossier où vivent les contrats ; `pins`, que seul le moteur écrit, avec `version` `2` : le SHA-256 de chaque fichier de `documents` tel que la copie de travail le tient à la fin de la dernière passe, `\r\n` lu comme `\n`. Un brief sans document garde `version` `1` ; les ADR de `adrs` ne sont pas épinglés |
| Contrats | fichiers OpenAPI, AsyncAPI et Arazzo dans le dossier établi par le nœud `contracts_location`, un sous-dossier par composant qui en fournit, un parcours Arazzo à la racine du dossier. L'architecte en écrit un pour chaque appel ou événement entre composants. Il peut les écrire là et nulle part ailleurs, quoi qu'il change dans `AGENTS.md` pendant le run. Un brief qui en cite un l'épingle : une livraison dont la branche de base en tient une autre version attend un nouveau design. Des contrats gardés hors de la copie de travail (`../shop-contracts`) ne sont ni écrits, ni cités, ni épinglés par le run |
| Stories bloquées | `details/blocked-stories.json` : un tableau JSON de `{ "issue": <numéro>, "reason": "<ce qu'une personne doit décider>" }`, `[]` quand l'architecte conçoit toutes les stories de la passe. Une story listée n'a pas de brief |
| Contrôles du moteur | en plus de ceux de [DESIGN](#design), après chaque tentative de l'architecte : la liste des stories bloquées se lit et ne nomme que des stories de la passe ; chaque autre story de la passe a exactement un brief ; son en-tête se lit et porte l'identité que le run a lue ; chaque composant qu'il cite est l'un de ceux que `plans/components.json` liste, par sa racine ou son nom ; `details/open-questions.json`, quand l'architecte le laisse, est un tableau JSON dont chaque question a un id unique, une story de la passe, un critère, une question, au moins deux options avec un id, un libellé et une conséquence, et une hypothèse qui est l'une d'elles ; chaque document qu'il cite est dans la copie de travail, chaque contrat dans le dossier où vivent les contrats, chaque contrat que le run a changé est cité par un de ses briefs, chaque ADR qu'il cite est `Accepted` ou `Proposed` ; un document d'architecture que le run a créé est dans la disposition ; un document partagé que le run a modifié ne nomme ni story, ni issue, ni critère d'acceptation ; la carte des contextes, quand le run l'a modifiée, porte son tableau `## Glossary` |
| Pull request | sous « Décisions appliquées » : les stories que le run a laissées de côté, chacune avec sa raison, et chaque document partagé de plus de 15 Ko, à découper |

| Arête | Label | `max_visits` |
| --- | --- | --- |
| `blocked_stories -> design_review_lenses` | `CONTINUE` | — |
| `design_review -> design` | `NEEDS_REWORK` | 2 |
| `design_review -> adr` | `APPROVED` | — |
| `adr -> architecture_pass` | `RATIFIED` | — |
| `adr -> design` | `REJECTED` (raison obligatoire, renvoyée à l'architecte) | 1 |
| `architecture_pass -> design` | `NEXT` | 50 |
| `architecture_pass -> concurrent_designs` | `COMPLETE` | — |
| `concurrent_designs -> pr_writer` | `CONTINUE` | — |

Le brief du moteur à chaque agent ajoute ces règles aux instructions propres de l'agent, qui sont
aussi celles d'un run de pipeline. Comment en démarrer un et lui répondre :
[Concevoir l'architecture avant la livraison](../how-to/design-the-architecture.md).

## Le run de livraison <!-- #delivery-run -->

Un run de livraison ([`skraft deliver`](./cli.md), l'outil `skraft_deliver`) livre une story sur
l'architecture qu'un run de design a fusionnée pour elle sur la branche de base, sinon sur un
design léger qui lui est propre, en une pull request. Son journal s'ouvre avec le type
`delivery`, et il suit `workflows/delivery.skraft.dot` (`.skraft/delivery.skraft.dot` quand la
copie de travail en tient un, [`skraft workflow eject delivery`](./cli.md)) : les phases DESIGN,
DISTILL, DELIVER et PUBLISH, avec les agents, les lentilles et les contrôles du pipeline à partir
de DISTILL, et ce que cette section ajoute.

| Nœud | Type | Rôle |
| --- | --- | --- |
| `architecture_mode` | question `architecture-mode`, à laquelle le moteur répond lui-même | lit la branche de base telle qu'`origin` la tient (`baseBranch`, sinon `main`) : `BRIEF` lie le brief fusionné pour la story et ce qu'il cite ; `ABSENT`, sans brief, écrit le plan du design léger ; `WAIT` quand la livraison ne peut pas se fier à ce qu'elle tient (plus bas) ; `CHANGED` quand le brief a été conçu sur un autre corps de l'issue. Une branche de base que Git ne peut pas lire pose la question `environment` |
| `architecture_refresh` | question `architecture-refresh` | l'issue a changé depuis la conception de son brief : `KEEP` relit la branche de base et lie le brief, `REDESIGN` attend un nouveau design |
| `design_wait` | question `architecture-wait` | pourquoi la livraison attend un design : `RESUME` relit la branche de base, `CONTINUE` livre avec un design léger, `STOP` arrête le run |
| `light_design` | agent `light-designer` | le brief de la story au chemin que nomme son plan, et un ADR seulement pour une décision qui le mérite |
| `light_design_review` | question `light-design-review` | posée quand le design léger a écrit un ADR, supposé quelque chose ou dépasse un design léger ; sinon le moteur répond `APPROVED` lui-même |
| `distill` … `publish` | comme dans le pipeline | avant la pull request, le moteur retire le brief de la branche (plus bas) ; la pull request est titrée `feat: … (#<issue>)` et ferme l'issue sur la branche par défaut |

| | |
| --- | --- |
| Liaison | le brief et chaque document qu'il cite, tels que la branche de base les tient, gardés sous `architecture/` du dossier de suivi, et `architecture/context.json` (`version`, `mode` `merged`, `light` ou `absent`, `sha`, `brief`, `documents` : chacun `{ source, snapshot }`). Chaque agent dont les entrées le listent apprend comment le lire, et chaque lentille des revues du run aussi |
| Attente d'un design | plusieurs briefs nomment la story ; son brief a un en-tête invalide, ou nomme une autre issue, un autre dépôt ou une autre forge ; un document qu'il cite manque ; un ADR qu'il cite n'est pas `Accepted` ; un document qu'il épingle a changé depuis le design (`<path> changed on the merged base since the design; design the story again before delivery.`) ; la copie de travail ou une branche `design/*` tient un brief de la story que la branche de base n'a pas (100 designs lus au plus) ; après une attente, plus aucun brief. Chacun est dit dans la question `architecture-wait` |
| Plan du design léger | `plans/light-design.json` : `issue`, `forge`, `repository`, `bodySha256`, `brief` (`docs/architecture/runs/<run>/<issue>-<titre en kebab-case>.md`), `components` (`name`, `root`, `stack`) |
| Contrôles du brief léger | après chaque tentative du designer léger, code d'échec `light-brief` : un brief au chemin du plan, qui se lit et porte l'identité du plan ; des composants que déclare `skraft-config.json`, par nom ou racine ; chaque document cité présent dans la copie de travail, chaque contrat cité dans le dossier où vivent les contrats ; chaque ADR cité `Accepted` ou `Proposed` écrit par le run ; chaque ADR écrit par le run cité ; aucun numéro d'ADR qu'une branche de design ouverte donne à un autre ADR ; aucun autre fichier sous `docs/architecture/`. Périmètre d'écriture : `docs/adr`, `docs/architecture/runs` |
| Au-delà d'un design léger | un ADR qui en remplace ou en amende un autre ; un bounded context marqué `(new)` sous `## Context` ; plus de 2 ADR, 8 critères d'acceptation, 3 composants, 2 bounded contexts ou 6 cas d'usage (`## Use cases`). La revue nomme chacun, et chaque élément de `## Assumptions`, autant d'éléments entiers que 1500 caractères en tiennent |
| Brief retiré | avant la pull request, le moteur retire de la branche le brief qu'il a lié, en un commit `docs(<run>): retire the architecture brief this story delivers` (`architecture.retired`) ; les documents qu'il cite restent. Une branche qui ne le tient plus publie telle quelle ; un retrait que Git refuse pose la question `environment` |

| Arête | Étiquette | `max_visits` |
| --- | --- | --- |
| `architecture_mode -> distill` | `BRIEF` | — |
| `architecture_mode -> light_design` | `ABSENT` | — |
| `architecture_mode -> design_wait` | `WAIT` | — |
| `architecture_mode -> architecture_refresh` | `CHANGED` | — |
| `architecture_refresh -> architecture_mode` | `KEEP` | 50 |
| `architecture_refresh -> design_wait` | `REDESIGN` | — |
| `design_wait -> architecture_mode` | `RESUME` | 50 |
| `design_wait -> light_design` | `CONTINUE` | — |
| `light_design_review -> distill` | `APPROVED` | — |
| `light_design_review -> light_design` | `REVISE` (raison obligatoire, renvoyée au designer léger) | 2 |
| `light_design_review -> design_wait` | `DESIGN` | 2 |

Comment en lancer un et lui répondre : [Livrer une story](../how-to/deliver-a-story.md).

## Questions à un humain <!-- #human-questions -->

| Question | Posée par | Options | Refus (raison obligatoire) | En-tête |
| --- | --- | --- | --- | --- |
| `adr-ratification` | nœud `adr` | `RATIFIED`, `REJECTED` | `REJECTED` | `ADR` |
| `scenario-review` | nœud `scenario_review` | `APPROVED`, `REVISE` | `REVISE` | `Scenarios` |
| `contracts-location` | nœud `contracts_location` d'un run de design, avant tout agent, quand la copie de travail contient plusieurs composants et qu'`AGENTS.md` ne dit pas où vivent leurs contrats | `BESIDE` (`docs/contracts/`, à côté de `docs/architecture/`), un dossier relatif à la copie de travail (`../shop-contracts`, un dépôt de contrats cloné à côté de celui-ci), `STOP` | — | `Contracts` |
| `architecture-blocked` | nœud `blocked_stories` d'un run de design, avant toute revue, quand l'architecte liste des stories qu'il ne peut pas concevoir avant qu'une personne décide quelque chose ; son texte nomme chaque story et la raison de l'architecte | `CONTINUE` (le run continue sans elles ; un run ultérieur les conçoit, une fois affinées), `REFRESH` (le run reprend la branche de base et les conçoit de nouveau, [ci-dessous](#refresh)), `STOP` | — | `Stories` |
| `architecture-questions` | nœud `open_questions` d'un run de design en CI, avant toute revue, quand l'architecte a laissé des questions ouvertes | les réponses, une par question selon son identifiant (une option ou les mots de la personne ; en commentaire, une ligne par question `Q1: B`), qui relancent le design une fois avec elles (`ANSWERED`) ; une réponse dans les mots de la personne est lue par l'agent `reply-interpreter` à la reprise du run, et ne répond que si elle répond à chaque question ; `STOP` | — | `Questions` |
| `architecture-concurrent` | nœud `concurrent_designs` d'un run de design, une fois toutes les stories conçues et avant l'écriture de la pull request, quand une autre branche `design/*` d'`origin` modifie un bounded context (un dossier de `docs/architecture/contexts/`) que le run modifie aussi ; son texte nomme chacune de ces branches et ces contextes. Une branche déjà fusionnée dans la branche de base ne modifie plus rien, et un design qui ne modifie aucun bounded context ne demande rien à `origin` | `CONTINUE` (le design est publié à côté d'elles), `STOP` (le run se termine, pour concevoir à nouveau une fois ces branches fusionnées) | — | `Concurrent` |
| `architecture-refresh` | nœud `architecture_refresh` d'un run de livraison, quand le brief fusionné pour la story a été conçu sur un autre corps de son issue ; un `KEEP` ne vaut que pour la lecture de la branche de base qui le suit | `KEEP`, `REDESIGN` | — | `Issue` |
| `architecture-wait` | nœud `design_wait` d'un run de livraison, qui dit pourquoi la livraison ne peut pas se fier à ce que tient la branche de base, ou qu'une personne a demandé un design | `RESUME`, `CONTINUE`, `STOP` | — | `Design` |
| `light-design-review` | nœud `light_design_review` d'un run de livraison, qui nomme le brief, chaque ADR que le design léger a écrit avec sa décision, ce qu'il a supposé et ce qui le fait dépasser un design léger | `APPROVED` (ratifie ses ADR, lie le brief), `REVISE`, `DESIGN` (attend un run de design), `STOP` | `REVISE` | `Light design` |
| `environment` | le moteur, quand une étape ne peut pas tourner sur la machine ou avec ce que lui donne `skraft-config.json` ; son texte nomme la cause et le log ([causes](./run-journal.md#environment-question)) | `RETRY`, `ABORT` | — | `Environment` |
| `blocked` | le moteur, quand un agent répond `blocked`, qu'un agent est refusé de la même façon à deux tentatives de suite ou à sa dernière tentative, qu'une boucle atteint son `max_visits` ou qu'une lentille répond `inconclusive` | une consigne, ou `STOP` ; dans un run de design, `REFRESH` aussi, sauf quand une revue a atteint son plafond ([plus bas](#refresh)) | — | `Blocked` |
| `review-consent` | `skraft review --pr --publish` | `ACCEPTED`, `DECLINED` | — | `PR comment` |

Aucun run ne demande de consentement de publication : `/skraft-init` les règle avant tout run,
dans `skraft-config.json` (`publish.pullRequest`, `publish.visuals`, chacun avec la version de la
question auquel il répond sous `publish.questionVersions`). Un run dont le workflow publie est
refusé avant son premier agent tant qu'un consentement dont il a besoin est sans réponse, ou
répond à une version antérieure de sa question ; `publish.visuals` n'est nécessaire que si un
composant est un front end. Clés, réponses et journal :
[Dossier de suivi et journal](./run-journal.md#human-questions).

### `REFRESH` dans un run de design <!-- #refresh -->

`REFRESH` répond à un run de design qui attend ce que la branche de base
contient désormais : un composant, une configuration, un document fusionné depuis que le run l'a
quittée. Sa question `blocked` le propose, `architecture-blocked` aussi, qui n'écarte alors
aucune story. Le moteur récupère la branche de base (`baseBranch`, sinon `main`) sur `origin` et la
fusionne dans la branche du run (une avance rapide, sinon un commit
`chore(<run>): take the base branch as it is now`), relit `skraft-config.json`, liste de nouveau
les composants, journalise `run.refreshed` et reprend la conception à la première étape du
workflow, chaque étape sur une nouvelle passe, dans le même run et sur la même branche. Une
fusion qui s'arrête sur un conflit est annulée et pose une nouvelle question `blocked` :
fusionnez vous-même la branche de base, puis répondez de nouveau `REFRESH`, donnez une consigne
ou `STOP` ; sur `architecture-blocked`, elle pose à la place la question `environment` :
fusionnez vous-même la branche de base, puis répondez `RETRY`. Tant que son nœud n'est pas
retravaillé, l'étape d'une question `architecture-blocked` à laquelle on a répondu `REFRESH`
affiche le résultat `refreshed` dans le rapport du run. Une branche de base qu'`origin` ne donne pas, une fusion que Git ne commence pas, une
autre branche que celle du run extraite ou une configuration qui ne se lit plus terminent l'appel
(`architecture-repository-unavailable`, `config-invalid`) sans rien journaliser : le
`skraft next` suivant reprend la branche de base.

## Voir aussi <!-- #see-also -->

- [Le pipeline SKRAFT](../explanation/pipeline/index.mdx)
- [Le workflow DOT](./workflow-dot.mdx)
- [Gates](./gates.md)
- [Dossier de suivi et journal](./run-journal.md)
- [Catalogue des agents et skills](pathname:///dashboard/)

Termes à connaître : **phase**, **lentille**, **gate**, **ADR**, **DoR** — voir le
[glossaire](./glossary.md).
