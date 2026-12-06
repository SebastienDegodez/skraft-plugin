---
title: "Le serveur MCP de skraft"
description: "Le serveur MCP du plugin : comment l'hôte le démarre, ses outils et prompts, ceux offerts par hôte, le dossier de travail d'un outil et les refus."
persona: software-engineer
---

# Le serveur MCP de skraft

Le plugin skraft livre un serveur MCP qui offre les [commandes skraft](./cli.md) à un hôte d'agents comme outils : chaque outil exécute la ligne de commande qu'il représente, dans le même processus, et répond ce que cette commande affiche.

Pourquoi le moteur décide et un pilote ne fait qu'exécuter : [Architecture](../explanation/architecture.md).

:::caution[Non vérifié sur V2]
Seul GitHub Copilot CLI a été mesuré en train de charger ce serveur (1.0.105, puis 1.0.111) : il
lit `mcp.json`, démarre le serveur une fois, ne reçoit ni `skraft_start` ni `skraft_review`, et
se voit lister les trois outils d'une conception d'architecture. Claude Code 2.1.332 a été mesuré
se nommant `claude-code` à la poignée de main. Sous VS Code et Claude Code, le manifeste, le nom
que VS Code donne à la poignée de main et les noms sous lesquels un hôte montre les outils et les
prompts sont lus dans les spécifications et les sources, pas observés. Aucune session de Claude
Code ou de Copilot CLI n'a été observée en train de conduire une conception d'architecture par
ces outils.
:::

## Comment un hôte le démarre <!-- #start -->

L'hôte démarre le serveur quand il charge le plugin ; une personne ne le tape jamais. La ligne
qu'il exécute est `node "<dossier du plugin>/engine/drivers/cli/skraft.mjs" mcp`.

| Hôte | Manifeste | Dossier du plugin dans la ligne |
| --- | --- | --- |
| GitHub Copilot CLI, VS Code | `mcp.json` à la racine du plugin (Agent Plugins 1.0.0) | `${PLUGIN_ROOT}` |
| Claude Code | `mcpServers` de `.claude-plugin/plugin.json` | `${CLAUDE_PLUGIN_ROOT}` |

Le serveur parle JSON-RPC 2.0 sur stdin et stdout, un message par ligne, versions de protocole
`2025-11-25`, `2025-06-18`, `2025-03-26` et `2024-11-05`. Il n'écrit que le protocole sur stdout ;
son journal va sur stderr. Il s'arrête quand l'hôte ferme stdin, une fois finis les appels en
cours.

## Outils <!-- #tools -->

