---
title: "Livrer une story"
description: "Livrer une story sur son architecture fusionnée ou un design léger, répondre aux questions du run et fusionner sa pull request."
persona: tech-lead
---

# Livrer une story

Faites livrer par skraft une story en une pull request : ses tests d'acceptation, puis le code
qui les fait passer, sur l'architecture qu'un run de design a fusionnée pour elle, ou sur un
design léger qui lui est propre quand il n'y en a pas.

## Prérequis

- Un dépôt dont `origin` tient la branche de base (`baseBranch` de `skraft-config.json`, sinon
  `main`), et aucun changement suivi laissé non commité dans la copie de travail.
- Un `skraft-config.json` lisible, avec le consentement de publication réglé
  ([`/skraft-init`](./publish-pull-request.md#2-donner-le-consentement)).
- `gh` installé et connecté (`az` sur Azure DevOps) : le moteur lit l'issue par lui.
- Une issue ouverte pour la story. Pour livrer sur un design, sa pull request de design fusionnée
  ([Concevoir l'architecture avant la livraison](./design-the-architecture.md)).

## 1. Démarrer la livraison

Demandez à votre chat de livrer l'issue, ou appelez la skill `skraft-deliver` avec son numéro :

```text
/skraft-deliver 42
```

La skill démarre le run, puis le conduit : elle lance chaque agent que le moteur liste et vous
apporte ses questions. Sur tout hôte, elle appelle l'outil `skraft_deliver` du
[serveur MCP skraft](../reference/mcp-server.md), puis `skraft_next` et `skraft_record` ; sur un
hôte qui ne liste pas cet outil, elle lance elle-même la ligne de commande. Tapé dans un terminal :

```console
$ skraft deliver --issue 42
```

```text
skraft issue-42: ready — issue-42 is the active delivery run
```

Le moteur crée la branche `deliver/issue-42` depuis la branche de base telle qu'`origin` l'a, et
en fait le run actif. La même ligne reprend le run que cette copie de travail a laissé
([`skraft deliver`](../reference/cli.md)).

## 2. Laisser le run lire son architecture

Le run lit, sur la branche de base, ce qui a été conçu pour la story
([Le run de livraison](../reference/phases.md#delivery-run)) :

- **Un brief fusionné pour la story.** Le run le lie, avec chaque document qu'il cite, tels que
  la branche de base les tient ; ses agents et ses lentilles lisent ceux-là, jamais ceux de la
  copie de travail.
- **Aucun brief.** Un designer léger en écrit un avant DISTILL, et un ADR seulement pour une
  décision qui le mérite. Quand il a écrit un ADR, supposé ce que la story laisse ouvert ou
  dépasse un design léger, vous le lisez (plus bas) ; sinon le run continue.
- **Un brief sur lequel la livraison ne peut pas compter.** Pas encore fusionné, ou dont un
  document cité manque, a changé depuis le design, ou un ADR n'est plus `Accepted` : le run attend
  un design.

## 3. Répondre à ses questions

Le chat pose chaque question avec le texte et les options exacts du moteur, et relaie votre
réponse ([Répondre à la question d'un run](./answer-a-question.mdx)).

| Question | Quand | Réponses |
| --- | --- | --- |
| `architecture-wait` | la livraison attend un design ; le texte dit pourquoi | `RESUME` une fois le design fusionné : le run relit la branche de base ; `CONTINUE` : un design léger à la place ; `STOP` |
| `architecture-refresh` | l'issue a changé depuis la conception de son brief | `KEEP` le brief ; `REDESIGN` : attendre un nouveau design |
| `light-design-review` | le design léger a écrit un ADR, supposé quelque chose ou dépasse un design léger | `APPROVED` : ses ADR sont ratifiés (en CI, acceptés pour la fusion de la pull request) et DISTILL s'appuie dessus ; `REVISE` avec vos corrections ; `DESIGN` : attendre un run de design, dont le brief fusionné remplace ensuite le brief léger : celui-ci et ses ADR non ratifiés quittent la branche en un commit ; `STOP` |
| `scenario-review` | avant que DELIVER construise les scénarios | `APPROVED` ; `REVISE`, avec vos corrections |
| `blocked`, `environment` | un agent ne peut pas continuer, une boucle a atteint son plafond, ou la machine ne peut pas faire tourner une étape | une instruction, `RETRY` ou `STOP` |

Pour concevoir la story pendant que le run attend, démarrez son run de design avec la skill
`skraft-design`, fusionnez sa pull request, puis revenez sur la branche de la livraison et
répondez `RESUME`.

## 4. Fusionner la pull request

Une fois DELIVER et sa revue passés, le run retire le brief de sa branche, puis `pr-writer` écrit
le résumé et le run ouvre la pull request sur la branche de base.

Résultat : une pull request titrée `feat: <le résumé> (#42)`, qui ferme l'issue quand elle est
fusionnée dans la branche par défaut. Le brief quitte la branche de base avec elle : les briefs
qui restent sont ceux des stories encore à livrer. [Revoyez-la](./review-a-pull-request.md)
comme toute pull request, puis fusionnez-la.

## Dépannage

| Message | Action |
|---|---|
| `refused (config-invalid)` au démarrage | Écrivez `skraft-config.json` avec `/skraft-init`, puis redémarrez. |
| `refused (architecture-repository-unavailable)` | Commitez ou mettez de côté les changements suivis, vérifiez qu'`origin` donne la branche de base, et placez-vous sur `deliver/<run>` quand elle existe déjà. |
| `refused (issue-not-a-story)` | Le numéro désigne un epic ou une feature : livrez chacune de ses stories, ou concevez d'abord l'epic. |
| `refused (forge-unreachable)` ou `(forge-unreadable)` | Connectez `gh` (ou `az`) ; la raison nomme ce qui n'a pas pu être lu. |
| Le designer léger est renvoyé sur son brief | Rien à faire : le moteur lui dit ce que le brief doit, avec le code d'échec `light-brief`. |

## Étapes suivantes <!-- #next-steps -->

- [Phases — le run de livraison](../reference/phases.md#delivery-run)
- [Concevoir l'architecture avant la livraison](./design-the-architecture.md)
- [Répondre à la question d'un run](./answer-a-question.mdx)
