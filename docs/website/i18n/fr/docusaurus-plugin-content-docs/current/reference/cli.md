---
title: "La ligne de commande skraft"
description: "Chaque commande de skraft : synopsis, options, effet, sortie texte et JSON, codes de sortie."
persona: software-engineer
---

# La ligne de commande skraft

`skraft` est la porte d'entrée en ligne de commande du moteur : chaque commande appelle un cas d'usage et affiche ce qu'il rend, sans rien décider elle-même.

Pourquoi le moteur décide et les pilotes exécutent : [Architecture](../explanation/architecture.md).

Ce que les hôtes offrent à la place de ces commandes (`/skraft`, workflow `skraft-pipeline`, `skraft_decide`, pilote SDK) : [Hôtes](./hosts.md). La syntaxe des workflows que `skraft workflow` copie et valide : [Le workflow DOT](./workflow-dot.mdx).

Autres commandes : [installation et maintenance](./cli-maintenance.md) (recherche du plugin par la commande `skraft`, `commands`, `journal show`, `journal adopt`, `migrate`, `workflow`, `doctor`). Les mêmes commandes comme outils d'un hôte d'agents : [Serveur MCP](./mcp-server.md).

## Appeler skraft

Le point d'entrée est un script Node livré dans le plugin. Remplacez `<dossier du plugin>`
par le dossier où l'hôte a installé le plugin skraft :

```console
$ node "<dossier du plugin>/engine/drivers/cli/skraft.mjs" <commande>
```

