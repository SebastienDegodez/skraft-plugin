---
title: "Revoir une pull request avec skraft"
description: "Faire passer n'importe quelle pull request par la revue DELIVER de skraft, sans run, lire le verdict, le garder en commentaire, revoir après un push."
persona: reviewer
---

# Revoir une pull request avec skraft

Obtenez sur n'importe quelle pull request, écrite par une personne ou ouverte par un run skraft, le verdict de sa revue DELIVER (lentilles,
réfutation, verdict calculé), et gardez-le si besoin dans un commentaire.

## Prérequis

- Le plugin `skraft` installé ; `skraft` est la commande que [`npm i -g @skraft/cli`](./install-on-a-host.mdx#skraft-command) met en place ; la ligne longue `node "<dossier du plugin>/engine/drivers/cli/skraft.mjs"` marche sans elle.
- Sur GitHub : `gh` installé et connecté à l'hôte du dépôt (`gh auth status`). Sur Azure Repos : `az` avec son extension `azure-devops`, connecté à l'organisation (Azure DevOps Services seulement). La revue ne passe jamais par un serveur MCP.
- Un clone du dépôt, à la racine duquel vous lancez tout.

## 1. Extraire la pull request

```console
$ gh pr checkout 42
$ git fetch origin main
$ git status
```

Sur Azure Repos, extrayez-la avec `az repos pr checkout --id 42` à la place de `gh pr checkout 42`.

La copie de travail doit être sur le commit de tête de la pull request, Git doit connaître son
commit de base (`main` ici), et rien ne doit rester non commité hors de `.copilot-tracking/`.

Le workflow de revue, `skraft-config.json` et les règles du projet (`AGENTS.md`, `CLAUDE.md`,
`CONTRIBUTING.md`, `.github/copilot-instructions.md`, les ADR indexés) sont lus **au commit de
base** : une règle que la pull request modifie ne compte pas.

## 2. Lancer la revue

| Hôte | Commande |
|---|---|
| Claude Code | `/skraft review 42` : la revue tourne en arrière-plan, le panneau **Skraft** la suit |
| Copilot CLI | `/skraft review 42`, ou demandez de lancer le workflow `skraft-review` avec `pr` à `42` |
| VS Code, terminal | `skraft review --pr 42`, puis la boucle ci-dessous |

**En ligne de commande**, la revue confie ses lentilles à l'agent qui conduit, puis attend :

```console
$ skraft review --pr 42
pr-42: review of pull request #42 (test-integrity, architecture-boundaries, cold-reader, mock-fidelity, contract-fidelity) — reviewer · economy · model chosen by the host
skraft review #42: dispatch — start these 3 agents, one after the other, save each final reply as it is to its reply file, then record
agent 1: test-integrity-lens on the session's model
  prompt: Your brief is the file ~/shop/.copilot-tracking/skraft-reviews/pr-42/results/loop/dispatch-1.brief.md. Read it whole and do what it asks. Your last message is the reply it asks for.
  reply: ~/shop/.copilot-tracking/skraft-reviews/pr-42/results/loop/dispatch-1.<token>.reply.md
agent 2: architecture-boundaries-lens on the session's model
  prompt: Your brief is the file ~/shop/.copilot-tracking/skraft-reviews/pr-42/results/loop/dispatch-2.brief.md. Read it whole and do what it asks. Your last message is the reply it asks for.
  reply: ~/shop/.copilot-tracking/skraft-reviews/pr-42/results/loop/dispatch-2.<token>.reply.md
agent 3: cold-reader-lens on the session's model
  prompt: Your brief is the file ~/shop/.copilot-tracking/skraft-reviews/pr-42/results/loop/dispatch-3.brief.md. Read it whole and do what it asks. Your last message is the reply it asks for.
  reply: ~/shop/.copilot-tracking/skraft-reviews/pr-42/results/loop/dispatch-3.<token>.reply.md
then: node "<plugin folder>/engine/drivers/cli/skraft.mjs" review --pr 42 --record
```

Faites lancer chaque agent avec son `prompt` (par l'agent de votre chat, ou à la main), enregistrez
sa réponse finale telle quelle dans le fichier `reply`, puis lancez la commande `then:`. Répétez
tant que la sortie dit `dispatch` : le réfuteur est confié de la même façon.

## 3. Lire le verdict

Ici la pull request a changé `Assert.Equal(90m, total)` en `Assert.NotNull(total)` : la lentille
`test-integrity` le relève, le réfuteur le confirme. Les lignes de progression commencent par `pr-42:`.

```console
$ skraft review --pr 42 --record
pr-42: review of pull request #42 (test-integrity, architecture-boundaries, cold-reader, mock-fidelity, contract-fidelity) — reviewer · economy · model chosen by the host
pr-42: verdict refutes test-integrity F1 — standard · model chosen by the host
pr-42: NEEDS_REWORK: 1 reason to address
skraft review #42: NEEDS_REWORK, pass 1 — NEEDS_REWORK: 1 reason to address
  to address: test-integrity F1 G9 blocker at tests/Checkout.UnitTest/CheckoutTests.cs:7: Assert.Equal(90m, total) became Assert.NotNull(total)
  details: ~/shop/.copilot-tracking/skraft-reviews/pr-42/reviews/verdict-1/verdict.yaml
```

| Statut | Signification |
|---|---|
| `APPROVED` | aucune remarque bloquante ne survit à la réfutation |
| `NEEDS_REWORK` | chaque ligne `to address:` est à transmettre à l'auteur |
| `BLOCKED` (`lens-inconclusive`) | une lentille n'a pas conclu : relancer la revue, ou lire sa réponse dans `verdict.yaml` |
| `stopped`, `refused` | la revue n'a pas démarré ou s'est arrêtée ; le code entre parenthèses dit pourquoi (Dépannage) |

Comment la réponse du réfuteur change un constat en statut : [Du constat au statut](../reference/pull-request.md#finding-to-status).

`verdict.yaml` détaille chaque lentille, les findings réfutés et les notes.

## 4. Garder le verdict dans un commentaire (facultatif)

| Hôte | Commande |
|---|---|
| Claude Code | `/skraft review 42 --publish` |
| Copilot CLI | `/skraft review 42 --publish`, ou le workflow `skraft-review` avec `pr` à `42` et `publish` à `true` |
| Terminal | `skraft review --pr 42 --publish` |

skraft garde **un seul** commentaire, retrouvé par son marqueur `<sub>skraft-review pr=42</sub>`
et réécrit à chaque passe ; jamais une review GitHub ni une demande de changements. Sur Azure Repos, le commentaire est un
**fil** (thread), créé avec le statut *Closed* pour qu'une politique de branche « résolution des commentaires » n'attende
rien ; son premier commentaire est celui qui est réécrit. Jamais un vote, jamais une réponse. Il demande
votre accord une fois par dépôt (terminal, dialogue, ou confirmation de Copilot) et le garde dans
votre `~/.skraft/config.json`. Une équipe peut trancher pour tous avec `publish.reviewComment`
dans le `skraft-config.json` de la branche de base
([skraft-config.json](../reference/skraft-config.md#publish)). Sans accord,
rien n'est posté ; `comment.md`, à côté de `verdict.yaml`, garde le texte.

Le commentaire est dans la langue de la pull request. Il contient un titre, une ligne de décompte et un tableau par statut, décrits dans [Commentaire de revue](../reference/pull-request.md#review-comment).

![GitHub : commentaire sur la pull request n° 4, « skraft review · #4 — NEEDS_REWORK (pass 1) », la ligne de synthèse, les deux constats à traiter avec leur fichier, leur ligne et leur suggestion, puis le marqueur skraft-review pr=4](/img/screenshots/shared/github-pr-review-comment.png)

*Figure 1 — Le commentaire de revue sur la [pull request de démonstration](https://github.com/SebastienDegodez/skraft-demo-meetup/pull/4), tel qu'une version antérieure le présentait, avant que ses constats deviennent un tableau par statut.*

## 5. Revoir après un nouveau push

```console
$ gh pr checkout 42
```

Relancez la revue : c'est la passe suivante (`verdict-2/`). Une lentille dont les entrées n'ont
pas bougé et qui n'avait rien trouvé est reprise sans être relancée. Un finding que la passe
précédente a réfuté, au même endroit, reste réfuté sans nouvelle vérification ; un finding nouveau
sur une ligne que le push n'a pas touchée est une note
([re-revue incrémentale](../reference/gates.md#incremental)).

Quand un run skraft de cette copie de travail a ouvert la pull request, et que son dossier de
suivi `.copilot-tracking/skraft-plans/<slug>/` est toujours là, la revue lit aussi les documents
qu'a lus la revue de ce run (la story, les plans, le change-log et ses lignes `PLAN_DEVIATION`),
copiés sous `.copilot-tracking/skraft-reviews/pr-<number>/run/`. Elle les ignore quand aucun run
ou plusieurs nomment la pull request, ou quand la pull request contient elle-même un fichier sous
`.copilot-tracking/`. Les règles du projet restent celles de la base.

## Dépannage

| Code | Action |
|---|---|
| `forge-unavailable` | Installer `gh` et le connecter (`gh auth login --hostname <hôte>`) ; sur Azure Repos, installer `az` et son extension et le connecter (`az login`) ; vérifier que la copie a un remote vers la forge. |
| `pr-not-found`, `pr-unreadable` | Vérifier le numéro, et que `gh repo set-default` désigne le bon dépôt. Sur Azure Repos, la pull request doit être dans le projet et le dépôt que nomme le remote Git. |
| `pr-not-checked-out` | `gh pr checkout <numéro>` (`az repos pr checkout --id <numéro>` sur Azure Repos), puis relancer. |
| `pr-base-missing` | `git fetch origin <base>`, puis relancer. |
| `working-copy-dirty` | Commiter ou mettre de côté les changements hors de `.copilot-tracking/`. Un run terminé peut en laisser (un diagramme de conception, un event model) : les commiter, ou `git stash -u`, puis relancer la revue. |
| `workflow-invalid` | Le `.skraft/review.skraft.dot` de la base retire un nœud obligatoire : le corriger sur la branche de base. |
| `pipeline-locked` | Une autre session revoit cette pull request : attendre qu'elle finisse. |
| `journal-unverifiable` | La revue a commencé sur une autre machine : `skraft journal adopt --pr <numéro>` dans votre terminal. |
| `not-recorded` | Des agents confiés n'ont pas de réponse : finir la boucle, puis `--record`. |

## Étapes suivantes <!-- #next-steps -->

- [`skraft review`](../reference/cli.md) — règles de chaque étape, sortie
  `--json`.
- [Workflow `skraft-review`](../reference/hosts.md#skraft-review)
- [Ajouter une lentille à une revue](./customise-review.md) — la
  revue suit `.skraft/review.skraft.dot` s'il existe.
- [Gates : revue](../reference/gates.md#review-run) — lentilles, réfutation,
  verdict.