Chaque outil prend aussi `workspace` ([le dossier où travaille un outil](#workspace)). Sa réponse
est le stdout de la commande, puis son journal ; c'est une erreur seulement quand la commande a
échoué sans afficher de réponse, si bien qu'un doctor en échec répond quand même son
JSON.

| Outil | Arguments | Ligne de commande | Offert à |
| --- | --- | --- | --- |
| `skraft_doctor` | — | `doctor --json` | tout hôte |
| `skraft_init` | `add?` (dossiers) | `init [--add <folder>]...` | tout hôte |
| `skraft_start` | `slug`, `issue?`, `title?`, `base?`, `fromArtifacts?` | `init <slug> [--issue <n>] [--title <t>] [--base <ref>] [--from-artifacts]` | VS Code |
| `skraft_design` | `issue` ou `epic`, exactement un ; `mode` | [`design (--issue <n> \| --epic <n>) [--mode <m>] --json`](./cli.md) | tout hôte |
| `skraft_deliver` | `issue` ; `mode` | [`deliver --issue <n> [--mode <m>] --json`](./cli.md) | tout hôte |
| `skraft_next` | — | `next --json` | tout hôte ; hors de VS Code, une conception d'architecture ou la livraison d'une story seulement |
| `skraft_record` | — | `record --json` | tout hôte ; hors de VS Code, une conception d'architecture ou la livraison d'une story seulement |
| `skraft_draft` | — | [`draft --json`](./cli.md#skraft-draft---json) | tout hôte |
| `skraft_status` | — | `status --json` | tout hôte |
| `skraft_report` | — | `report --json` | tout hôte |
| `skraft_journal` | `last?` | `journal show [--last <n>] --json` | tout hôte |
| `skraft_precheck` | — | `precheck --json` | tout hôte |
| `skraft_repl` | `code` | le REPL de la tentative ouverte, [`skraft_repl`](./repl.md) ; pas de ligne de commande : le cas d'usage répond, hors de la file | tout hôte ; les agents qui le nomment |
| `skraft_repl_reset` | — | arrête le noyau de la tentative ouverte et ses runs, même en pleine cellule ([`skraft_repl_reset`](./repl.md#cell)) ; pas de ligne de commande : le cas d'usage répond, hors de la file, jamais refusé pour occupation ; marqué destructif | tout hôte ; les agents qui le nomment |
| `skraft_review` | `pr`, `record?` | `review --pr <n> [--record] --json` | VS Code |
| `skraft_workflow_check` | `design?` | `workflow check [design] --json` | tout hôte |
| `skraft_workflow_diff` | `design?` | `workflow diff [design] --json` | tout hôte |
| `skraft_workflow_eject` | `review?` ou `design?`, jamais les deux | `workflow eject [review \| design]` | tout hôte |
| `skraft_migrate` | — | `migrate --dry-run --json` | tout hôte |

`skraft_status`, `skraft_report`, `skraft_journal`, `skraft_workflow_check`,
`skraft_workflow_diff` et `skraft_migrate` sont marqués en lecture seule. Les appels passent l'un
après l'autre, sauf `skraft_repl` et `skraft_repl_reset`, qui n'attendent dans aucune file. Quand l'hôte envoie un `progressToken`, chaque ligne du journal de la commande lui
parvient en `notifications/progress` pendant l'appel.

`skraft_design` et `skraft_deliver` répondent le résultat du démarrage (`status`, `slug`, `code`,
`reason`), tel que la commande l'affiche ; `skraft_next` déroule ensuite la conception ou la
livraison.

Une étape de `skraft_start`, `skraft_next`, `skraft_record` ou `skraft_review` nomme dans `then`
l'outil à appeler ensuite, avec le même `workspace`, par exemple
`call the skraft_record tool with {}`.

## Quel hôte reçoit la boucle d'agent <!-- #agent-loop -->

`skraft_start`, `skraft_review` et les prompts `run` et `review` démarrent le pipeline d'une
story ou une revue par la boucle d'agent. Le serveur ne les offre qu'à un hôte qui se nomme
`Visual Studio Code` ou `Visual Studio Code - Insiders` à la poignée de main (`clientInfo.name`).

`skraft_design`, `skraft_deliver`, `skraft_next` et `skraft_record` sont offerts à tout hôte :
aucun hôte ne déroule lui-même une conception d'architecture ni la livraison d'une story. Hors de
VS Code, ils ne conduisent qu'un run de design ou de livraison, et leurs descriptions les
réservent à la session qui suit la skill `skraft-design` (`skraft_design`), la skill
`skraft-deliver` (`skraft_deliver`), ou l'une des deux (`skraft_next`, `skraft_record`).

| Hôte à la poignée de main | `skraft_start`, `skraft_review`, `run`, `review` | Comment le pipeline d'une story se déroule | Comment une conception d'architecture ou la livraison d'une story se déroule |
| --- | --- | --- | --- |
| `Visual Studio Code`, `Visual Studio Code - Insiders` | offerts | l'agent Skraft - Orchestrator appelle `skraft_start`, puis `skraft_next` et `skraft_record` | l'agent Skraft - Orchestrator appelle `skraft_design` ou `skraft_deliver`, puis `skraft_next` et `skraft_record` |
| GitHub Copilot CLI | non offerts | les workflows `skraft-pipeline` et `skraft-review` | la session qui suit la skill `skraft-design` ou `skraft-deliver` appelle `skraft_design` ou `skraft_deliver`, puis `skraft_next` et `skraft_record` |
| `claude-code` (Claude Code) | non offerts | `/skraft` et l'outil `run_pipeline` du mod | de même |
| tout autre nom, ou aucun | non offerts | la boucle d'agent par `node "<dossier du plugin>/engine/drivers/cli/skraft.mjs"` | de même |

Un outil ou un prompt non offert est refusé comme inconnu (`-32602`), et rien ne s'exécute. Les
instructions que le serveur donne à l'hôte à la poignée de main disent la même chose.

Hors de VS Code, `skraft_next` et `skraft_record` refusent le pipeline actif d'une story avant
d'en lire ou d'en exécuter quoi que ce soit :

| Refus | Raison |
| --- | --- |
| `run-not-conducted` | `<slug> is a pipeline run: the agent loop conducts only a design or a delivery run on this host; nothing ran` |

Chaque agent que `skraft_next` confie porte le modèle de sa famille pour l'hôte qui conduit la
boucle : celui de Claude Code pour `claude-code`, celui de Copilot pour tout autre nom, aucun
quand la configuration n'en donne pas. Un agent de la copie de travail est lu là où cet hôte lit
ses agents : `.claude/agents/` pour Claude Code, `.github/agents/` pour tout autre.

## Le dossier où travaille un outil <!-- #workspace -->

1. Les racines `file:` que l'hôte liste (`roots/list`), quand il a déclaré la capacité `roots`.
   Le serveur attend la liste 10 secondes.
2. Sinon, le dossier où l'hôte a démarré le serveur, sauf s'il est dans le plugin.
3. Avec plusieurs dossiers, `workspace` en nomme un, par son chemin ou son nom de dossier.
4. Sans aucun (pas de racine, et le serveur a démarré dans le plugin, comme le fait le runtime
   Copilot), `workspace` est le chemin absolu de la racine d'une copie de travail git hors du plugin.

| Refus | Cas |
| --- | --- |
| `no-workspace` | aucune racine, le serveur a démarré dans le plugin, et pas de `workspace` |
| `relative-workspace` | aucun dossier offert, et `workspace` n'est pas un chemin absolu |
| `plugin-workspace` | aucun dossier offert, et `workspace` est dans le plugin |
| `no-working-copy` | aucun dossier offert, et `workspace` n'est pas la racine d'une copie de travail git |
| `several-workspaces` | plusieurs racines et pas de `workspace` |
| `unknown-workspace` | `workspace` ne nomme aucun dossier partagé par l'hôte |
| `closed` | l'hôte a fermé la connexion avant que l'appel ne s'exécute |

Chaque refus est une erreur d'outil dont le texte commence par son code ; rien ne s'exécute.

## Arguments <!-- #arguments -->

Chaque outil déclare un schéma d'entrée fermé. Un argument texte est non vide et ne commence
jamais par `-` ; un nombre est un entier positif ; `add` est une liste de tels textes. Un argument
que l'outil ne prend pas, du mauvais type ou manquant est refusé avant toute exécution, et le
refus nomme l'argument, jamais la valeur écrite. `skraft_design` est refusé de la même façon
si l'appel ne donne pas exactement un de `issue` et `epic` ; `skraft_deliver` s'il ne donne pas
`issue`.

## Prompts <!-- #prompts -->

| Prompt | Arguments | Ce qu'il demande au modèle | Offert à |
| --- | --- | --- | --- |
| `init` | — | `skraft_doctor`, puis la skill `skraft-init` | tout hôte |
| `run` | `slug` (kebab-case), `issue?` | `skraft_start`, puis `skraft_next`, et les règles de la boucle | VS Code |
| `status` | — | `skraft_status` et `skraft_report`, résumés | tout hôte |
| `review` | `pr` | `skraft_review`, et les règles de la boucle | VS Code |

Un argument malformé ou manquant est refusé (`-32602`).

## Ce qui reste dans un terminal <!-- #terminal -->

`skraft decide`, `skraft publish`, `skraft review --publish`, `skraft journal adopt` et
`skraft migrate` sans `--dry-run` demandent le oui d'une personne : ce ne sont pas des outils. `skraft_draft`
en est un parce que son oui est écrit d'avance, `publish.pullRequest: true` dans
`skraft-config.json`, et qu'il ne répond à aucune question. Une
commande qui demande une confirmation n'en reçoit aucune par le serveur, si bien qu'aucun outil
n'enregistre une décision humaine.

## Voir aussi <!-- #see-also -->

- [La ligne de commande skraft](./cli.md)
- [Installation et maintenance](./cli-maintenance.md)
- [Hôtes](./hosts.md)
