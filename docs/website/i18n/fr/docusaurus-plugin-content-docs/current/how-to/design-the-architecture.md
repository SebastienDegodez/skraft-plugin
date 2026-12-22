---
title: "Concevoir l'architecture avant la livraison"
description: "Démarrer le run de design d'une story ou des stories ouvertes d'un epic, répondre à ses questions, partager un brouillon, fusionner sa pull request."
persona: tech-lead
---

# Concevoir l'architecture avant la livraison

Faites rechercher, concevoir et revoir par skraft l'architecture d'une story, ou des stories
ouvertes d'un epic, et publiez-la en une seule pull request de documents, avant tout code.

Un run de design n'écrit que des documents : la recherche, la carte des contextes, la conception
tactique et le modèle d'événements de chaque bounded context, les ADR, et un brief par story. Il
ne livre aucune story et ne lance aucune commande du projet.

## Prérequis

- Un dépôt dont `origin` porte la branche de base (`baseBranch` de `skraft-config.json`, sinon
  `main`), et aucun changement suivi non commité dans la copie de travail.
- Le consentement de publication réglé
  ([`/skraft-init`](./publish-pull-request.md#2-donner-le-consentement)). Un design n'a pas besoin
  de `skraft-config.json` : sans lui, `/skraft-init` ne demande que ce consentement et le garde dans
  votre `skraft-config.local.json`, que Git ignore, et le run conçoit pour les projets qu'il trouve
  dans la copie de travail.
- `gh` installé et connecté (`az` sur Azure DevOps) : le moteur lit l'issue par lui.
- Une issue ouverte pour la story, ou un epic avec des stories ouvertes dessous : sur GitHub ses
  sous-issues, sur Azure DevOps ses work items enfants d'un type story.
- `skraft` est la commande que [`npm i -g @skraft/cli`](./install-on-a-host.mdx#skraft-command) met en place ; la ligne longue `node "<dossier du plugin>/engine/drivers/cli/skraft.mjs"` marche sans elle.

## 1. Démarrer le design

Demandez à votre chat le design de l'issue, ou appelez la skill `skraft-design` avec son numéro :

```text
/skraft-design 42
```

La skill démarre le run, puis le conduit : elle lance chaque agent que le moteur liste et vous
apporte ses questions. Donnez-lui un seul numéro ; pour un epic, dites que c'en est un.

| Hôte | Comment la skill démarre le run |
| --- | --- |
| VS Code | elle confie le numéro à l'agent **Skraft - Orchestrator**, qui appelle l'outil `skraft_design` du [serveur MCP skraft](../reference/mcp-server.md), puis `skraft_next` |
| Claude Code, Copilot CLI | elle appelle elle-même les mêmes outils : `skraft_design`, puis `skraft_next` et `skraft_record` |
| un hôte qui ne liste pas l'outil `skraft_design` | elle lance elle-même la ligne de commande : `design`, puis `next` et `record` |

Le démarrage, tapé dans un terminal, imprime une ligne :

```console
$ skraft design --issue 42
```

```text
skraft issue-42: ready — issue-42 is the active design run
```

`--epic 40` démarre `epic-40` sur les stories ouvertes sous l'epic ; les stories fermées sont
laissées de côté. Le moteur crée la branche `design/issue-42` depuis la branche de base telle
qu'`origin` l'a, et fait du run le run actif. Un démarrage qui n'est pas prêt imprime son code et
sa raison ([`skraft design`](../reference/cli.md)) ; la même ligne reprend le run que cette copie
de travail a laissé.
La commande `/skraft` du mod Claude Code et le workflow Copilot ne conduisent aucun run de design :
ils refusent de le reprendre (`run-not-conducted`) ; continuez avec `skraft next` ou l'outil
`skraft_next`.

## 2. Laisser le run concevoir

Le run suit son propre workflow ([Le run de design](../reference/phases.md#design-run)) :

1. **Recherche.** `solution-researcher` écrit la recherche ; le moteur la garde dans un
   commentaire de l'issue, où le prochain design de cette issue la lit.
2. **Conception.** `solution-architect` conçoit les stories de la passe, vingt au plus : les
   documents partagés de chaque bounded context, les ADR, et un brief par story sous
   `docs/architecture/runs/<run>/`.
3. **Revue.** Les lentilles `consistency`, `architecture-compliance` et `fitness` lisent le
   design, un réfutateur conteste leurs constats, et un constat à corriger renvoie l'architecte.
4. **Ratification.** Vous acceptez ou rejetez les ADR `Proposed`.
5. Un epic de plus de vingt stories repasse par les étapes 2 à 4 pour les vingt suivantes.

## 3. Répondre à ses questions

Le chat pose chaque question avec le texte et les options exacts du moteur, et relaie votre
réponse ([Répondre à une question du run](./answer-a-question.mdx)).

| Question | Quand | Réponses |
| --- | --- | --- |
| `contracts-location` | plusieurs composants, et `AGENTS.md` ne dit pas où vivent leurs contrats ; posée une fois par projet, avant tout agent | `BESIDE` : dans `docs/contracts/`, à côté de l'architecture ; un dossier, par exemple `../shop-contracts` pour un dépôt de contrats ; `STOP` |
| `architecture-blocked` | l'architecte liste des stories qu'il ne peut pas concevoir avant qu'une personne décide quelque chose ; le texte nomme chaque story avec la raison de l'architecte | `CONTINUE` : le run continue sans elles, et un run ultérieur les conçoit une fois affinées ; `REFRESH` ; `STOP` |
| `architecture-questions` | en CI seulement : l'architecte a conçu avec une option supposée et liste le choix pour une personne | une réponse par question (`Q1: B`, ou vos mots) ; le design repasse une fois avec elles ; `STOP` |
| `adr-ratification` | la revue a approuvé un design qui porte des ADR `Proposed` ; en CI (`--mode ci`), seulement quand l'un d'eux n'est pas du run | `RATIFIED` ; `REJECTED`, avec une raison que l'architecte reçoit |
| `architecture-concurrent` | une autre branche `design/*` d'`origin` modifie un bounded context que ce design modifie | `CONTINUE` : le design est publié à côté d'elles ; `STOP` : concevoir à nouveau une fois ces branches fusionnées |
| `blocked` | un agent ne peut pas continuer, ou une boucle a atteint son plafond | une consigne, `REFRESH` ou `STOP` |

`REFRESH` sert à un design qui attend ce que la branche de base porte maintenant : un composant,
une configuration, un document fusionné depuis le départ du run. Le run fusionne la branche de
base dans la sienne et conçoit de nouveau depuis sa première étape
([`REFRESH` dans un run de design](../reference/phases.md#refresh)).

## 4. Partager un brouillon pendant qu'une question attend

Tant que le run attend sur `architecture-blocked`, les personnes qui doivent décider peuvent lire
sur la forge ce qui est conçu jusque-là. Demandez un brouillon au chat, ou tapez :

```console
$ skraft draft
```

La commande pousse la branche et ouvre une pull request en brouillon, ou la met à jour. Elle ne
répond à rien : la question attend toujours
([`skraft draft`](../reference/cli.md#skraft-draft---json)).

## 5. Fusionner la pull request

Une fois chaque story conçue ou laissée de côté, `pr-writer` écrit le résumé, puis le run pousse
sa branche et ouvre sa pull request sur la branche de base.

Résultat : une pull request titrée `docs: <le résumé écrit par pr-writer>`, dont la description
commence par `Refs #<issue>`. Elle ne ferme jamais l'issue : la story reste à livrer. La
description liste sous « Décisions appliquées » les stories que le run a laissées de côté, et
tout document partagé de plus de 15 Ko, à découper.

Revoyez-la comme toute pull request, puis fusionnez-la. Le run d'une story démarré ensuite part
d'une branche de base qui porte ces documents, et ses phases RESEARCH et DESIGN lisent `docs/`
d'abord.

## Dépannage

| Message | Action |
|---|---|
| `refused (config-invalid)` au démarrage | Corrigez le fichier que la raison nomme (`skraft-config.json`, `skraft-config.local.json` ou `~/.skraft/config.json`), puis redémarrez. |
| `refused (architecture-repository-unavailable)` | Commitez ou mettez de côté les changements suivis, vérifiez qu'`origin` donne la branche de base, et placez-vous sur la branche du run `design/<run>` quand elle existe déjà. |
| `refused (forge-unreachable)` ou `(forge-unreadable)` | Connectez `gh` (ou `az`) ; la raison nomme ce qui n'a pas pu être lu. |
| `refused (no-open-story)` | Toutes les stories sous l'epic sont fermées, ou il n'en a aucune : ouvrez-en ou ajoutez-en une. |
| `refused (configuration-incomplete)` au premier `skraft next` | Réglez le consentement de publication avec `/skraft-init`, puis continuez. Sans `skraft-config.json`, il garde le consentement dans `skraft-config.local.json` et n'écrit rien d'autre. |
| L'architecte est renvoyé à propos d'un brief | Rien à faire : le moteur lui dit ce que le brief doit (son en-tête, la story qu'il conçoit, ce qu'il cite) et il le réécrit. |

Tous les codes du démarrage : [`skraft design`](../reference/cli.md).

## Étapes suivantes <!-- #next-steps -->

- [Phases — le run de design](../reference/phases.md#design-run)
- [Dossier de suivi et journal](../reference/run-journal.md) — les événements `architecture.*`.
- [Publier la pull request d'un run](./publish-pull-request.md)
- [Répondre à une question du run](./answer-a-question.mdx)