La même forme marche sous sh et sous PowerShell. Lancez-la **depuis la racine de la copie de
travail** : `skraft-config.json` et `.copilot-tracking/` y sont lus et écrits. La suite de la
page écrit `skraft <commande>` : la commande qu'installe le paquet npm `@skraft/cli`
([la commande `skraft`](./cli-maintenance.md#skraft-command)), ou la ligne complète ci-dessus. Prérequis : Node 22 ou plus, Git.

## Synopsis

```
usage: skraft --version
       skraft init [--add <folder>]...                                   detect the components into skraft-config.json
       skraft init <slug> [--issue <number>] [--title <text>] [--base <ref>] [--from-artifacts]   start or resume a pipeline
       skraft design (--issue <number> | --epic <number>) [--mode interactive|ci] [--json]   start or resume the architecture design of one story, or of the open stories of an epic
       skraft deliver --issue <number> [--mode interactive|ci] [--json]  start or resume the delivery of one story, on the architecture merged for it, else a light design of its own
       skraft status [--json]
       skraft report [--json]                                            time, cost and retries of each step of the active pipeline
       skraft decide [<key>] <answer> [--reason <text>]                answer the question the active pipeline waits on
       skraft publish                                                    push the branch and open or update the pull request of the completed run
       skraft ci reply --author <login> --comment-file <path> [--json]   record a /skraft-answer comment a CI workflow read, when its author may write to the repository
       skraft ci scope --workflow design|delivery --event <name> [--issue <n>] [--epic <n>] [--author <login> --number <n> --comment-file <path> [--pull-request]]   decide what a CI event asks: start a run, resume the one a reply answers, or nothing
       skraft ci check [--json]                                          fail a CI job whose run waits on a question no comment asks, or neither finished nor waits
       skraft ci keep                                                    push a CI run's branch and name what its job keeps for the next reply
       skraft ci restore --branch <branch>                               restore the run a reply resumes, kept at the newest commit of its branch
       skraft ci install [pr-checks | conductor] [--check] [--force] [--json]   write the plugin's CI workflows into .github/workflows/ (pr-checks: the checks of every pull request; conductor: the conductor of a board; neither calls a model), and list the secrets and variables they read
       skraft ci consent                                                 consent to publish on this repository, in the CI job's own skraft-config.local.json
       skraft ci launch --workflow design|delivery --kind start|resume --host claude|copilot [--issue <n>] [--epic <n>] --workspace <path> --plugin <path>   print the host a CI job starts: its npm package, its program, then its arguments
       skraft ci tests --base <branch> [--json]                          run each component's test command on a pull request, then on its base with the tests it changes: they should pass here and fail there
       skraft ci scenarios --base <branch> [--json]                      list the scenarios, Then steps and Examples rows a pull request removes or changes, as a Markdown summary
       skraft ci messages --pull-request <n> [--json]                    judge each message the merge of a pull request keeps by the commit convention, as a Markdown summary
       skraft ci conduct [--mode shadow|act] [--paused true|false] [--daily-launches <n>] [--running-runs <n>] [--json]   say what each card in Ready on a board of the repository asks to launch, and launch it in act mode, within the guard rails
       skraft ci design-state --issue <n> [--json]                       tell where the design of an issue stands: delivered, in-progress, designed, stale or absent
       skraft draft [--json]                                             push the branch and open or update a draft pull request while a design waits on a person for stories its architect cannot design
       skraft journal show [--last <n>] [--json]                         the active pipeline's journal: the state of its chain, then its last steps and decisions
       skraft journal adopt [--pr <number>]                              sign a journal this machine cannot verify with a key of this machine (--pr: a pull request's review journal)
       skraft migrate [--dry-run] [--json]                               turn the v1 runs in progress and skraft-config.json into V2 ones
       skraft next [--json]                                              run the active pipeline until it needs agents or a human
       skraft record [--json]                                            hand the saved agent replies to the run, then go on
       skraft precheck [--json]                                          run, inside the open attempt, the mechanical checks the engine runs on its submission, and keep what it read
       skraft doctor [--json]                                            check the configuration and list each component's commands (it starts none)
       skraft review --pr <number> [--publish] [--record] [--json]       review one pull request with the review workflow (--publish: keep its verdict in a comment)
       skraft workflow eject [review | design | delivery]                copy the plugin pipeline into .skraft/ (review: the review alone; design, delivery: a design or a delivery run's alone)
       skraft workflow check [design | delivery] [--json]                validate the workflow a run follows (design, delivery: a design or a delivery run's)
       skraft workflow diff [design | delivery] [--json]                 compare the repository workflow with the plugin one (design, delivery: a design or a delivery run's)
       skraft commands --json                                            every command, its synopsis and summary, as JSON (help and completion of the skraft command)
       skraft mcp                                                        serve these commands to an agent host as MCP tools, over stdin and stdout (the host starts it from mcp.json)
```

Règles communes des options :

- une option à valeur s'écrit `--nom valeur` ; une valeur qui commence par `--` n'est pas une
  valeur ;
- une option inconnue, ou répétée sans être répétable, rend la ligne mal formée ; seule
  `--add` se répète ;
- une ligne mal formée affiche l'usage ci-dessus sur stderr et sort avec le code **2**.

## Codes de sortie

| Commande | 0 | 1 | 2 |
| --- | --- | --- | --- |
| `--version` | toujours | — | — |
| `init` (sans slug) | composants écrits ou déjà listés | config invalide, `--add` refusé | ligne mal formée |
| `init <slug>` | le slug est le pipeline actif | refus (`invalid-slug`, `invalid-base`, `config-invalid`, `base-unresolved`, `source-control-unavailable`, `journal-tampered`, `journal-unverifiable`, `journal-key-unavailable`, `workflow-invalid`, `no-artifacts`, `already-started`, `issue-not-found`, `issue-is-pull-request`, `issue-not-a-story`, `issue-in-other-project`) | ligne mal formée, `--issue` pas un entier positif |
| `deliver` | le run de livraison est le run actif (`ready`) | `refused` (plus bas) | pas de `--issue`, `--epic`, un numéro qui n'est pas un entier positif, ligne mal formée |
| `design` | le run de conception est le run actif (`ready`) | `refused` ou `blocked` (plus bas) | ni `--issue` ni `--epic`, ou les deux, un numéro qui n'est pas un entier positif, ligne mal formée |
| `status`, `report` | tout statut sauf `tampered` | statut `tampered` | argument autre que `--json` |
| `decide` | réponse enregistrée | refus ou non confirmée (ci-dessous) | pas de réponse, plus de deux mots, option autre que `--reason` |
| `publish` | pull request ouverte, mise à jour ou déjà à jour | refus (ci-dessous) | tout argument |
| `journal adopt` | journal adopté | refus ou non confirmé (ci-dessous) | autre chose que `adopt [--pr <number>]` |
| `migrate` | rien n'attend une personne | un run refusé, une clé sans correspondance, aucun composant listé, aucun run migrable | tout argument autre que `--dry-run`, `--json` |
| `next`, `record` | `dispatch`, `waiting` ou `done` | `blocked` ou `refused` | argument autre que `--json` |
| `doctor` | aucun contrôle `FAIL` (avertissements permis) | au moins un contrôle `FAIL` | ligne mal formée |
| `workflow eject`, `check`, `diff` | copié, valide, comparé | copie existante, invalide, rien d'éjecté | action ou option inconnue |
| `review` | `APPROVED`, ou agents confiés (`dispatch`) | `NEEDS_REWORK`, `BLOCKED`, `stopped`, `refused` | pas de `--pr`, un numéro qui n'est pas un entier positif, ligne mal formée |
| commande inconnue | — | — | toujours |

Les codes `refused` et `blocked` sont détaillés dans
[Dossier de suivi et journal](./run-journal.md).

## `skraft --version`

Affiche la version lue dans le `plugin.json` du plugin. Sortie : une ligne. Code 0.

## `skraft init [--add <folder>]...`

**Effet.** Détecte un composant par projet trouvé dans la copie de travail et dans chaque
dossier `--add`, et les ajoute à `skraft-config.json` (créé s'il manque). Les composants déjà
listés et toutes les autres clés du fichier restent tels qu'écrits. Elle n'écrit aucune commande : les
commandes sont celles du développeur. Règles de détection : [skraft-config.json](./skraft-config.md).

| Option | Valeur | Règle |
| --- | --- | --- |
| `--add <folder>` | dossier relatif à la copie de travail (`../payment-web`) | répétable ; refusé s'il est absolu ou si ce n'est pas un dossier |

**Sortie (stdout, code 0)** — une de ces lignes :

| Cas | Ligne |
| --- | --- |
| composants ajoutés | `skraft-config.json: <nom> (<stack>, <racine>), …` |
| rien de nouveau, le fichier a déjà une clé `components` (même vide) | `skraft-config.json already lists every project found (N components)` |
| aucun projet trouvé, fichier absent ou sans clé `components` (le fichier est écrit avec `"components": []`) | `no project found; skraft-config.json lists no component` |


**Erreurs (stderr, code 1).**

| Cas | Message |
| --- | --- |
| config invalide | `skraft-config.json is invalid: <erreur>; <erreur>…` |
| `--add` absolu | `--add <folder> is not relative to the working copy` |
| `--add` pas un dossier | `--add <folder> is not a folder` |

## `skraft init <slug> [--issue <number>] [--title <text>] [--base <ref>] [--from-artifacts]`

**Effet.** Fait de `<slug>` le pipeline actif de la copie de travail (écrit
`.copilot-tracking/skraft-plans/.active-slug`) et ouvre son journal. Au **premier** init d'un
slug, le moteur lit `skraft-config.json`, calcule la base de chaque dépôt et écrit
l'événement `run.started`. Un init sur un slug qui a déjà un journal le reprend : la config
n'est pas relue, et la story et `--base` sont ignorés (la base journalisée reste).

| Argument / option | Valeur | Règle |
| --- | --- | --- |
| `<slug>` | kebab-case (`checkout-by-card`) | sinon refus `invalid-slug` |
| `--issue <number>` | entier positif sans zéro initial | sinon ligne mal formée (code 2). Sur un nouveau run sans `--from-artifacts`, le moteur lit l'issue par `gh` sur le dépôt que `gh` choisirait (son défaut, sinon `upstream`, sinon `origin`) et la garde dans `<slug>/plans/<date>/issue-<number>.md`, que chaque agent et chaque lentille de revue lit en premier. Une issue illisible (pas de remote, gh absent ou non connecté, autre forge, échec de gh) refuse le run `issue-unreadable`, sans rien journaliser ; la raison dit pourquoi. Sur Azure DevOps, le numéro est celui d'un work item : il est lu par `az boards work-item show`, sa description et ses critères d'acceptation HTML convertis en Markdown, un work item d'un autre projet que celui du remote Git ou dont le type n'est pas celui d'une story refusé `issue-in-other-project` ou `issue-not-a-story`. Refus `issue-not-found` ou `issue-is-pull-request`, sans rien journaliser, quand la forge répond sans issue ou avec une pull request. Un run repris ne la relit pas |
| `--title <text>` | un seul argument ; mettez-le entre guillemets s'il a des blancs | — |
| `--base <ref>` | ref git : sans blanc, ne commence pas par `-` | lu seulement au premier init du slug : sinon refus `invalid-base` ; prioritaire sur tout `baseBranch`. Sur un slug qui a déjà un journal, il est ignoré, même invalide |
| `--from-artifacts` | drapeau | démarre un nouveau run en DESIGN depuis les stories DISCUSS déjà présentes dans `<slug>/plans/<date>/stories-<milestone>.md` ; refus `no-artifacts` sans elles, `already-started` sur un slug qui a un journal |

**Sortie.** Succès : `<slug> is the active pipeline` sur stdout, code 0. Refus : le message
du moteur sur stderr, code 1, par exemple :

| Code | Message |
| --- | --- |
| `invalid-slug` | `slug must be kebab-case, got "<slug>"` |
| `invalid-base` | `--base must be a git ref: text with no blank that does not start with -` (la valeur n'est jamais reprise) |
| `config-invalid` | `skraft-config.json is invalid: <erreurs>` |
| `base-unresolved` | `the working copy (<dépôt>) has no merge base with <ref>` ou `component <nom> (<dépôt>) has no merge base with <ref>`, un par dépôt sans base, joints par `; `, puis `; set baseBranch in skraft-config.json or pass --base <ref>` |
| `source-control-unavailable` | `<erreur>; the components of skraft-config.json need Git for their base` |
| `journal-tampered` | `journal tampered: events.jsonl line N …; restore the file or start a new slug` |

`init <slug>` ne lance aucun agent : c'est le mod, le workflow, le pilote SDK Copilot ou
`skraft next` qui déroule le pipeline ([Hôtes](./hosts.md)).

## `skraft design (--issue <number> | --epic <number>) [--mode interactive|ci] [--json]`

**Effet.** Démarre la conception d'architecture d'une story (`--issue`), ou des stories
ouvertes sous un epic (`--epic`), ou reprend celle que cette copie de travail a laissée. Le
moteur lit l'issue sur la forge que nomme la copie de travail (`forge` de
`skraft-config.json`, sinon le remote Git), nomme le run d'après elle (`issue-42`, `epic-40`,
puis `-run-2` une fois celui-là terminé), crée la branche `design/<run>` depuis la branche de
base telle que `origin` l'a (`baseBranch`, sinon `main`), fait du run le run actif et ouvre
son journal avec le genre `design`. Sous `<run>/plans/`, il garde `architecture-scope.json`
(les stories, avec le SHA-256 de chaque corps), `architecture-pass.json` (les stories de la
passe en cours, vingt au plus), `prior-research.md` (le commentaire de recherche qu'un run
précédent a laissé sur l'issue) et `components.json` (le nom, la racine et la stack de chaque
composant qu'un brief peut citer).

| Option | Valeur | Règle |
| --- | --- | --- |
| `--issue <number>` | entier positif sans zéro initial | une issue ouverte (sur Azure DevOps, un work item d'un type story) ; exactement une option parmi `--issue` et `--epic`, sinon ligne mal formée (code 2) |
| `--epic <number>` | entier positif sans zéro initial | les stories ouvertes trouvées dessous, à toute profondeur : sur GitHub les issues sans sous-issue, sur Azure DevOps les work items d'un type story ; les fermées sont laissées de côté |
| `--mode interactive\|ci` | `interactive` (par défaut) ou `ci` | `ci` seulement dans un workflow de CI : `run.started` dit `mode: "ci"`, et personne n'est invité à ratifier les ADR `Proposed` que le run a écrits : ils sont acceptés sur sa branche (`ratified_by: "architecture PR merge"`, commit `docs(adr): accept on PR merge …`) et prennent effet à la fusion de sa pull request, qui les liste sous *Decisions applied* ; un ADR `Proposed` que le run n'a pas écrit pose toujours `adr-ratification` ; toute autre valeur est refusée (`invalid-mode`) |
| `--json` | drapeau | imprime le résultat en JSON : `status`, `slug`, `phase` (`null`), `code`, `reason` |

**Sortie.** Une ligne sur stdout, `skraft <run>: ready — <run> is the active design run`, code
0. Un démarrage qui n'est pas prêt imprime `skraft: refused (<code>) — <reason>` ou
`skraft <run>: blocked (<code>) — <reason>` sur stdout, code 1 :

| Code | Quand |
| --- | --- |
| `config-invalid` | `skraft-config.json` est absent ou invalide |
| `forge-unreachable` | la copie de travail ne nomme aucune forge, ou sa ligne de commande (`gh`, `az`) est absente ou non connectée |
| `forge-unreadable` | l'issue, une sous-issue ou la hiérarchie n'a pas pu être lue ; la raison nomme le cas, jamais le message de la forge |
| `invalid-scope`, `issue-not-a-story`, `issue-not-open`, `no-open-story` | le numéro ne nomme rien à concevoir : un Epic ou une Feature Azure DevOps donné à `--issue`, une issue fermée, un epic sans story ouverte |
| `architecture-repository-unavailable` | des changements suivis ne sont pas commités, la base n'a pas pu être récupérée d'`origin`, ou la branche du run existe sans être la branche courante |
| `run-limit` | 1000 runs portent déjà le nom de cette issue |
| `journal-tampered`, `journal-unverifiable`, `journal-key-unavailable`, `workflow-invalid` | comme pour `init <slug>` |
| `research-unreadable` (`blocked`) | le commentaire de recherche d'un run précédent n'a pas pu être lu ; relancer la conception une fois la forge revenue |

`design` ne lance aucun agent : `skraft next` déroule ensuite le graphe de conception
(recherche, conception, revue, ratification des ADR, puis la pull request, titrée `docs: …`
et qui cite l'issue par `Refs #<number>`). Avant l'écriture de la pull request, le moteur
compare le run aux autres branches `design/*` d'`origin` : une branche qui modifie un bounded
context que le run modifie pose la question
[`architecture-concurrent`](./phases.md#human-questions). Un run de design qu'un agent bloque,
ou dont l'architecte liste des stories qu'il ne peut pas concevoir, reprend la branche de base
quand on répond [`REFRESH`](./phases.md#refresh) à sa question.

## `skraft deliver --issue <number> [--mode interactive|ci] [--json]`

**Effet.** Démarre la livraison d'une story, ou reprend celle que cette copie de travail a
laissée. Le moteur lit l'issue sur la forge que nomme la copie de travail, nomme le run d'après
elle (`issue-42`, puis `-run-2` dès qu'un run de design ou de livraison porte ce nom ou est
terminé), crée la branche `deliver/<run>` depuis la branche de base telle qu'`origin` l'a
(`baseBranch`, sinon `main`), en fait le run actif et ouvre son journal avec le type `delivery`.
Il garde la story telle que la forge l'a donnée, avec le SHA-256 de son corps, par lequel un
brief nomme le corps pour lequel il a été conçu.

| Option | Valeur | Règle |
| --- | --- | --- |
| `--issue <number>` | entier positif sans zéro en tête | une issue ouverte d'une story (sur Azure DevOps, un work item d'un type de story) ; obligatoire, sinon ligne mal formée (code 2) |
| `--mode interactive\|ci` | `interactive` (par défaut) ou `ci` | `ci` seulement dans un workflow de CI : `run.started` dit `mode: "ci"`, et `APPROVED` à `light-design-review` accepte les ADR du design léger sur la branche, pour prendre effet à la fusion de la pull request, au lieu de les ratifier ; toute autre valeur est refusée (`invalid-mode`) |
| `--json` | drapeau | affiche le résultat en JSON : `status`, `slug`, `phase` (`null`), `code`, `reason` |

**Sortie.** Une ligne sur stdout, `skraft <run>: ready — <run> is the active delivery run`,
code 0. Un démarrage qui n'est pas prêt affiche `skraft: refused (<code>) — <reason>` sur stdout,
code 1, avec les codes de `skraft design` plus haut
et `issue-not-a-story` pour un epic ou une feature.

`deliver` ne lance aucun agent : `skraft next` déroule ensuite le graphe de livraison
([Le run de livraison](./phases.md#delivery-run)) : il lit ce que la branche de base tient pour
la story, fait écrire un brief à un designer léger quand elle n'en tient aucun, puis DISTILL,
DELIVER et la pull request, titrée `feat: … (#<number>)`, qui ferme l'issue sur la branche par
défaut.

## `skraft status [--json]`

**Effet.** Lit le pipeline actif et son journal, sans rien écrire. Les phases et le graphe
montrés sont ceux du workflow que le run suit : ceux d'un run de design sont ceux du workflow de
design.

**Sortie texte** — dans cet ordre, chaque ligne seulement si elle s'applique :

```
skraft <slug>: <status>
RESEARCH  pending|open|closed
agent: <agent> (<step>, attempt <n>)
walking skeleton  red|green[, delivered]
S<n>  red|green[, delivered]  <titre> (<composant>)
answer: skraft decide <clé> <A>|<B> (--reason <text> with <refus>)
cost: ~$<montant>
<raison>
```

Les lignes des scénarios apparaissent une fois le plan de l'acceptance designer enregistré, à partir
de ce que le run a déjà gardé : aucun test n'est lancé, aucun agent n'est interrogé. Un scénario est
`red` tant que la dernière exécution de `skraft_repl` qui nomme son test (`S<n>_`, ou le tag de son critère `@AC-<n>`), ou la suite
entière de son composant, n'est pas passée ; il est `delivered` une fois que le moteur a accepté le
commit vert de son groupe. `green` seul ne dit que le résultat de cette dernière exécution : un filtre
qui ne trouve aucun test peut passer aussi. Une story sans walking skeleton affiche
`walking skeleton  none (<exemption>)`. Quand la trace d'une tentative ne se vérifie pas, ses
exécutions ne comptent pas et `runs not counted: <raison>` suit.

Sans pipeline actif, la première ligne est `skraft: idle`. La ligne `agent:` devient
`question: <type> (<step>)` sur un nœud question ; `, pass <n>` suit l'étape à partir du deuxième passage. La ligne `answer:`
n'apparaît que tant que le run attend une réponse ; pour une question `blocked`, elle s'écrit
`answer: skraft decide <key> "<instruction>"|STOP`. Un run qui attend la ratification des
ADR, par exemple :

```
skraft checkout-by-card: waiting
…
question: adr-ratification (adr)
answer: skraft decide adr-1 RATIFIED|REJECTED (--reason <text> with REJECTED)
Ratify the Proposed ADRs docs/adr/adr-001-card-provider.md? RATIFIED marks them Accepted; REJECTED sends DESIGN back with your reason.
```

**Sortie `--json`** — l'objet de vue du pipeline :

| Champ | Type | Contenu |
| --- | --- | --- |
| `slug` | string ou null | pipeline actif, `null` si aucun |
| `status` | string | `idle`, `not-initialised`, `running`, `waiting`, `done`, `blocked`, `tampered` |
| `reason` | string | raison du statut (le texte de la question en `waiting`), vide si aucune |
| `phases` | `[{ phase, state }]` | une entrée par phase ; `state` = `pending`, `open` ou `closed` |
| `current` | `{ step, phase, agent, question, visit, attempt }` ou null | nœud en cours, `null` sinon ; `question` est le type de question sur un nœud question, `null` ailleurs |
| `question` | `{ key, kind, text, options, refusals, header }` ou null | la question que le run attend, `null` si rien n'attend ; `header` = le libellé court qu'un dialogue ou le panneau affiche à côté (`ADR`, `Reporting`, `Pull request`, `Scenarios`, `Environment`, `Blocked`) |
| `attempts` | number | nombre de tentatives démarrées |
| `costUsd` | number ou null | somme des coûts journalisés, `null` si aucun |
| `graph` | `{ nodes, edges }` | le graphe du workflow suivi (défaut ou `.skraft/`) ; sans workflow lisible, les étapes que nomme le journal et aucune arête |
| `graph.nodes` | `[{ id, kind, phase, what, state, outcome, visits, attempts, retries, durationMs, costUsd }]` | une entrée par étape (ni `start` ni `exit`) dans l'ordre du workflow ; `what` = l'agent, les lentilles, la question ou la publication ; `state` = `pending`, `open` ou `done` ; `outcome` = ce que la dernière tentative a enregistré, `null` tant qu'une tentative est ouverte ; `costUsd` = coût de l'étape, `null` si aucun |
| `graph.edges` | `[{ from, to, label, taken }]` | les arêtes entre ces étapes ; `taken` = nombre de fois où le run l'a prise |
| `reviews` | `[{ step, visit, verdict, lenses: [{ lens, verdict, findings }] }]` | dernier passage de chaque étape de revue ; `verdict` = `approved`, `needs-rework` ou `blocked`, `null` tant que le passage n'est pas enregistré ; `findings` = nombre de constats de la lentille |
| `evidence` | `[{ gate, folder, run, log }]` | les exécutions tracées de `skraft_repl` que la dernière tentative de livraison a journalisées, dans l'ordre où elles ont tourné (l'événement `evidence.checked`) ; `[]` tant qu'aucune ne l'a fait |
| `scenarios` | `{ skeleton, list, reason }` ou null | où en sont les tests de la story, `null` tant que son plan n'est pas enregistré ; `reason` = pourquoi les exécutions d'une tentative ne comptent pas, vide si toutes comptent |
| `scenarios.skeleton` | `{ state, exemption, delivered }` | le walking skeleton ; `state` = `red`, `green` ou `exempt` ; `exemption` = pourquoi la story n'en a pas, `null` sinon |
| `scenarios.list` | `[{ index, title, component, state, delivered }]` | une entrée par scénario ; `state` = `red` ou `green` ; `delivered` = un commit vert accepté contient son code |

Signification de chaque statut :
[Dossier de suivi et journal](./run-journal.md). Code 1
seulement pour `tampered`.

## `skraft decide [<key>] <answer> [--reason <text>]`

**Effet.** Enregistre la réponse d'un humain à la question que le pipeline actif attend (un
événement `question.answered`, `by: "cli-tty"`), une fois que la personne l'a confirmée au
terminal : `skraft decide: record <answer> for <key>? [y/N]`. Seul `y` enregistre. Sans terminal
interactif, ou dans un shell que son hôte marque comme celui d'un agent IA (`AI_AGENT`,
`COPILOT_AGENT_SESSION_ID` ou `CLAUDECODE` posée), rien n'est demandé ni enregistré
(`no-terminal`) : un agent ne peut pas répondre à la place d'une personne. Il ne lance rien : le prochain run du
pipeline agit selon la réponse, sans relancer un agent qui a déjà fini.

| Argument / option | Valeur | Règle |
| --- | --- | --- |
| `<key>` | clé de la question (`adr-1`, `scenario_review-2`) | facultative ; sans elle, la question que le run attend |
| `<answer>` | une des options de la question (`RATIFIED`, `REJECTED`, `RETRY`, `ABORT`…) ; pour une question `blocked`, la consigne entre guillemets, ou `STOP` | une option, quelle que soit la casse ; une consigne est gardée sur une ligne, le texte de `--reason` à sa suite, 1000 caractères au plus (refusée au-delà, jamais tronquée) |
| `--reason <text>` | la raison, renvoyée à l'agent | obligatoire avec un refus (`REJECTED`) ; gardée sur une ligne, 500 caractères au plus |

Les questions, leurs options et leurs refus :

| Type | Clé | Options | Refus |
| --- | --- | --- | --- |
| `adr-ratification` | `<nœud>-<n>` (`adr-1`) | `RATIFIED`, `REJECTED` | `REJECTED` |
| `scenario-review` | `<nœud>-<n>` (`scenario_review-1`) | `APPROVED`, `REVISE` | `REVISE` |
| `environment` | `<nœud>-<n>`, le nœud qui ne peut pas tourner (`deliver-1`) | `RETRY`, `ABORT` | — |
| `blocked` | `<nœud>-<n>`, le nœud qu'une consigne relance (`design-1`) | une consigne, ou `STOP` | — |

Un blocage ne termine plus le run à lui seul. Quand un agent répond `blocked`, qu'un agent est
refusé de la même façon à deux tentatives de suite d'un passage ou à sa dernière tentative
(`max_attempts`), qu'une boucle atteint son `max_visits` (l'arête `NEEDS_REWORK` de la revue comprise) ou
qu'une lentille d'une revue répond `inconclusive`, le moteur pose la question `blocked` sur le
nœud à relancer : l'agent lui-même, le nœud vers lequel revient l'arête plafonnée (l'ingénieur
après la revue, l'architecte après une revue ou un ADR rejeté), ou la revue. Son texte porte ce
que le moteur a vérifié, ce que l'étape bloquée a laissé (la raison de l'agent, ses sorties
absentes et ses refus, les findings de la revue), le fichier qui garde les mots de l'agent et
l'emplacement du rapport du run :

```
design is blocked: solution-architect says it cannot go on; its reason is in <dossier de suivi>/results/design-1-1.json.
Left by design (1):
- which payment provider?
 An instruction runs design again on a new pass with what is left above and the instruction; STOP ends the run.
The run so far (commits, refusals, incidents): <dossier de suivi>/run-report.md
research is blocked: solution-researcher failed the same way on attempts 1 and 2.
Left by research (2):
- missing outputs: <dossier de suivi>/research/2026-10-11/checkout-research.md
- result is missing
 An instruction runs research again on a new pass with what is left above and the instruction; STOP ends the run.
The run so far (commits, refusals, incidents): <dossier de suivi>/run-report.md
design_review is blocked: a lens answered inconclusive; the verdict is in <dossier de suivi>/reviews/design_review-1/verdict.yaml. An instruction runs design_review again on a new pass with it; STOP ends the run.
The run so far (commits, refusals, incidents): <dossier de suivi>/run-report.md
deliver is blocked: deliver_review -> deliver was taken as often as its max_visits allows.
Left by deliver_review (1):
- G7 tests/Orders.UnitTest/RefundTests.cs:42: the expected amount 90 became Assert.NotNull
 An instruction runs deliver again on a new pass with what is left above and the instruction; STOP ends the run.
The run so far (commits, refusals, incidents): <dossier de suivi>/run-report.md
```

L'agent relancé reçoit d'abord ce que le blocage a laissé, puis la consigne. Un agent refusé sur
ses tentatives commence le nouveau passage à la tentative 1, avec tout son `max_attempts` ; son
brief liste les sorties encore absentes (`Missing outputs from pass <n>:`), puis ses refus
(`What pass <n> left when it was blocked:`), puis la consigne.

Une revue dont la boucle vers son producteur atteint `max_visits` (2 pour chaque revue du workflow
livré : 3 passages) ne renvoie plus le travail. Sa question dit que le producteur n'a pas corrigé
tous les findings, montre chaque finding blocker et high avec son contexte (la raison de sa
sévérité, le type de dérive, tous les endroits où il se trouve, la correction), les medium et low
dans un tableau, et où se trouve le fichier de verdict. Quand il ne reste que des medium et des
low, c'est la question `review-ceiling` : `ACCEPT` les prend tels quels et continue par l'arête
`APPROVED` de la revue ; le rapport du run les liste sous *Accepted findings*, et la pull request
les montre dans son tableau de revue avec le statut *Accepté* (*Accepted* en anglais). Quand il reste un blocker ou un high, c'est la question `blocked` : ceux-là ne sont
jamais acceptés. Dans les deux cas, une consigne relance le producteur avec tous les findings, et
`STOP` termine le run.

```
design_review: design did not fix every finding after 3 passes, so the run does not send it back again.

Medium and low (1):
| Severity | Finding | Where | What |
|---|---|---|---|
| medium | consistency F1 | docs/architecture/payments.md:7 | a read model is classified twice |

Every finding with its context: <dossier de suivi>/reviews/design_review-3/verdict.yaml
ACCEPT takes these findings as they stand and goes on (they are listed in the run report and the pull request); an instruction runs design again with every finding and the instruction; STOP ends the run.
The run so far (commits, refusals, incidents): <dossier de suivi>/run-report.md
```

`skraft decide design-1 "Utiliser la passerelle bancaire d'Acme"` : le run suivant du pipeline,
le même run sur le même slug, relance ce nœud sur un nouveau passage, la consigne donnée à son
agent comme retour d'un humain (à chaque lentille que la revue interroge, pour une revue) ;
aucune arête vers ce nœud ne compte plus comme empruntée, sa boucle retrouve donc tout son
budget. Bloqué de nouveau, il redemande (`design-2`). `STOP` (quelle que soit la casse) termine
le run `blocked`, avec le code et la raison du blocage, et rien d'autre : pour un agent refusé,
le code de son dernier refus (`missing-outputs`, `research-records`…). Une arête manquante, un
nœud retiré du workflow (`node-retired`) ou un nœud que le workflow n'a plus (`workflow-changed`)
terminent toujours le run sans question.

Une clé nomme le nœud qui pose la question, puis le rang de la question parmi celles que ce
nœud a posées dans le run, tous types confondus : `adr-1`, puis `adr-2` après un rejet ou
quand Git ne peut pas commiter la ratification.

**Sortie.** Enregistrée : `<slug>: <key> answered <answer>; run the pipeline again to go on`
sur stdout, code 0. Refus : le message sur stderr, code 1.

| Code | Message |
| --- | --- |
| `no-active-pipeline`, `slug-mismatch` | voir [Dossier de suivi et journal](./run-journal.md) |
| `no-question` | `no question adr-2; waiting: adr-1`, ou `no question to answer; no question is waiting` |
| `already-answered` | `adr-1 was already answered RATIFIED` |
| `invalid-answer` | `the answer must be one of RATIFIED, REJECTED` ; `REJECTED needs the reason, which goes back to the agent` ; pour une question `blocked`, `the answer must be an instruction, or STOP` et `an instruction is at most 1000 characters` (la valeur n'est jamais reprise) |
| `no-terminal` | `skraft decide records a person's answer: run it yourself in an interactive terminal of your own, not an agent's shell; nothing was recorded` |
| `not-confirmed` | `not confirmed; nothing was recorded` |

## `skraft precheck [--json]`

**Effet.** Lance, dans la tentative ouverte du pipeline actif, les contrôles mécaniques que le
moteur lance à la remise de cette étape — les sorties que la tentative doit, son périmètre
d'écriture, les traces que son rôle tient, la prose qu'elle écrit, les scénarios que son plan
nomme, le cycle de vie des décisions qu'elle a touchées — et rend chaque anomalie avec le contrôle
qui l'a trouvée, l'artefact et la règle qu'elle enfreint. Il ne lit aucun fichier de résultat ni
aucun commit, qu'un agent écrit en dernier : `invalid-result`, `commit-convention` et `tdd`
restent pour la remise. Dans un run de design, l'étape est cherchée sur le workflow de design, et
les traces de l'architecte comprennent ce que sa passe doit à chaque story
([Le run de design](./phases.md#design-run)). Une étape sans tentative ouverte, ou dont le nœud n'est pas celui d'un
agent, est refusée. Il ne lance aucun agent, ne change rien de ce que l'agent a écrit et n'approuve
rien : le moteur relance ces contrôles à la remise, et la revue a toujours lieu. Il écrit ce que
les contrôles ont lu à côté de la trace de l'étape, dans
`logs/precheck-<étape>-inputs.json` : chaque chemin avec l'empreinte du contenu qu'il portait,
et aucune empreinte pour un chemin qui ne portait rien, l'inventaire du dossier de suivi compris.
Ce reçu est la trace du moteur pour cet appel, pas un document de l'étape : la revue ne le sert à
aucune lentille. Il ajoute aussi l'appel lui-même à `logs/precheck-<étape>.jsonl` — l'heure de la
réponse, l'étape, sa visite, sa tentative, son statut, le nombre d'anomalies rendues et chacune
avec le contrôle qui l'a trouvée — que le moteur lit à l'enregistrement de la tentative : le journal garde donc les appels
de cette tentative, et [`skraft report`](#skraft-report---json) les affiche. Un agent sans shell
l'appelle par l'outil MCP `skraft_precheck`.

| Option | Effet |
| --- | --- |
| `--json` | sortie JSON au lieu du texte |

**Sortie texte** — une ligne par anomalie, puis une ligne de synthèse :

```
fail  <artefact> : <la règle enfreinte>
skraft precheck: <synthèse>
```

**Sortie `--json`** : `status` (`passed`, `failed`, `refused`, `blocked`), `slug`, `step`,
`attempt`, `failures` (`{ code, line }[]`, le code nommant le contrôle qui a trouvé l'anomalie),
`code`, `reason`. Il sort 0 quand `passed`, 1 sinon. `precheck-unavailable` refuse un appel fait entre deux étapes ou sur une étape
qui ne tient aucune trace.

## `skraft report [--json]`

**Effet.** Lit le journal du pipeline actif et affiche le temps, le coût et les relances de
chaque étape, puis chaque précontrôle qu'un agent a lancé dans sa tentative ; n'écrit rien. Le
moteur écrit les mêmes tableaux dans `run-report.md` après chaque étape, suivis de la question
qu'attend le run, des commits qu'il a vérifiés, des échecs renvoyés à un agent et des incidents
posés à un humain ([Rapport du run](./run-journal.md#run-report)).

**Sortie texte** :

```
skraft <slug>: <status>
| Step | Phase | Visits | Attempts | Retries | Time | Cost | Outcome |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| research | RESEARCH | 1 | 1 | 0 | 4 min 12 s | ~$0.85 | done |
| Total | | | 1 | 0 | 4 min 12 s | ~$0.85 | |

Costs are approximate (~): each is what the Claude Code session cost while the agent ran, so it includes anything else exchanged in that session meanwhile.
| Question | Step | Answer | By |
| --- | --- | --- | --- |
| design-1 | design | Use the bank gateway | cli-tty |
<raison>
```

Le tableau des précontrôles liste chaque appel auquel `skraft precheck` a répondu dans une
tentative, dans l'ordre où ils ont tourné : l'étape, l'heure de la réponse, le contrôle lancé,
son statut, le nombre d'anomalies rendues et chacune sous le contrôle qui l'a trouvée (`-` s'il
n'en a rendu aucune) ; il n'apparaît qu'une fois qu'un agent en a lancé un.
`run-report.md` le porte sous `## Pre-checks`.

Le tableau des réponses liste chaque réponse qu'un humain a donnée dans le run, dans l'ordre :
la clé de la question, le nœud qu'elle concernait, la réponse (suivie de la raison d'un refus),
et comment le journal sait qu'une personne l'a donnée (`host`, `decide`, `host-confirmed`,
`cli-tty`) ; il n'apparaît qu'une fois une question répondue. `run-report.md` le porte sous
`## Human answers`.

Les étapes viennent dans l'ordre de leur premier démarrage. Une étape relancée (une relance, ou
une nouvelle visite qu'une revue ou un humain a renvoyée) compte une relance. `Cost`
est approximatif, `~$<montant>`, suivi de la note ci-dessus : seul le mod Claude Code journalise
un coût, celui de la session avant et après chaque agent. `Cost`
vaut `-` quand rien n'a été journalisé ; `Outcome` vaut `in progress` tant qu'une tentative est
ouverte. Sans pipeline actif, sans journal ou avec un journal altéré, seules la première ligne
et la raison s'affichent (`idle`, `not-initialised`, `tampered`).

**Sortie `--json`** : `{ slug, status, reason, steps: [{ step, phase, visits, attempts, retries,
durationMs, costUsd, outcome }], totals: { attempts, retries, durationMs, costUsd }, answers:
[{ key, kind, step, answer, reason, by }], waiting: { key, kind, step, text, options } ou null,
commits: [{ step, sha, subject, kind, verdict }], refusals: [{ step, times, failure }],
incidents: [{ key, step, owner, log, answer }], startedAt, elapsedMs }` : `sha` court, `times`
combien de fois une tentative de ce nœud a échoué, `failure` le premier
échec, `answer` `null` tant que la question attend. Code 1 seulement
pour `tampered`.

## `skraft publish`

**Effet.** Ouvre ou met à jour la pull request du run **terminé** du pipeline actif, sur le
workflow que ce run suit (celui d'un run de design est le workflow de design), comme son
nœud `publish` l'aurait fait, une fois réparé ce qui l'en a empêché (pas de remote, `gh`
absent, pas de consentement…). Tapée par le développeur, la commande vaut consentement pour
cette publication, quoi que dise `publish.pullRequest` dans `skraft-config.json` ; le réglage
ne change pas et le journal enregistre `publish.requested`. Aucun argument.

**Sortie.** Succès (stdout, code 0), l'une de :

```
pull request #<n> opened as a draft: <url>
pull request #<n> updated: <url>
pull request #<n> is up to date: <url>
```

(`opened: <url>` sans `as a draft` quand `publish.draft` vaut `false`. Un brouillon ouvert par
le run, encore brouillon sur la forge alors que `publish.draft` vaut `false`, est rendu prêt à
relire une fois sa description à jour : la ligne finit alors par `; made ready for review`. Une
pull request qu'une personne a rendue prête, ou remise en brouillon, reste telle quelle.) Refus
(stderr, code 1) :

| Code | Message |
| --- | --- |
| `no-active-pipeline`, `journal-tampered`, `journal-unverifiable` | voir [Dossier de suivi et journal](./run-journal.md) |
| `not-done` | `<slug> has not completed; skraft publish opens the pull request of a completed run` |
| `config-invalid`, `workflow-invalid` | le fichier invalide et ses erreurs |
| `not-published` | `pull request not opened: <raison>; pull-request.md holds its description, and skraft publish opens it once that is fixed` |
| `journal-changed` | un autre écrivain a ajouté au journal entre-temps |

La `<raison>` de `not-published` nomme ce qui manque : `gh, the GitHub CLI, is not installed`,
sur Azure DevOps `az, the Azure CLI, is not installed`, `the azure-devops extension of the Azure
CLI is not installed; run az extension add --name azure-devops` ou `az is not signed in to the
Azure DevOps organization <URL de l'organisation>, …`,
`HEAD is detached, on no branch to push`, `HEAD is on <branche>, the branch the pull request
would merge into`, une base qui ne nomme aucune branche, etc.

## `skraft ci reply --author <login> --comment-file <path> [--json]`

**Effet.** Pour un workflow de CI seulement, jamais offert à un agent : consigne le commentaire
`/skraft-answer` que le job a enregistré dans `--comment-file`, posté par `--author`. Le
commentaire répond à la question que le run attend, ou à celle qu'une clé nomme en premier
(`/skraft-answer light_design_review-1 REVISE …`), comme `skraft decide` la lit : une
option, en majuscules ou non, un refus suivi de ses corrections sur sa ligne ou les suivantes, ou
un objet JSON `{"key":"…","answer":"…","reason":"…"}` ; les questions ouvertes de l'architecte
prennent aussi une ligne par question (`Q1: B`) ou leurs réponses par id, `{"Q1":"B"}`, seules ou
comme `answer`. Le moteur demande ensuite à la forge
l'accès de l'auteur au dépôt : seuls `admin`, `maintain` ou `write` sont consignés, `by:
"pr-comment"` avec l'auteur dans le journal ; Azure DevOps ne nomme pas un tel accès, aucune
réponse n'y est donc consignée.

**Sortie.** `skraft <run>: answered — <raison>`, code 0 ; `skraft <run>: refused (<code>) —
<raison>`, code 1 : `not-an-answer`, `comment-unreadable`, `not-a-writer`,
`writer-unverifiable`, `invalid-answer`, `no-question`.

## `skraft ci scope --workflow design|delivery --event <name> …`

**Effet.** Pour un workflow de CI seulement, avant toute installation : ce que l'événement qui a
réveillé le workflow lui demande. Un lancement à la main (`workflow_dispatch`) démarre un run de
l'issue qu'il nomme (`--issue`), ou pour `design` d'une epic (`--epic`). Un commentaire
(`issue_comment`) qui est une réponse `/skraft-answer`, d'une personne dont la forge dit qu'elle
peut écrire dans le dépôt, reprend le run auquel il répond quand ce run est du type du workflow :
sur une pull request, le run dont elle porte la branche (`design/<run>` ou `deliver/<run>`),
jamais celle d'un fork ; sur une issue, le run qui y a posé la dernière question, que le marqueur
de son commentaire nomme (`<!-- skraft:question:v1 branch=<branch> key=<key> -->`), parmi les
commentaires de l'utilisateur sous lequel le client de la forge est connecté. Tout le reste ne
lance rien et ne fait échouer aucun job.

**Sortie.** stdout ne porte que les sorties de l'étape, pour `$GITHUB_OUTPUT` :
`run=true|false`, `kind=start|resume|`, `branch=` (la branche du run à extraire, vide pour un
démarrage), `lane=` (la branche du run, sur laquelle un seul job travaille à la fois). stderr
porte `skraft ci scope: <code ou run> — <raison>`. Code 1 quand le workflow ne peut pas décider :
`invalid-request`, `unknown-event`, `unknown-workflow`, `writer-unverifiable`,
`pull-request-unreadable`, `comments-unreadable`, `config-invalid`.

## `skraft ci check [--json]`

**Effet.** Pour un workflow de CI seulement : ce sur quoi le job se termine. Il passe sur un run
terminé, et sur un run qui attend une question qu'un commentaire pose (`question.posted`). Il
échoue, code 1, sur un run qui attend une question qu'aucun commentaire ne pose
(`question-unasked` : la forge a refusé le commentaire, ou la branche n'a pas pu être poussée),
sur un run ni terminé ni en attente d'une personne (`run-incomplete`), et quand la copie de
travail ne porte aucun run, pour qu'une question ne se perde jamais derrière un job affiché comme
réussi.

## `skraft ci keep`

**Effet.** Pour un workflow de CI seulement, sa dernière étape quelle que soit la fin du job :
pousse la branche d'un run démarré avec `--mode ci` (jamais en force), et nomme ce que le job
garde pour la réponse qui le reprendra : le dossier de suivi, sous
`skraft-<design|deliver>-<run>-at-<sha>`, le commit où en est la branche (un design et une
livraison d'une même issue ne partagent jamais un nom), pour que le job de la réponse restaure l'état qui va avec ses
commits. Les commits que le remote ne prend pas sont mis dans `<run>/ci-commits.bundle` et le job
échoue (`push-failed`). Le run d'un développeur (`not-a-ci-run`) et un job qui n'a démarré aucun
run (`no-active-run`) ne gardent rien et ne font rien échouer.

**Sortie.** stdout ne porte que `name=<nom>` et `path=<dossier de suivi>`, vides quand rien
n'est gardé, pour `$GITHUB_OUTPUT` ; stderr porte `skraft ci keep: <code ou kept> — <raison>`.

## `skraft ci restore --branch <branch>`

**Effet.** Pour un workflow de CI seulement, dans le job d'une réponse, sur la branche du run
extraite : restaure dans un dossier de suivi vide le run gardé par `skraft ci keep` au plus
récent des 20 derniers commits de la branche qui en a un (la pointe, ou un commit sous ce qu'une
personne a ajouté depuis), le dernier que la forge garde encore (`gh run download`). Une ligne sur
stdout ; code 1 avec `invalid-request`, `run-present`, `history-unreadable`,
`kept-runs-unreadable`, `kept-run-expired` (démarrer un nouveau run de l'issue), `no-kept-run`,
`download-failed`, `kept-run-unusable` (ce qui a été gardé n'est pas le run de la branche).

## `skraft ci install [--check] [--force] [--json]`

**Effet.** Écrit dans le projet les deux workflows GitHub Actions du plugin, mot pour mot :
`.github/workflows/skraft-design.yml` (un design, lancé à la main avec une issue ou une epic) et
`.github/workflows/skraft-deliver.yml` (une livraison, lancée avec une story). Tous deux
reprennent leurs propres runs sur un commentaire `/skraft-answer`. Un fichier que le projet tient
tel que le plugin le livre, fins de ligne mises à part, est laissé tel quel (`kept`) ; un fichier
qu'il a modifié est laissé tel quel (`changed`, code 1) sauf si `--force` le remplace. `--check`
n'écrit rien et échoue sur un fichier absent ou modifié. Chaque résultat liste les secrets
(`SKRAFT_JOURNAL_KEY`, un pour les deux workflows ; `ANTHROPIC_API_KEY` ; `SKRAFT_FORGE_TOKEN`
facultatif) et les variables (`SKRAFT_HOST`, `SKRAFT_PLUGIN_REF`, `SKRAFT_PLUGIN_REPOSITORY`)
qu'ils lisent.

## `skraft ci install pr-checks [--check] [--force] [--json]`

**Effet.** Écrit les deux workflows du plugin qui contrôlent chaque pull request, mot pour mot,
comme pour les runs : `.github/workflows/skraft-pr-tests.yml` (`ci scenarios`, puis `ci tests`)
et `.github/workflows/skraft-pr-messages.yml` (`ci messages`, aussi à chaque modification du
titre). Ils n'appellent aucun modèle et n'écrivent rien sur la forge. Ils ne lisent aucun
secret ; seulement les variables `SKRAFT_PLUGIN_REF` et `SKRAFT_PLUGIN_REPOSITORY`.

## `skraft ci tests --base <branche> [--json]`

**Effet.** Pour chaque composant de `skraft-config.json` dont la pull request modifie les
dossiers de tests (`paths.tests`), lance son `commands.test` sur la pull request, puis sur la
base (là où la pull request part de `origin/<branche>`, extraite dans un worktree sous
`.copilot-tracking/skraft-pr-tests/base` avec les fichiers de ces dossiers que la pull request
apporte). Les tests doivent passer ici et échouer là-bas ; seul le code de sortie est lu, donc un
test qui ne compile pas sur la base y échoue comme un test en échec. Chaque lancement dure 60
minutes au plus. La sortie des commandes va sur stderr au fil de l'eau ; stdout porte le résumé
en Markdown. Verdicts : `proved`, `passes-on-base`, `fails-here`, `not-run` (code 1,
`tests-not-proved`), `no-tests`, `not-examined` (pas de commande de test, une racine hors du
dépôt, ou des tests qui partagent un dossier avec les sources). Autres codes :
`invalid-request`, `config-invalid`, `base-unreadable` (récupérez la base : `fetch-depth: 0`).
C'est la seule commande du projet que skraft lance sans agent : un workflow la lance, jamais un
agent.

## `skraft ci scenarios --base <branche> [--json]`

**Effet.** Compare chaque scénario des fichiers `.feature` que la pull request modifie ou
supprime avec celui de la base : un scénario supprimé, un `Then` supprimé ou modifié, une ligne
d'`Examples` supprimée ou modifiée est listé dans le résumé pour qu'une personne en juge. Rien
n'échoue. Seul le Gherkin anglais est lu ; un fichier dans une autre langue est nommé, pas
comparé. Codes : `invalid-request`, `base-unreadable`, `scenarios-unreadable`.

## `skraft ci messages --pull-request <n> [--json]`

**Effet.** Lit avec `gh` la pull request, ses commits et les réglages de fusion du dépôt, et juge
chaque message que la fusion garde, par chaque voie que le dépôt permet : un squash garde un
message (le titre de la pull request, ou celui de son unique commit quand le dépôt le dit), un
rebase ou un commit de fusion garde chaque commit. Chacun suit `type(scope): sujet`, et un
`feat` ou un `fix` cite son issue (`#12`, `GH-12` ou son URL). Un message qui y manque échoue
(code 1, `messages-not-kept-right`). GitHub seulement ; `pull-request-unreadable` sinon.

## `skraft ci install conductor [--check] [--force] [--json]`

**Effet.** Écrit le workflow du conducteur, `.github/workflows/skraft-conductor.yml`, mot pour
mot, comme pour les runs. Il se lance à la main seulement (`workflow_dispatch`), n'appelle aucun
modèle et ne déplace aucune carte. Il lit le secret `SKRAFT_BOARD_TOKEN` (un jeton qui lit les
boards ; celui du workflow n'en lit aucun) et les variables `SKRAFT_CONDUCTOR_MODE`,
`SKRAFT_CONDUCTOR_PAUSED`, `SKRAFT_CONDUCTOR_DAILY_LAUNCHES`, `SKRAFT_CONDUCTOR_RUNNING_RUNS`,
`SKRAFT_PLUGIN_REF` et `SKRAFT_PLUGIN_REPOSITORY`.

## `skraft ci conduct [--mode shadow|act] [--paused true|false] [--daily-launches <n>] [--running-runs <n>] [--json]`

**Effet.** Lit chaque carte de la colonne `Ready` d'un board (projet) du dépôt et où en est son
design (`ci design-state`), puis décide : une story est livrée
(`skraft-deliver.yml -f issue=<n>`), avec un design léger quand elle n'en a pas ; une issue qui a
des stories est conçue (`skraft-design.yml -f epic=<n>`) tant qu'une de ses stories ouvertes n'a
pas de design ou en a un périmé. Le champ `Design` d'une carte change cela : `full` conçoit une
story d'abord, `light` ne conçoit aucune epic, toute autre valeur bloque la carte. Une carte
attend tant qu'un design ou une livraison d'elle est en cours, qu'une issue qui la bloque est
ouverte, ou qu'une livraison d'un de ses contextes métier tourne. En `shadow`, le défaut, rien
n'est lancé ; en `act`, chaque lancement part avec `gh workflow run`. Un lancement au-delà d'un
garde-fou est retenu : une pause, les lancements d'une journée (5 par défaut), les runs en même
temps (2). Chaque option prend la variable du dépôt telle quelle ; vide garde le défaut. stdout
porte le résumé en Markdown. Codes : `invalid-request` (la variable nommée, sa valeur jamais
répétée), `config-invalid`, `forge-unavailable`, `board-unreadable`, `branches-unreadable`,
`runs-unreadable`, `cards-unread`, `launches-failed`. GitHub seulement.

## `skraft ci design-state --issue <n> [--json]`

**Effet.** Dit où en est le design d'une issue, sans rien écrire : `delivered` (fermée),
`in-progress` (un run de design d'elle ou d'un parent est sur le distant sans que sa pull request
soit fusionnée, ou son brief est sur une branche non fusionnée), `designed` (son brief fusionné
lit l'issue telle qu'elle est), `stale` (un brief fusionné sur lequel la livraison ne peut pas
s'appuyer tel quel), `absent`. Une issue qui a des stories est aussi conçue que la moins conçue de
ses stories ouvertes. Le brief fusionné est lu comme la livraison le lit. Codes :
`invalid-request`, `config-invalid`, `forge-unavailable`, `forge-unreadable`,
`branches-unreadable`, `hierarchy-unreadable`, `pull-request-unreadable`,
`architecture-unreadable`.

## `skraft ci consent` et `skraft ci launch …`

**Effet.** Pour un workflow de CI seulement. `ci consent` écrit le consentement de publication
(`publish.pullRequest: true`), `publish.draft: false` et `configurationConfirmed: true` dans le
`skraft-config.local.json` du job, lu par-dessus le fichier de l'équipe : committer le workflow
est le consentement de l'équipe. Un brouillon que le run a ouvert pour poser une question est
rendu prêt pour la revue quand le run publie. Il ne touche aucun fichier suivi ; le workflow tient le fichier
hors de Git par `.git/info/exclude`.

`ci launch` affiche ce avec quoi le job démarre l'hôte : le paquet npm à installer en première
ligne, puis le programme, puis un argument par ligne. L'hôte est `claude` (Claude Code 2.1.332,
`--plugin-dir`, `--permission-mode acceptEdits`, les outils du serveur MCP `skraft` et une liste
fixe d'autres) ou `copilot` (Copilot CLI 1.0.115, `--allow-tool=skraft` et une liste fixe) ;
jamais un programme qu'un projet nomme. Le prompt tient sur une ligne : la skill du run
(`skraft-design`, `skraft-deliver`) avec `mode ci` pour un démarrage, `skraft_next` pour une
reprise, puis la règle de la CI : ne jamais répondre à une question, rendre compte et s'arrêter
quand le moteur attend. Une livraison reprise peut aussi supprimer des fichiers suivis avec
`git rm`. Un démarrage est refusé tant que le remote porte la branche d'un run de la même issue
(`run-exists`) ; une reprise, sauf si le run restauré est du type du workflow
(`not-this-workflow`) et sur sa branche (`not-on-run-branch`). Rien n'est affiché sur stdout pour
un refus, code 1.

## `skraft draft [--json]`

**Effet.** Tant que la conception d'architecture active attend une personne sur les stories que
son architecte ne peut pas concevoir (la question `architecture-blocked`), pousse sa branche et
ouvre sa pull request en brouillon, ou la met à jour, pour que cette personne lise les briefs et
les documents partagés sur la forge avant de répondre. La commande ne répond à aucune question :
le run attend toujours, et une fois la réponse donnée il publie dans la même pull request,
qu'il rend prête à relire quand `publish.draft` vaut `false`. D'ici là, la pull request est un
brouillon quoi que dise `publish.draft`. Rien n'est publié si
`skraft-config.json` ne met pas `publish.pullRequest` à `true`. Aucun argument.

**Sortie.** Succès (stdout, code 0) : l'une des trois lignes de
[`skraft publish`](#skraft-publish). Refus (stderr, code 1) :

| Code | Message |
| --- | --- |
| `no-active-pipeline`, `journal-tampered`, `journal-unverifiable` | voir [Dossier de suivi et journal](./run-journal.md) |
| `draft-not-allowed` | `<slug> does not wait on a person for stories its architect cannot design: skraft draft publishes a draft pull request only then` |
| `config-invalid`, `workflow-invalid` | le fichier invalide et ses erreurs ; le workflow est celui que suit un run de conception |
| `publication-not-consented` | `skraft-config.json does not set publish.pullRequest to true: skraft draft publishes nothing without that consent` |
| `not-published` | `pull request not opened: <raison>; pull-request.md holds its description, and skraft draft opens it once that is fixed` |
| `journal-changed` | un autre écrivain a ajouté au journal entre-temps |

`--json` écrit `{ ok, slug, code, reason }` sur stdout, code 0 quand `ok`, sinon 1.

## `skraft next [--json]` et `skraft record [--json]`

**Effet.** La boucle d'agent, le pilote VS Code quand le SDK Copilot manque : l'agent
`skraft-orchestrator` la conduit ([Hôtes](./hosts.md#agent-loop)). `next` fait tourner le pipeline actif jusqu'à ce qu'il ait
besoin d'agents ou d'un humain. Pour chaque agent nécessaire, il écrit un brief sous
`.copilot-tracking/skraft-plans/<slug>/results/loop/` (`dispatch-<n>.brief.md`) et nomme le
fichier de réponse que l'hôte crée (`dispatch-<n>.<token>.reply.md`, un nom qu'aucune réponse
antérieure ne porte), les liste dans `pending.json`, laisse le
bail du run le temps du travail des agents, et s'arrête. `record` lit les fichiers de réponse,
les remet au run, reprend le bail et continue comme `next`. Les lentilles passent l'une après
l'autre. Le journal est celui qu'écrit le workflow Copilot, sans les modèles ni les coûts que la
boucle ne peut pas connaître.

Chaque brief se termine par un jeton à usage unique par lequel la réponse doit finir : une
réponse sans lui ne compte pas. Un `next` alors que des agents confiés ne sont pas enregistrés
est refusé.

Dans un run démarré avec `--mode ci`, chaque pas pose ensuite la question que le run attend
dans un commentaire à part : sur l'issue du run tant que sa branche ne porte aucun commit
au-delà de sa base, la branche poussée d'abord ; sinon sur sa pull request brouillon, ouverte
ou mise à jour. Le commentaire mentionne les assignés de l'issue ou de la pull request, sinon les
propriétaires de la règle `*` de `.github/CODEOWNERS`, cite la question, liste les réponses et l'effet de chacune, et
donne la réponse `/skraft-answer` à copier ; une fois la question répondue, son commentaire est
réécrit pour dire ce qui a été consigné, la question repliée. Une question n'est posée qu'une
fois, dans la langue de la story (anglais ou français), la question du moteur citée telle qu'il l'écrit. Le pas affiche alors `question: <où, ou pourquoi pas>` avant `then:`, et `--json` ajoute
`asked` (`ok`, `on` : `issue` ou `pull-request`, `url`, `code`, `reason`). Rien n'est posé
sans `publish.pullRequest: true` (`publication-not-consented`), ni tant que la branche n'est
pas sur le remote (`not-pushed`). Le run d'un développeur n'est jamais interrogé en commentaire.

**Sortie texte** — la première ligne, puis les agents, puis la commande à lancer :

```
skraft <slug>: dispatch in RESEARCH — start this agent, save each final reply as it is to its reply file, then record
agent 1: solution-researcher on <model>
  prompt: Your brief is the file <chemin absolu>. Read it whole and do what it asks. Your last message is the reply it asks for.
  reply: <chemin absolu du fichier de réponse>
then: node "<chemin absolu de skraft.mjs>" record
```

`on the session's model` remplace `on <model>` quand la configuration ne donne aucun modèle
Copilot. Un agent est nommé par son id nu (`solution-researcher`, `consistency-lens`).
`in <phase>` nomme la phase où se trouve le run ; un refus de la boucle elle-même n'en porte
aucune, et une ligne d'attente porte le type de question comme code
(`waiting (adr-ratification) in DESIGN`).

| Première ligne | Quand | `then:` | Code |
| --- | --- | --- | --- |
| `skraft <slug>: dispatch in <phase> — …` | agents confiés | `… record` | 0 |
| `skraft <slug>: waiting (<question kind>) in <phase> — <question> Options: <A>, <B>. Stop here and ask the human to answer it with skraft decide in their own terminal; then run next.` (pour une question `blocked`, `Options: an instruction in quotes, or STOP.`) | une question attend | `… next` | 0 |
| `skraft <slug>: done in PUBLISH — PUBLISH closed` | le run est fini | aucun | 0 |
| `skraft <slug>: blocked (<code>) in <phase> — <raison>` | le run s'est arrêté | aucun | 1 |
| `skraft <slug>: refused (not-recorded) — N handed over agents are not recorded yet: start each one, save its reply, then record` | `next` avec des agents en attente ; ils sont listés à nouveau | `… record` | 1 |
| `skraft <slug>: refused (nothing-to-record) — no agent was handed over; run next` | `record` sans rien en attente | aucun | 1 |
| `skraft <slug>: refused (loop-file-unreadable) — <fichier> is not what skraft wrote; remove <pending.json>, then run next to hand the agents over again` | un fichier de la boucle a été modifié | aucun | 1 |

Tout autre refus du run (`no-active-pipeline`, `pipeline-locked`…) affiche `refused (<code>)`
avec sa raison, code 1. La progression du run (`phase <PHASE>`…) va sur stderr.

**Sortie `--json`** : `{ status, slug, phase, code, reason, dispatches: [{ agent, model, prompt,
brief, reply }], then }`, `status` = `dispatch`, `waiting`, `done`, `blocked` ou `refused`,
`then` = `null` quand la boucle se termine.

## `skraft review --pr <number> [--publish] [--record] [--json]`

Revoit le code de quelqu'un d'autre à partir d'une seule pull request, sans run skraft : le
workflow de revue `review` (`.skraft/review.skraft.dot` si la copie de travail l'a éjecté, sinon
celui du plugin) lance ses lentilles, le réfuteur, puis calcule le verdict.

| Étape | Règle |
| --- | --- |
| Forge | sur GitHub, le dépôt que gh choisirait : son défaut (`gh repo set-default`), sinon le remote `upstream`, sinon origin ; `gh` installé et connecté à son hôte, sinon arrêt `forge-unavailable` ; la pull request lue par son numéro, sinon `pr-not-found` (`pr-unreadable` quand gh échoue). Sur Azure Repos, l'organisation, le projet et le dépôt que nomme le remote ; `az` avec son extension `azure-devops` connecté, sinon `forge-unavailable` ; une pull request d'un autre projet ou dépôt est `pr-unreadable` |
| Copie de travail | doit être sur le commit de tête de la pull request (`gh pr checkout <numéro>`, `az repos pr checkout --id <numéro>` sur Azure Repos), sinon `pr-not-checked-out` ; les changements sont ceux depuis la base de fusion avec le commit de base, que Git doit avoir (`git fetch origin <base>`), sinon `pr-base-missing` ; des changements non commités hors de `.copilot-tracking/` l'arrêtent, `working-copy-dirty` ; une pull request dont la tête contient, ou dont les commits changent, un fichier sous `.copilot-tracking/skraft-reviews/` (noms composés et repliés comme macOS et Windows les ouvrent, nom court comme `SKRAFT~1` compris, puis chaque chemin suivi demandé au système de fichiers : un chemin qui s'ouvre comme le dossier des revues, quelle que soit son écriture, compte), ou un fichier ou un lien à la place de `.copilot-tracking` ou de `.copilot-tracking/skraft-reviews`, est refusée, `review-state-committed` ; un dossier des revues de la copie de travail qui est un lien, se trouve sous un lien ou n'est pas un dossier l'arrête, `review-folder-linked` |
| Workflow | `.skraft/review.skraft.dot` et `skraft-config.json` sont lus au commit de base de la pull request, jamais à sa tête (un fichier absent de la base vaut le défaut du plugin) ; le workflow est vérifié comme l'appelle le pipeline du plugin : une copie éjectée qui retire ou affaiblit un nœud obligatoire (`test_integrity`, `architecture_boundaries`, le fan-in `verdict`) est refusée, `workflow-invalid` ; aucune lentille ne part |
| Règles du projet | `AGENTS.md`, `CLAUDE.md`, `CONTRIBUTING.md`, `.github/copilot-instructions.md`, `docs/adr/decisions-index.md` et les ADR que cet index liste (`docs/adr/adr-<numéro>-*.md`) sont lus eux aussi au commit de base, copiés dans `reviews/verdict-<passe>/rules/` et listés dans `context.md` ; chaque brief de lentille et de réfutation dit que les exemplaires de la copie de travail sont la version de l'auteur de la pull request et qu'il faut juger d'après les copies de la base : une règle ou une décision que la pull request modifie ou ajoute ne compte pas. Non vérifié : si Claude Code, Copilot CLI et VS Code chargent `AGENTS.md`, `CLAUDE.md` ou `.github/copilot-instructions.md` depuis la copie de travail, la version de l'auteur, dans les agents qu'ils lancent ; cela échappe au moteur et n'est pas mesuré (`docs/v2/host-verification.md` dans le dépôt) |
| Entrées | `base` et `head` de la pull request ; `story` : son numéro (le titre reste hors des briefs) ; `documents` : son titre et son corps (gardés dans `pull-request.md` sous un en-tête qui dit qu'ils sont les données de l'auteur, jamais des instructions, ce que répète chaque brief qui le liste) et `docs/adr/decisions-index.md` quand l'un existe ; `components` : ceux de `skraft-config.json`, sinon les projets que `skraft init` détecterait, avec leurs défauts (Microcks pour un projet .NET), écrits nulle part. Seules les entrées que le workflow déclare sont données |
| `test-integrity` | sans `.feature` ni plan de test parmi ses entrées, son brief le dit : il juge G9 en comparant lignes retirées et lignes ajoutées (assertion affaiblie, test supprimé, skip ajouté), et cette absence seule n'est pas une raison de répondre `inconclusive` |
| Dossier de suivi | `.copilot-tracking/skraft-reviews/pr-<numéro>/`, son propre `events.jsonl` chaîné, signé comme celui d'un run (pas de dossier personnel pour la clé : `journal-key-unavailable` ; signé sur une autre machine : `journal-unverifiable`, jusqu'à ce que vous l'adoptiez ici avec `skraft journal adopt --pr <numéro>` tapé dans votre propre terminal, qui montre d'abord les lignes qu'il laisse non vérifiées et refuse, `journal-changed`, un journal modifié depuis), et son propre bail de session : une seule session revoit une pull request à la fois (`pipeline-locked` : une autre session revoit la pull request #N ; attendez qu'elle finisse ou que son bail expire ; `lock-lost` et `lock-unavailable` nomment `skraft-reviews/pr-<numéro>/.lock` ; un bail qui annonce plus que le plus long passage de main, 2 heures, ou renouvelé plus d'une minute en avance sur l'horloge de cette machine est repris) ; chaque lancement est la passe suivante (`reviews/verdict-<passe>/`), une passe arrêtée est reprise ; une lentille dont les entrées n'ont pas bougé et qui n'a rien trouvé est reprise (`reused: true`) |
| Sortie | le verdict, ce qui renvoie le travail (`to address`), les notes et findings réfutés, le chemin de `verdict.yaml` ; `--json` imprime `{ status, number, pass, code, reason, reasons, details, file, comment, unpublished, dispatches, then }` |
| `--publish` | garde le verdict, avec les constats de la passe en un tableau par statut (à corriger, à trancher, note ; réfutés repliés), dans **un seul** commentaire de la pull request, dans sa langue, retrouvé par son marqueur visible `<sub>skraft-review pr=<numéro></sub>` et réécrit à chaque passe ; jamais une review GitHub, jamais une demande de changements. Le consentement est le `publish.reviewComment` du `skraft-config.json` de la base quand il en fixe un ; sinon il est demandé une fois par dépôt (dans le terminal, un dialogue, ou la confirmation de Copilot) et gardé dans votre `~/.skraft/config.json` sous `reviewComments`, par `<hôte>/<owner>/<repo>` (`dev.azure.com/<organisation>/<projet>/<dépôt>` sur Azure Repos, où le commentaire est un fil créé *Closed* dont le premier commentaire est réécrit, quel qu'en soit l'auteur) ; la revue n'écrit jamais `skraft-config.json` ni `skraft-config.local.json`. Une URL de commentaire gardée au journal n'est réécrite qu'une fois que la forge dit qu'il est le vôtre, sur cette pull request ; refusé ou sans réponse, rien n'est posté et `unpublished` dit pourquoi. `comment.md` à côté de la revue en garde toujours le texte |

En ligne de commande, les lentilles passent par la boucle d'agents : la commande les confie
(`dispatch`, chacune avec son brief et son fichier de réponse), l'agent qui conduit les lance et
enregistre leurs réponses, puis `skraft review --pr <numéro> --record` rend les réponses et la
revue continue (le réfuteur est confié de la même façon).

## Pièges & anti-patterns

- **Lancer skraft hors de la racine** : la config et le dossier de suivi sont lus depuis le
  dossier courant. Ailleurs, `status` répond `idle`.
- **Lire le code 1 de `status` comme une erreur de run** : seul `tampered` sort avec 1. Un
  run `blocked` sort avec 0 ; lisez le statut.
- **Passer `--base` pour un slug existant** : la base est fixée au premier init. Démarrez un
  nouveau slug pour en changer.
- **Scripter sur la sortie texte** : utilisez `--json`, dont les champs sont listés ici.
- **Refuser sans raison** : `REJECTED` seul est refusé ; la raison est ce sur quoi l'agent
  retravaille.
- **Répondre en modifiant `events.jsonl`** : la chaîne casse. Répondez par `skraft decide`.

## Voir aussi <!-- #see-also -->
- [Hôtes](./hosts.md)
- [Le workflow DOT](./workflow-dot.mdx)
- [Phases](./phases.md)
- [Premiers pas](../tutorials/getting-started.md)
- [Lancer les gates et lire leurs preuves](../how-to/run-gates.md)
- [Reprendre ou débloquer un run](../how-to/resume-a-run.mdx)
- [skraft-config.json](./skraft-config.md)
- [Dossier de suivi et journal](./run-journal.md)
- [Moteur, pilotes, profondeur 1](../explanation/architecture.md)

Termes à connaître : **moteur**, **pilote d'hôte**, **slug**, **gate** — voir le
[glossaire](./glossary.md).
