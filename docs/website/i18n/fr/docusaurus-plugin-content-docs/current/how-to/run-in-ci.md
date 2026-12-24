---
title: "Lancer skraft en CI"
description: "Installer les workflows de design et de livraison sur GitHub Actions, lancer un run, répondre à ses questions en commentaire, fusionner sa pull request."
persona: tech-lead
---

# Lancer skraft en CI

Faire mener un design ou une livraison par GitHub Actions, et laisser l'équipe répondre à ses
questions en commentaire plutôt que dans l'hôte d'un développeur.

Un run lancé en CI tourne en `mode ci`. Il ne pose aucune question dans un dialogue. Quand il
attend une personne, il pose la question dans un commentaire à part, s'arrête et garde son état.
Une réponse lance un nouveau job qui reprend le même run là où il s'était arrêté.

## Prérequis

- Un dépôt GitHub. Azure DevOps n'enregistre aucune réponse, car il ne donne pas le niveau
  d'accès de l'auteur d'un commentaire.
- La commande `skraft` du plugin dans un terminal, à la racine de la copie de travail
  ([Installer skraft sur un hôte](./install-on-a-host.mdx#skraft-command)).
- Un `skraft-config.json` commité sur la branche par défaut
  ([Configurer les composants](./configure-components.md)).
- Pour une livraison, la chaîne d'outils du projet dans une action composite,
  `.github/actions/skraft-toolchain/action.yml`. Le workflow la lance quand la branche du run la
  contient. Les agents n'installent jamais de chaîne d'outils.

## 1. Installer les workflows

```console
$ skraft ci install
```

La commande écrit `.github/workflows/skraft-design.yml` et
`.github/workflows/skraft-deliver.yml` tels que le plugin les livre, puis liste les secrets et
les variables qu'ils lisent. Commitez les deux fichiers. Les commiter vaut consentement de
l'équipe à publier : chaque job écrit ce consentement dans son propre `skraft-config.local.json`,
jamais commité.

Ne les modifiez pas. `skraft ci install --check` échoue sur un fichier qui diffère de celui du
plugin. Prenez la nouvelle version avec `skraft ci install --force` après une mise à jour du
plugin.

## 2. Définir les secrets et les variables

| Nom | Type | Valeur |
|---|---|---|
| `SKRAFT_JOURNAL_KEY` | secret | 64 caractères hexadécimaux (`openssl rand -hex 32`), un seul pour les deux workflows ; le job qui reprend vérifie le journal que le job arrêté a signé |
| `ANTHROPIC_API_KEY` | secret | la clé avec laquelle Claude Code tourne ; inutile quand `SKRAFT_HOST` vaut `copilot` |
| `SKRAFT_FORGE_TOKEN` | secret, facultatif | un jeton avec contents, pull requests et issues en `write` et actions en `read` ; une pull request ouverte avec le jeton du workflow ne lance aucun de vos workflows |
| `SKRAFT_HOST` | variable | `claude` (par défaut) ou `copilot` |
| `SKRAFT_PLUGIN_REF` | variable | le tag, la branche ou le commit du plugin ; `main` par défaut, fixez un tag |
| `SKRAFT_PLUGIN_REPOSITORY` | variable | le dépôt du plugin quand vous utilisez un fork |

Les agents d'une livraison lancent les commandes du projet et n'installent jamais d'outillage :
commitez-le dans une action locale, `.github/actions/skraft-toolchain/action.yml`. Pour un projet
Java 21 construit avec Maven, par exemple :

```yaml
name: skraft toolchain
description: What the project's commands need on the runner
runs:
  using: composite
  steps:
    - uses: actions/setup-java@<commit> # pin the release you trust
      with:
        distribution: temurin
        java-version: '21'
        cache: maven
```

Un design n'a besoin d'aucun outillage.

## 3. Lancer un run

Dans **Actions**, choisissez **skraft-design** ou **skraft-deliver**, puis **Run workflow** :

- `skraft-design` prend une issue de story ou un epic ;
- `skraft-deliver` prend une issue de story.

Un lancement est refusé tant que le remote contient déjà la branche d'un run de la même issue
(`run-exists`).

## 4. Répondre à ses questions

Le run pose chaque question dans un commentaire à part, sur l'issue tant que sa branche n'a aucun
commit, puis sur sa pull request en brouillon. Le commentaire mentionne les personnes assignées à
l'issue, sinon les propriétaires par défaut de `.github/CODEOWNERS`, et il est écrit dans la
langue de la story. Il donne les réponses possibles et l'effet de chacune, puis la réponse à
copier.

Répondez par un commentaire qui commence par `/skraft-answer` :

| Question | Réponse |
|---|---|
| un choix | `/skraft-answer APPROVED` (casse indifférente) |
| un refus | `/skraft-answer REVISE envoyer le reçu depuis orders`, les corrections sur la même ligne ou les suivantes |
| une étape bloquée | `/skraft-answer` suivi de votre consigne |
| les questions ouvertes de l'architecte (design) | une ligne par question, `Q1: B`, l'identifiant de l'option ou vos propres mots |
| une livraison qui attend un design | fusionnez le design, puis `/skraft-answer RESUME` ; ou `CONTINUE` pour un design léger |
| la branche par défaut a bougé | `/skraft-answer REFRESH` là où c'est proposé |

Seule une personne avec un accès `admin`, `maintain` ou `write` est enregistrée. Une fois une
réponse enregistrée, le commentaire de la question dit ce qui a été enregistré et qui a répondu.

Une réponse aux questions ouvertes écrite dans vos propres mots, sans lignes `Q1:`, est lue par
l'agent `reply-interpreter` à la reprise du run. Il n'enregistre sa lecture que si elle répond à
toutes les questions. Sinon la question vous attend toujours.

## 5. Fusionner la pull request

Les ADR qu'un run CI écrit sont marqués acceptés sur sa branche : fusionner la pull request les
accepte. Le run laisse sa pull request prête pour la revue, y compris le brouillon qu'il a ouvert
pour poser une question. Sous **Decisions applied**, la pull request liste chaque ADR comme `accepté seulement si
cette pull request est fusionnée`, puis chaque question à laquelle une personne a répondu (sauf une
question sur la machine, comme `RETRY`), qui a répondu, et comment chaque réponse écrite dans ses propres mots a été lue, ou pourquoi elle n'a pas pu l'être.

## 6. Contrôler chaque pull request (facultatif)

```console
$ skraft ci install pr-checks
```

La commande écrit `.github/workflows/skraft-pr-tests.yml` et
`.github/workflows/skraft-pr-messages.yml`. Ils tournent sur chaque pull request, de skraft ou
non, n'appellent aucun modèle et n'écrivent rien sur la forge ; le résumé de chaque job dit ce
qu'il a trouvé.

- Les tests que la pull request modifie doivent échouer sur sa base et passer sur elle. Le
  `commands.test` de chaque composant tourne deux fois, 60 minutes au plus chaque fois : sur un
  dépôt privé, ce temps de runner est facturé à chaque push. Installez la chaîne d'outils du
  projet dans une action locale, `.github/actions/skraft-toolchain/action.yml` ; le job la lance
  quand elle existe.
- Un scénario, un `Then` ou une ligne d'`Examples` que la pull request supprime ou modifie est
  listé pour la personne qui relit. Rien n'échoue.
- Chaque message que la fusion garde suit la convention de commit, et un `feat` ou un `fix` cite
  son issue.

## 7. Laisser un conducteur lancer les runs d'un board (facultatif)

```console
$ skraft ci install conductor
```

La commande écrit `.github/workflows/skraft-conductor.yml`. Lancez-le à la main (onglet Actions,
ou `gh workflow run skraft-conductor.yml`) : il lit chaque carte qu'une personne a déplacée dans
`Ready` sur un board du dépôt, et où en est son design, puis dit dans le résumé du job ce qu'il
lancerait : un design pour une epic dont les stories ouvertes n'en ont pas, une livraison pour une
story. Mettez dans le secret `SKRAFT_BOARD_TOKEN` un jeton qui lit les boards.

- Le mode fantôme (`shadow`) est le défaut : rien n'est lancé ni déplacé. Lisez quelques résumés
  avant de mettre la variable `SKRAFT_CONDUCTOR_MODE` à `act`.
- En `act`, il lance chaque workflow avec `gh workflow run`, dans ses garde-fous :
  `SKRAFT_CONDUCTOR_PAUSED`, `SKRAFT_CONDUCTOR_DAILY_LAUNCHES` (5 par défaut) et
  `SKRAFT_CONDUCTOR_RUNNING_RUNS` (2). Il ne déplace jamais une carte et ne fusionne jamais.
- Le champ `Design` d'une carte (`auto`, `full`, `light`) change ce qu'il lance pour elle.

### Sans board : les labels du raffinement

Mettez la variable `SKRAFT_CONDUCTOR_READY_BY` à `labels` : le conducteur ne lit alors aucun board
et n'a pas besoin de `SKRAFT_BOARD_TOKEN`. Une epic est prête quand chaque issue ouverte juste sous
elle porte `skraft/ready`, le label que le [workflow de raffinement](./refine-backlog.md) pose et
retire.

| Epic | Recevrait |
| --- | --- |
| Toutes ses stories ouvertes sont prêtes, dont une sans design ou avec un design périmé | un design de l'epic |
| Une story n'est pas prête | attendre ; le résumé la nomme |
| Aucune story n'est prête | rien ; elle n'est pas listée |

Il ne lance pas encore de livraison d'après les labels, et vous le lancez toujours à la main.

### Avec un board

Ce que recevrait chaque carte de `Ready` :

| Carte dans Ready | Recevrait |
| --- | --- |
| Une story | une livraison : sur son design fusionné, sur un design léger quand elle n'en a pas, après une question quand son design est périmé |
| Une issue avec des stories, dont une sans design ou avec un design périmé | un design de l'epic |
| Une issue avec des stories, toutes conçues | rien : déplacez chaque story dans `Ready` |
| Une carte dont le design ou la livraison est en cours | attendre |
| Une carte bloquée par une issue encore ouverte (« blocked by » de GitHub) | attendre que cette issue soit fermée |
| Une story d'un contexte délimité où une autre livraison est en cours, ou où une carte de plus petit numéro passe d'abord | attendre : une livraison à la fois par contexte, selon les contextes que cite son brief fusionné |
| Une issue avec des stories dont le run fusionné a laissé sa branche sur le remote | bloquée : supprimez d'abord cette branche |

Le champ `Design`, un champ à choix unique du board :

| Design | Une story | Une issue avec des stories |
| --- | --- | --- |
| vide ou `auto` | comme ci-dessus | comme ci-dessus |
| `full` | conçue d'abord quand elle n'a pas de design ou un design périmé, puis livrée | comme ci-dessus |
| `light` | comme ci-dessus | pas conçue : déplacez chaque story dans `Ready`, livrée sur un design léger |
| autre chose | bloquée jusqu'à ce qu'une personne choisisse l'une de ces valeurs | bloquée |

Les cartes prennent les lancements restants dans l'ordre de leurs numéros ; un lancement au-delà
d'un garde-fou est retenu, et la carte dit lequel la retient.

## Dépannage

| Ce que vous voyez | Que faire |
|---|---|
| Le job échoue sur `question-unasked` | La forge a refusé le commentaire, ou la branche n'a pas pu être poussée. Lisez le log du job, puis relancez le run. |
| Le job échoue sur `run-incomplete` | Le run n'a ni fini ni n'attend une personne. Lisez le rapport du run que le job a gardé. |
| Une réponse ne lance aucun job, ou le job ne fait rien | L'auteur n'a pas l'accès en écriture, le commentaire ne commence pas par `/skraft-answer`, ou il répond au run d'un autre workflow. |
| `kept-run-expired` | GitHub ne garde plus l'état sauvegardé du run. Lancez un nouveau run de l'issue. |
| `push-failed` | Le remote a refusé des commits. Ils sont gardés dans `ci-commits.bundle`, dans l'état sauvegardé du run. |

Chaque commande `skraft ci`, avec ses codes : [Référence de la CLI](../reference/cli.md).

## Étapes suivantes <!-- #next-steps -->

- [Concevoir l'architecture avant la livraison](./design-the-architecture.md)
- [Livrer une story](./deliver-a-story.md)
- [Répondre à une question du run](./answer-a-question.mdx)
