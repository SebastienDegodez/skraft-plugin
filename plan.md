# Plan — skraft-design / skraft-deliver (local, not committed)

Branche : `feat/standalone-design-deliver`. Issues : #621 (plugins autonomes), #662 (questions de l'architecte).

**Périmètre : on ne touche pas à skraft-framework** (consigne du 2026-11-25) ; seuls skraft-design et skraft-deliver changent.

## Tout de suite

- [x] 1. Pousser `feat/standalone-design-deliver` (6 commits de #662, lots 1 à 4).
- [x] 2. Bug : le brief de la story #4 existe dans la copie de travail mais le moteur ne l'a pas commité ; la PR #6 de microcks-foundry est publiée sans lui.
- [x] 3. Rejouer l'épique #1 de microcks-foundry en mode `ci`, en local (après 2). Avant : fermer la PR #6 sans la fusionner, supprimer `design/epic-1` (locale et distante), archiver le dossier de suivi `epic-1`.

## Issue #669 : disposition et rattachement des documents

Décision : **permanent par contexte** (`docs/architecture/contexts/<contexte>/`), **temporaire par slug** (briefs sous `docs/architecture/runs/<slug>/`, supprimés en bloc une fois livrés).

- [x] 4. Un dossier par bounded context : `docs/architecture/contexts/<contexte>/tactical-design.md` et `event-model.md`, dans les deux plugins ; anciens chemins encore acceptés.
- [x] 5. Le brief fige ce qu'il cite (empreinte du contenu + tranche) ; à la livraison, tranche changée → `architecture-stale`.
- [x] 6. Event model découpé en un fichier par tranche (avec 4).
- [x] 7. Pas deux designs concurrents sur un même contexte : détecter les branches `design/*` ouvertes qui touchent les mêmes fichiers, et poser la question.
- [x] 8. Monorepo (fait ; composants cités par racine, listés dans `plans/components.json` : configuration sinon détection) : composants du brief vérifiés ; le brief cite la racine du composant ; l'architecte charge la skill de stack de chaque composant touché ; champ `components` dans l'en-tête d'un ADR.
- [x] 9. Design sans configuration (fait, sauf les composants détectés en mémoire, reportés au point 8 qui les lit) — consentement par dépôt dans `~/.skraft-design/config.json`, donné en CI par le workflow (`ci-consent.mjs`) et non par l'argument `mode` ; base = branche par défaut de la forge. Ancien libellé : : `skraft-design-config.json` facultatif ; composants détectés en mémoire ; base = branche par défaut de la forge ; consentement demandé en interactif et gardé dans `~/.skraft-design/`, ou découlant du mode `ci` ; plus rien dans `.gitignore`.

### Taille des documents d'architecture dans le dépôt (mesuré : 3 stories → 12 Ko de briefs, 43 Ko de contextes, 14 Ko d'event models ; ~4 Ko de brief par story, 49 stories au backlog)

- [x] 35. Les documents partagés ne décrivent que l'état actuel : un design de contexte se réécrit, il ne s'empile pas (rien de type « la story X a ajouté… ») ; l'historique, c'est git. Règle dans le descripteur de l'architecte.
- [x] 36. Le brief a une durée de vie : une fois la story livrée, skraft-deliver le retire dans sa propre PR (git en garde la trace) ; les briefs présents restent proportionnels au travail en cours.
- [x] 37. L'architecte ne lit que ce que la passe touche : context map et glossaire, plus les dossiers des contextes des stories de la passe ; la lecture reste bornée quand le dépôt grossit (avec le point 4).
- [x] 38. Un event model par tranche, remplacée = supprimée, pas annotée (voir point 6).
- [x] 39. ADR : l'architecte lit `decisions-index.md` d'abord et n'ouvre le corps d'un ADR que si sa décision est en jeu.
- [x] 40. Alerte de taille (fait : signalée dans la PR d'architecture, pas un refus) : le moteur ou une lentille signale un document partagé au-delà d'un seuil (par exemple 15 Ko), pour qu'on le découpe.

## Mesures restantes de #662

- [ ] 10. Le flux interactif dans une vraie session Claude Code (l'hôte pose chaque question par l'outil natif). À lancer soi-même : `-p` n'a pas d'outil de question.
- [ ] 11. Un vrai run du workflow CI sur le fork : branche poussée, `SKRAFT_PLUGIN_REF`, secrets `SKRAFT_DESIGN_JOURNAL_KEY` et `ANTHROPIC_API_KEY`.

## À trancher

- [x] 12. (fait : un réfuteur par lentille, un verdict par constat) Coût des revues (~48 $ pour deux revues) : une réfutation sonnet par constat, une reprise opus par tour. Réfuter par lots, ou plafonner.
- [x] 13. Décidé le 2026-11-25 : on ne la rétablit pas (questions ouvertes et architecture-blocked couvrent une story floue). Readiness supprimée (`4cadc955`) : le design accepte toute issue ouverte sans regarder `status/ready`. La rétablir ?
- [x] 14. (fait : 28 skills de livraison et review.skraft.dot retirés du design, renvois contract-testing corrigés) Incohérences des copies : renommages irréguliers (`contract-testing-<stack>` dans skraft-deliver) ; le `review.skraft.dot` du design cite des lentilles que le plugin ne fournit pas.
- [x] 15. (fait : scripts/standalone-engine.mjs, source = design, contrôle de dérive dans standalone:check, plus aucun fichier pending) Moteur copié deux fois : `npm run standalone:port` à partir des scripts de report (scratchpad `port/`), ou partager le code.
- [ ] 16. #621 en doublon de #622 : fermer #621 (à nous) en reportant ses deux apports.

## Issues proposées, jamais ouvertes

- [ ] 17. Une tranche en lecture seule absente de la timeline Event Modeling.
- [ ] 18. Des lentilles qui citent des lignes inexistantes.
- [ ] 19. Conflit T2 × rouge TDD × discipline de passe avec Reqnroll.
- [ ] 20. L'obligation du pre-check (étape 3 de #581).
- [ ] 21. Test instable `mcp-server/tools.test.mjs` (`container-runtime`).

## Découvert en corrigeant 2

- [~] 23. Hors périmètre (on ne touche pas à skraft-framework). Même bug dans le moteur central (skraft-framework) : `step-checks.mjs` ne commite pour un agent sans shell que les fichiers touchés pendant la tentative en cours ; ce qu'une tentative bloquée a écrit et que la suivante laisse tel quel n'est jamais commité. Corrigé dans skraft-design (action 2), à porter dans le cœur avec son scénario.

- [~] 24. Hors périmètre (on ne touche pas à skraft-framework). Même règle dans le moteur central : une PR fermée de la branche bloque à jamais toute nouvelle publication sur ce nom de branche, même quand elle vient d'un run précédent. Corrigé dans skraft-design (une PR que ce journal n'a pas ouverte ne bloque plus), à porter dans le cœur.

- [x] 25. En CI, un brouillon (ou un commentaire de question) que la forge refuse laisse le job en succès : `claude -p` sort avec 0, et les questions n'atteignent personne. Le workflow doit échouer quand `draft.ok` est faux (vu pendant l'incident GitHub du 2026-11-25 : GraphQL 502).

- [x] 26. (fait : design-reply-interpreter, prose seulement, provenance interpreted, lecture affichée sur la PR) Étage 2 des réponses CI : un sous-agent (haiku) qui traduit une réponse en prose libre (« B partout sauf Q3 ») au format structuré, seulement quand le lecteur sans modèle échoue, après la vérification du droit d'écriture ; le moteur valide son résultat, enregistre une provenance distincte (interprétée) et affiche ce qu'il a compris sur la PR. L'étage 1 (lignes `Q1: B`, clé facultative) est fait.

- [x] 27. Le workflow CI ne réagit qu'à un commentaire créé (`issue_comment: types: [created]`) : une réponse corrigée en modifiant son commentaire ne relance rien. Ajouter `edited`, en gardant la vérification de l'auteur et de la clé (une clé déjà répondue est refusée).

- [x] 28. Dans une épique, une story fermée est écartée automatiquement, sans poser de question (aujourd'hui : question `architecture-exclusions`, CONTINUE / STOP, qui arrête le run et, en CI, part sur l'issue avant tout commit). L'exclusion reste tracée : journal (`architecture.scope.excluded`), puis listée dans la PR d'architecture. La question ne reste que pour une story que l'architecte ne peut pas concevoir (`architecture-blocked`).

- [x] 29. Sous `claude -p`, l'hôte peut lancer un agent en arrière-plan puis finir son tour : la session se ferme et coupe l'agent (vu sur la passe 3 du rejeu). La skill doit exiger les agents au premier plan, et le workflow CI le dire dans son invite.

- [x] 41. En mode `ci`, le plafond de revue (`design-2`, kind `blocked`) n'est pas publiable : `draft-not-allowed`, la question n'atteint personne (vu au rejeu, 18:51). Toute décision humaine posée après le premier commit doit aller dans le brouillon en mode `ci` (plafond de revue, architecte bloqué).

## Accélérer l'architecte (mesuré sur le rejeu : 12 à 22 min par passe, 87 à 90 appels d'outils, 180 à 210 Ko lus, jusqu'à 138 Ko écrits)

- [x] 30. **Priorité.** Une source unique pour les noms : un glossaire (dans la context map) auquel tous les documents renvoient ; la plupart des constats de cohérence sont des noms qui divergent entre documents (`ManifestHash` / `GenerationManifestHash`, `Archive` / `ZIP`), donc des reprises entières.
- [x] 31. **Priorité.** Reprises ciblées : une passe de correction ne lit et ne modifie que les fichiers que les constats citent, au lieu de relire tout le corpus.
- [x] 32. Écrire chaque fichier d'un coup (`Write`) plutôt que par dizaines de `Edit` (36 à 49 par passe) : chaque appel renvoie tout le contexte accumulé.
- [x] 33. (fait : assign.types.rework, standard par défaut, jamais au-dessus) Un modèle par type de passe : opus pour le premier design, sonnet pour appliquer des réponses ou corriger des constats précis (le moteur choisit déjà le modèle par agent avec `assign`, à étendre au type de passe).
- [x] 34. Moins de documents redondants : se fait avec les points 4 et 6 (un dossier par contexte, un event model par tranche), pour qu'une reprise touche moins de fichiers.

## CI : Claude et Copilot, puis GitHub Agentic Workflows

Mesuré sans modèle le 2026-11-25 (`npm run probe:copilot:standalone`, Copilot CLI 1.0.111) : les deux plugins se chargent sous Copilot, serveur MCP, agents, skills et pre-check compris ; `tools: []` ne donne que `skill` et `sql`. Voir `docs/v2/host-verification.md`.

- [x] 42. (fait : 47429e91, mesuré sur microcks #2 ; aussi 157d2063 journal REPL hors périmètre, 660db564 pas d'installation de chaîne d'outils) **Bug skraft-deliver, les deux hôtes.** Son serveur MCP autonome n'expose aucun outil REPL, alors que `deliver-software-engineer`, `deliver-acceptance-designer` et `deliver-quality-gates-lens` déclarent `skraft_deliver_repl` / `skraft_deliver_repl_reset` : une livraison réelle ne peut prouver ni rouge TDD ni gates. Exposer les outils REPL comme le serveur de skraft-framework, puis une ligne de sonde Copilot.
- [ ] 43. (remplacé par 77 et 78 : fichier standard, hôte par variable, Copilot sans PAT) **Workflow CI classique pour les deux hôtes** (`ci/skraft-design.yml`, YAML GitHub Actions écrit à la main) : entrée `host: claude | copilot`, `claude` par défaut. Branche Copilot : `npm install -g @github/copilot@1.0.111` épinglé, plugin par `--plugin-dir` sur le checkout de skraft-plugin (`copilot plugin install owner/repo:path` une fois le plugin sur `main`, aucune option de branche vue), secret `COPILOT_GITHUB_TOKEN` (PAT fine-grained « Copilot Requests » ; le `GITHUB_TOKEN` d'Actions n'ouvre pas Copilot) et `GH_TOKEN` = jeton du workflow pour le `gh` du moteur, `copilot -p … --no-ask-user --allow-tool …` (liste explicite, jamais `--allow-all`), `--output-format json`. Inchangés : consentement (`ci-consent.mjs`), réponse (`ci-reply.mjs`), contrôle de fin (`ci-check.mjs`), artefact. Ligne « non mesuré » dans `host-verification.md` jusqu'au premier run.
- [ ] 44. (remplacé par 81) Mesurer une fois la branche Copilot du point 43 sur microcks-foundry (consomme des requêtes premium Copilot : seulement avec accord) : agents lancés sous `skraft-design:<agent>`, syntaxe `--allow-tool` qui couvre les outils MCP, arrêt propre quand le moteur attend une réponse.
- [ ] 45. **Version GitHub Agentic Workflows** (`.github/workflows/skraft-design.md` compilé par `gh aw compile` en `.lock.yml`, pour microcks-foundry ; `engine: claude`, `engine: copilot` possible avec le même fichier). Mesuré avec gh-aw v1.2.2 : un serveur MCP stdio lancé par `node` est refusé par la passerelle, et l'agent est en lecture seule (mode strict). Prérequis :
  - [ ] 45a. Transport HTTP du serveur MCP de skraft-design (`http://localhost:<port>/mcp`), lancé dans une étape sur le runner (où sont `git`, `gh` et le jeton en lecture), testé en vrai processus.
  - [ ] 45b. Mode de publication « safe outputs » dans le moteur : il commite et écrit titre, corps ou commentaire dans des fichiers, puis dit quel safe output appeler (`create-pull-request` brouillon, `push-to-pull-request-branch` sur la PR qui a déclenché le run, `add-comment`) ; journal gardé entre deux runs (`cache-memory` / `repo-memory`, à mesurer). Limite : `push-to-pull-request-branch` ne vise que la PR qui déclenche ; une réponse sur l'issue ne la déclenche pas.
  - [ ] 45c. Sonde sur une branche du fork (jamais `main`) : outils de skraft-design visibles derrière la passerelle, un agent du plugin lancé par le moteur `claude`, PR brouillon ouverte par `create-pull-request` depuis les commits de l'agent. Brouillon déjà écrit : scratchpad `aw-probe/.github/workflows/probe.md` (compile en mode strict une fois le checkout `persist-credentials: false`). Demande le secret `ANTHROPIC_API_KEY` sur le fork (absent aujourd'hui).

## skraft-deliver : design léger avant DISTILL, sans blocage

- [x] 46. (fait : f85abd80, 9b28b4ed ; les hypothèses du brief remplacent `architecture-questions` : affichées à la personne, réponse par REVISE) **Étape `light_design`** dans skraft-deliver, seulement en mode `absent` (aucun brief fusionné). Agent `deliver-light-designer` (palier `standard`) : lit l'issue, la context map et son glossaire sur la base fusionnée, les dossiers des contextes touchés, le code des composants. Produit un brief léger : composants cités par leur racine (vérifiés comme au lot 4), contexte, cas d'usage / agrégats / interfaces avec les noms du glossaire, critères groupés en scénarios, questions ouvertes par le mécanisme partagé `architecture-questions`. Brief commité dans la PR de livraison, retiré à la livraison (comme `retireBrief`). Pas de lentille : contrôles du moteur et question à une personne au moindre doute. Toujours actif en mode `absent`, sans réglage de configuration. Change la règle « une livraison ne fait jamais RESEARCH ni DESIGN » (skill, doc `standalone-plugins.md` et le test qui l'affirme).
- [x] 47. (fait : f85abd80, d133bff6) **ADR écrits par le design léger**, présentés à la personne puis créés. Contrôles du moteur :
  - [x] 47a. Déjà en place, à garder sur l'étape : `adrFailures` (contenu : pas de version, de fichier de code, de critère, de ticket, d'autre ADR hors `Supersedes`/`Amends`, `decision:` en une phrase ; statut de l'ensemble fermé, `Proposed` tant que non ratifié ; ADR de la base : seules les lignes de statut changent, jamais supprimé).
  - [x] 47b. Ratification posée par le moteur, pas par l'agent : chemin + ligne `decision:`, ACCEPT / AMEND (raison) / STOP, chat natif `by: 'decide'`, en CI `architecture-questions` + `/skraft-answer` d'un auteur avec droit d'écriture. Puis `acceptOnMerge` avec `ratified_by: "delivery PR merge"`.
  - [x] 47c. Empreinte : SHA-256 du texte accepté journalisé ; une étape suivante (DISTILL, DELIVER, reprise de revue) qui le modifie est refusée.
  - [x] 47d. Périmètre d'écriture de `light_design` : `docs/adr/` et le brief léger seulement ; jamais `docs/architecture/` (context map, glossaire, documents partagés = skraft-design).
  - [x] 47e. Lien brief ↔ ADR : chaque ADR écrit par l'étape est cité par au moins un critère ; chaque ADR cité est `Accepted` sur la base fusionnée ou ratifié dans ce run.
  - [x] 47f. Numéro libre sur la base fusionnée et sur les branches `design/*` ouvertes (liste déjà lue pour `architecture-concurrent`).
- [x] 48. (fait : bc7a1f09) **Aucun blocage : une question au lieu d'un refus.** Question unique `light-design-escalation`, qui liste tous les cas détectés sans modèle : ADR qui remplace ou amende un ADR accepté, contexte absent de la context map, plus de deux ADR, story trop grosse (garde-fou de taille, seuils sur critères / cas d'usage / composants). Options :
  - CONTINUE : le design léger va au bout (remplacement autorisé avec ratification, l'ancien passe `Superseded by ADR-NNN` ; nouveau contexte nommé dans le brief, context map non modifiée, écart signalé dans la PR « à enregistrer avec skraft-design » ; taille acceptée).
  - DESIGN : livraison en pause (pas arrêtée), le message dit de lancer skraft-design sur l'issue ; à la reprise, le moteur relit la base fusionnée : brief arrivé → mode brief, `light_design` sauté ; sinon la question revient (attendre / continuer).
  - STOP : fin.
  - skraft-deliver ne lance pas skraft-design lui-même (plugins indépendants) ; en CI, même question en commentaire.
- [x] 49. (fait : bc7a1f09 ; seul un dépôt illisible par Git refuse encore) Les arrêts actuels de la livraison deviennent des questions, même pause et même reprise : `architecture-stale` (DESIGN / CONTINUE sans brief / STOP), corps d'issue modifié (REDESIGN devient une pause), `architecture-unmerged` (pause « en attente de fusion »).

## CI de skraft-design : questions en commentaires

- [x] 50. (fait) Chaque question d'un run en CI dans son propre commentaire (marqueur avec sa clé), sur la PR brouillon si elle existe, sinon sur l'issue ; jamais réécrit, sauf pour dire qu'elle a reçu sa réponse. Le corps de la PR garde l'état courant : la question en attente (lien vers son commentaire) et un tableau « Décisions » de toutes les questions et réponses, rendu depuis le journal. Raison : un corps ou un commentaire réécrit efface l'historique et ne notifie personne.

- [x] 51. (fait : adc1a657) Le commentaire d'une question répondue et les décisions de la PR nomment l'auteur de la réponse (login vérifié par la forge, journalisé avec la réponse).
- [x] 52. (fait) Les questions propres à skraft-design (stories bloquées, branches concurrentes, conflit de REFRESH) rédigées dans la langue de la story à partir de leurs faits. Restent en anglais : plafond de revue et environnement (partagés avec skraft-deliver).

## skraft-deliver en CI, comme skraft-design

- [x] 53. (fait : 10a03592, eb2c94ca) Lot 1 : cœur CI partagé (modules CI de skraft-design rendus partagés), `mode: interactive | ci` au démarrage d'une livraison, questions en commentaires (issue de la story avant le premier commit, puis PR brouillon), auteur et réponse marqués.
- [x] 54. (fait) Lot 2 : rendu structuré FR/EN des questions de la livraison : `design_wait`, `light_design_review` (ADR, hypothèses, raisons), `scenario-review` (scénarios, groupes, commit rouge, extrait de la trace), `blocked`, plafond de revue, `architecture-refresh`.
- [x] 55. (fait, pas encore lancé sur une forge) Lot 3 : drivers `ci-reply` / `ci-check` / `ci-consent` et workflow `ci/skraft-deliver.yml` (restauration par run, réponse vers `deliver/issue-<n>`, secret `SKRAFT_DELIVER_JOURNAL_KEY`, section chaîne d'outils à compléter, `timeout-minutes` haut), doc FR/EN. PR finale : `publish.draft` garde son sens ; portes humaines gardées.
- [ ] 56. Lot 4 : mesurer le mode dev dans une vraie session interactive (à lancer soi-même).
- [ ] 57. Lot 5 : mesurer une vraie livraison CI sur le fork microcks (#2), JDK 21 + Maven + Docker, avec accord (coût).
  - [x] 57a. Préparé (2026-11-26) : branche poussée (c393707f), variable `SKRAFT_PLUGIN_REF=feat/standalone-design-deliver` et secret `SKRAFT_DELIVER_JOURNAL_KEY` sur le fork, `fc5ab1c` sur `main` du fork (workflow avec setup-java 21, `skraft-deliver-config.json` sans `publish`, `.gitignore`). Copie locale remise sur `main`, run dev archivé (`archive/deliver-issue-2-dev`, `~/Projets/archives/`).
  - [ ] 57b. `ANTHROPIC_API_KEY` sur le fork (à poser par l'utilisateur), puis `gh workflow run skraft-deliver -f issue=2` et suivi.
- [x] 57c. Consentement CI aligné : deliver le garde dans `skraft-deliver-config.local.json` (ee19e2a6) ; design le garde dans `~/.skraft-design/config.json` pour le dépôt, lu désormais par-dessus le `publish` du fichier d'équipe et sous le fichier local (commit local `874b4107`, les deux plugins). Docs EN/FR, `docs/v2/standalone-plugins.md` et commentaire du YAML design mis à jour. Écrire un fichier local dans la copie de travail du design écarté (#669 ; un fichier non suivi compterait comme un changement).
- [x] 57d. Configuration unifiée (4f1e606b, remplace la partie moteur de 874b4107) : design et deliver lisent `skraft-config.json` et `skraft-config.local.json`, le consentement est gardé dans le fichier local (inscrit dans `.gitignore`) par `keepConsents`, pour un poste comme pour le CI ; la couche `repositories` du fichier du home est supprimée ; un fichier resté sous son ancien nom est refusé avec une raison fixe. Les fichiers du home (`~/.skraft-design/config.json`, `~/.skraft-deliver/config.json`) restent. À faire après le push : skwad renomme ses fichiers et réinstalle son YAML (`ci-install --force`). Évaluations des skills/agents deliver périmées par le renommage : aucune relancée sans accord.

## Reviewer CI : vérifier le résultat, pas le processus

Contraintes : `.copilot-tracking` n'est jamais commité (aucun journal en CI) et tous les devs ne passent pas par skraft. Donc aucune vérification du processus (journal, commits rouges, signatures, provenance) ; même barre pour toute PR, skraft ou non, à partir du dépôt seul. On ne peut pas prouver qu'une PR vient de skraft (corps éditable) : pas de marqueur qui dispense de revue.

- [x] 58. Étage 1, déterministe, sans modèle, toute PR (`pull_request`, `concurrency` par PR) : **les tests de la PR échouent sur la base et passent sur le HEAD** (l'esprit du rouge, sans historique ; un test qui ne compile pas sur la base est « non concluant », dit tel quel). Premier morceau à faire. **Fait (2026-12-01, local), code de sortie seul (décision de l'utilisateur)** : `ci/skraft-pr-tests.yml` dans skraft-deliver, écrit par `ci-pr-tests-install` ; `ci-pr-tests --base <branche>` lance `commands.test` de chaque composant sur la PR puis, s'il passe, sur la base (worktree `.copilot-tracking/skraft-pr-tests/base` + fichiers de la PR sous `paths.tests`). Verdicts : proved, passes-on-base, fails-here, not-run (job en échec), no-tests, not-examined. JUnit écarté : le rapport du lanceur de Node (22.22.2) ne nomme pas le fichier d'un test (mesuré). Non mesuré sur un runner. Plus tard si trop grossier : verdict par test via rapports, outil par outil.
- [x] 59. Étage 1 : intégrité des `.feature` existants (scénario supprimé, `Then` retiré, exemple changé → signalé à un humain). **Fait (2026-12-01, local)** : `ci-pr-scenarios --base`, étape du même workflow `skraft-pr-tests.yml`, avant les tests. Scénario identifié par feature + titre ; `Then` avec `And`/`But`/`*`, tableau et doc string ; lignes d'`Examples`. Signale seulement, ne fait pas échouer. Gherkin anglais seul : autre `# language:` nommé, non comparé.
- [ ] 60. Étage 1 : mutation sur les lignes changées seulement si le projet donne la commande (skraft n'en tient aucune), sinon « non examiné » ; convention et référence d'issue sur le titre de PR (un squash ne garde que lui). Ne pas relancer build/test/format du `ci.yml` du projet. **Titre fait (2026-12-01, local)** : décision de l'utilisateur, juger ce que la fusion gardera ; `ci-pr-messages --pull-request`, workflow à part `skraft-pr-messages.yml` (déclenché aussi sur `edited`). Mesuré sur le fork : squash `COMMIT_OR_PR_TITLE` + `COMMIT_MESSAGES`. Les PR de design `[EP-001] …` échoueraient ce contrôle. Reste, reporté par l'utilisateur (2026-12-01) : la mutation sur les lignes changées (lancer `commands.mutation` si le projet en a une, liste des fichiers changés dans un fichier, job en échec si la commande échoue). Titres des PR de design et deliver mis à la convention (c1436a84) : `docs: …` / `feat: … (#issue)` ; prompt du writer inchangé (72 caractères visés, coupé si le préfixe dépasse) — à revoir avec une éval Vally, sur accord.
- [ ] 61. Étage 2, LLM, avis seulement : graphe `pr-review.skraft.dot` dans skraft-deliver qui rejoue les lentilles existantes + réfuteur sur la PR, un commentaire marqué unique. Sources : issue liée (`Refs #n`) et ADR acceptés ; une lentille sans source dit « not examined ». Jamais bloquant (injection de prompt dans le diff).
  - [ ] 61a. Commentaires en ligne dans la PR (étages 1 et 2) : publiés par le moteur, jamais par un agent (élargir ce que le moteur écrit sur la forge). GitHub : une review `COMMENT` par `gh api …/pulls/{n}/reviews` (jamais `REQUEST_CHANGES` / `APPROVE`) ; Azure DevOps : `az devops invoke` sur `pullRequestThreads` avec `threadContext`. Règles :
    - seulement les lignes des hunks du diff (sinon 422 et toute la review refusée) ; un constat hors diff va dans la synthèse ;
    - seulement les constats confirmés (pas les réfutés) ;
    - empreinte par constat (lentille, fichier, règle) : pas de repost au push suivant, fil résolu quand le constat disparaît (GraphQL `resolveReviewThread`) ;
    - au plus 10 en ligne, par sévérité, le reste dans la synthèse ;
    - texte rendu inerte (pas de `@`, pas de lien hors dépôt, pas d'image) ;
    - PR de fork : publication dans le job `workflow_run`, à partir des constats déjà calculés ;
    - les constats déterministes de l'étage 1 en premier (« ce test passe déjà sur la base ») ; blocs ```suggestion``` réservés aux corrections mécaniques.
- [ ] 62. Étage 2 : PR de fork sans secrets → sur label posé par un mainteneur via `workflow_run`, diff lu comme donnée ; jamais `pull_request_target` avec checkout du code. Limité à un label ou à des chemins (coût).
- [ ] 63. Étage 2 : mesurer avant d'y croire, PR piégées (test d'acceptation affaibli, mock menteur, import qui traverse une frontière) et taux de détection publié ; reste en avis tant qu'il n'a pas été vu échouer.
- [ ] 64. Plus tard : audit de dérive hebdomadaire sur `main` (ADR acceptés et context map confrontés au code), seul endroit où un LLM voit ce que les lentilles par story ne voient pas.

## Pilotage par le board : le conducteur

Décidé le 2026-11-28. Le board est la consigne, le journal la réalité. Un workflow GitHub Actions classique, **sans modèle** (le « conducteur »), compare les deux pour chaque carte et fait un seul pas ; relancé sans risque (les moteurs refusent les doublons). gh-aw seulement pour le backlog, où il existe déjà. Restent humains : prioriser (Ready), répondre (`/skraft-answer`), fusionner ; jamais d'auto-merge de la PR d'architecture.

Colonnes : Inbox → Backlog → **Ready** (seule colonne posée par une personne) → Designing / Delivering → Needs answer → Design review → In review → Done.

- [ ] 65. Mesurer sur le fork microcks-foundry : statuts d'issue (preview) synchronisés avec la colonne, et `issues: status_changed` qui déclenche Actions quand on déplace une carte (dépôt personnel, statut « Ready » à soi, `sender`). Sinon : réveil planifié seul (15 min) et clé avec le scope `project`.
- [x] 66. Commande déterministe `ci-design-state` dans les moteurs, testée comme les pilotes CI : cinq états pour une issue ou son parent (conçu et frais, en cours, périmé, livré, absent). Ne pas réécrire ce contrôle dans le YAML. **Fait (04663927, local)** : dans skraft-design seul (`ci-design-state.mjs --issue N`). Ordre : issue fermée → livré ; dernière branche de run de l'issue ou d'un parent (GraphQL `parent`, 8 niveaux, mesuré gh 2.102.0 sur le fork) sur le distant et PR non fusionnée → en cours ; sinon brief fusionné. Une issue avec stories répond pour ses stories ouvertes, la moins conçue d'abord.
- [x] 67. Conducteur en **mode fantôme** : il écrit ce qu'il ferait (résumé du job), ne lance et ne déplace rien. Réveils : événement (carte, PR fusionnée, run terminé) et planifié. Lance par `gh workflow run` (le `GITHUB_TOKEN` déclenche `workflow_dispatch`). **Fait (75d55715, local), réveil planifié + à la main seulement** : `ci-conduct.mjs --summary`, YAML `ci/skraft-conductor.yml` écrit par `ci-conduct-install.mjs`, secret `SKRAFT_BOARD_TOKEN`. Décisions : story → toujours délivrée (design fusionné, absent = design léger, périmé = la livraison demande) ; issue avec stories → design tant qu'une story ouverte est sans design ou périmée ; attente si un run est en cours ; `blocked` si une branche de run fusionnée est restée sur le distant (`run-exists`). Board lu côté issues (GraphQL paginé, champ `Status`) : NON MESURÉ avec un jeton `read:project` (le jeton local ne l'a pas) ; YAML jamais lancé sur un runner. Réveil par événement : reste au point 65. Coût : un réveil toutes les 15 min ≈ 2 900 min/mois sur un dépôt privé.
- [ ] 68. Le conducteur agit. Règles :
  - [x] 68a. (2026-12-01, local) Mode `act` (variable `SKRAFT_CONDUCTOR_MODE`, `shadow` par défaut) : `gh workflow run` par carte après les garde-fous, `launch-failed` sans arrêter les autres ; `run-name` ajouté aux workflows design/deliver (`skraft-deliver issue #N`…) et une carte attend tant qu'un run en file ou en cours nomme son issue. Non mesuré : `display_title` sur un runner, lancement avec le jeton du workflow, lecture du board. Reste de 68 : carte PRD → label (crédits Copilot), « Ready est une demande » (DoR, stories bloquantes, droits) avec retour en Backlog — demande d'écrire sur le board (72).
  - carte PRD en Ready → label `skraft:prd-slicer` (crédits Copilot : seulement avec accord) ;
  - épique en Ready sans design → `skraft-design` ;
  - story en Ready, design fusionné et frais, ou story seule → `skraft-deliver`, **sans question à Ready** (décidé : la question est déjà `light-design-review`, réponse `DESIGN`) ;
  - story dont le design est en cours → attend ;
  - Ready est une demande : Definition of Ready, stories bloquantes, budget, droits de la personne ; refus → retour en Backlog avec un commentaire qui dit pourquoi.
- [x] 69. Champ « Design » sur la carte (décidé) : `auto` par défaut, `complet` (design tout de suite, sans design léger payé pour rien), `léger`. **Fait (ebba0867, local)** : valeurs anglaises `auto` (défaut, ou vide), `full`, `light` ; autre valeur → carte bloquée. Lu sous alias GraphQL avec la colonne : non mesuré avec un jeton `read:project`.
- [ ] 70. Enchaînement sur `DESIGN` (décidé) : réponse `DESIGN` à `light-design-review` → le conducteur lance `skraft-design` sur la story ; à la fusion de la PR d'architecture il poste lui-même `RESUME` (seule réponse qu'il donne : les deux décisions sont d'une personne). À voir : `ci-reply` n'enregistre que l'auteur qui a le droit d'écriture.
- [ ] 71. Après la fusion d'une PR d'architecture : répartiteur, seulement les stories en Ready et débloquées (liens « bloqué par » du slicer), une livraison à la fois par bounded context, limite globale ; une PR de livraison fusionnée lance la suivante. **Fait en partie (2026-12-01, local)** : « bloqué par » (43099b65, champ GraphQL `blockedBy` mesuré sur des issues sans dépendance) ; une livraison à la fois par contexte métier, contextes tirés des documents cités par le brief fusionné (95657b29) ; limite globale = garde-fou `SKRAFT_CONDUCTOR_RUNNING_RUNS`. Reste : « une PR de livraison fusionnée lance la suivante » = réveil sur événement (65).
- [ ] 72. Miroir du board depuis le journal : Needs answer avec le lien du commentaire, champs coût et durée ; run planté → carte bloquée avec le lien du run, une seule relance automatique.
- [ ] 73. Garde-fous avant de laisser agir : plafond par jour, limite de runs en cours, interrupteur général (variable du dépôt) ; **séparation en deux jobs (outbox)** : job du modèle en lecture seule, job sans modèle qui publie et refuse hors `design/*`, `deliver/*` et commentaires marqués. Prérequis, pas bonus (le texte d'une issue part dans les prompts). Rejoint 45b.
  - [x] 73a. Garde-fous du conducteur (fantôme, 2026-12-01) : variables du dépôt `SKRAFT_CONDUCTOR_PAUSED` (défaut false), `SKRAFT_CONDUCTOR_DAILY_LAUNCHES` (5, de 1 à 100 : runs de `skraft-design.yml` et `skraft-deliver.yml` créés ce jour UTC, qui que ce soit qui les lance), `SKRAFT_CONDUCTOR_RUNNING_RUNS` (2 : runs non terminés de ces deux workflows). Une carte au-delà → `held` avec le garde-fou qui la retient ; les cartes prennent les lancements restants par numéro croissant ; une valeur hors limites fait échouer le job (`invalid-request`, la variable nommée, la valeur jamais répétée). Runs lus par `gh api --paginate --slurp …/actions/workflows/<file>/runs?created=>=<veille>` ; mesuré gh 2.102.0 : `status` `completed`, `created_at` UTC, 404 pour un workflow absent (lu comme aucun run). Non mesuré : un run en cours, le compte sur un runner.
  - [ ] 73b. Séparation en deux jobs (outbox) de `skraft-design.yml` et `skraft-deliver.yml` : job du modèle en lecture seule, job sans modèle qui publie et refuse hors `design/*`, `deliver/*` et commentaires marqués (rejoint 45b). Prérequis avant que le conducteur agisse.
- [ ] 74. Journal durable : l'artefact est gardé 30 jours, une question plus vieille perd son run.
- [ ] 75. Plus tard : un « changes requested » sur une PR devient l'instruction de reprise du moteur ; gh-aw pour design et deliver une fois l'outbox faite (45a, 45c).
- Tranché (2026-11-30) : le conducteur vit dans le moteur de skraft-design seul (`ownedBySource`), parce que la synchronisation traduit les noms et qu'un YAML nomme un seul moteur. À trancher : crédits Copilot pour le backlog en CI (`skraft-prd-slicer` et `skraft-refine` sont en `engine: copilot`, `skraft-refine` tourne sur chaque nouvelle issue).
- [ ] 84. Mesurer la lecture du board sur le fork microcks-foundry avec un jeton qui lit les projets. Préalable (utilisateur) : `gh auth refresh -h github.com -s read:project`. Aujourd'hui seul le refus est mesuré (`INSUFFICIENT_SCOPES`, gh 2.102.0). Vérifier la forme réelle de la réponse (`projectItems`, `fieldValueByName(name: "Status")`, cartes archivées, pagination `--paginate --slurp`), un board d'utilisateur et un board d'organisation, un jeton classique contre un jeton à permissions fines ; corriger `infrastructure/architecture/board.mjs` et son commentaire de mesure si la réponse diffère.
- Mesuré sur un runner (2026-12-01, PR freecompub/microcks-foundry#8, branche `ci/skraft-conductor`) : `skraft-pr-messages` lit les réglages de fusion avec le jeton du workflow (`pull-requests: read`) et ne garde que le commit unique ; `skraft-pr-tests` lit la base (`fetch-depth: 0`, `merge-base` sur `refs/remotes/origin/main`) et les deux étapes passent (aucun test ni `.feature` changé). Push direct sur `main` du fork refusé par le contrôle de session : tout passe par cette PR, à fusionner par l'utilisateur.
- [ ] 85. Premier run du conducteur fantôme sur un runner (fork). Préalables : push de la branche (accord de l'utilisateur), `ci-conduct-install` sur le fork, secret `SKRAFT_BOARD_TOKEN` posé par l'utilisateur, variable `SKRAFT_PLUGIN_REF`. Lire le résumé du run, le comparer au board ; vérifier que le jeton du workflow seul échoue bien avec la raison fixe. Lever ensuite l'avertissement « pas mesuré sur un runner » des docs.
- [x] 86. Réveil planifié retiré totalement (décision de l'utilisateur, 2026-11-30) : `workflow_dispatch` seul, le conducteur ne tourne que lancé à la main (onglet Actions ou `gh workflow run skraft-conductor.yml`). La variable `SKRAFT_CONDUCTOR_SCHEDULE` (b617bd17) est annulée par le commit suivant : elle laissait le cron et une ligne « ignoré » toutes les 15 min dans l'onglet Actions. Un réveil revient avec le conducteur qui agit (68 et suivants) : sur étiquette `ready` et événements (PR fusionnée, run terminé, issue fermée), un passage planifié par jour au plus en filet, à décider alors.
- [ ] 87. Après le push de la branche : skwad renomme ses fichiers de configuration (`skraft-deliver-config.json` fusionné dans `skraft-config.json`) et réinstalle son YAML avec `ci-install --force` ; chaque push change sa CI, puisqu'il clone cette branche à chaque run.
- Point d'arrêt (2026-11-30) : le conducteur n'agit pas. Avant 68 : 84 et 85 (ne pas faire agir sur une lecture de board jamais vue en vrai), puis 73 (plafond par jour, limite de runs en cours, interrupteur général). Reste aussi de 67 : le réveil par événement (carte déplacée, PR fusionnée, run terminé), suspendu au point 65.
- Ordre (revu le 2026-11-30) : 66 et 67 faits ; ensuite 84, 85, puis 73, 68 à 72 ; 65 dépend d'où vit le tableau (GHE `byb.ghe.com` : à lancer par l'utilisateur, sinon réveil planifié). Le lot 5 n'est plus un préalable.

### Lu chez skwad (freecompub/skwad, 2026-11-28) : faits, pas encore de décision

Le dépôt github.com est une copie : aucune exécution ni PR n'y est visible, la CI tourne sur `byb.ghe.com`. Lu dans le code, pas dans des runs.

- Hôte Copilot en CI sans clé ni PAT : `COPILOT_GITHUB_TOKEN: ${{ github.token }}` + permission `copilot-requests: write`, `@github/copilot@1.0.115`, `copilot plugin marketplace add` puis `plugin install`. Corrige le point 43 (je supposais un PAT). Mesuré sur une organisation GHE.com ; pas sur un compte personnel github.com.
- Job `scope` séparé (autorisation write/maintain/admin, recherche de branche) avant le job lourd ; préfixe `/skraft-answer design|delivery` pour router une réponse vers un seul workflow.
- `SKRAFT_FORGE_TOKEN` : le jeton Actions ne peut pas ouvrir de PR dans ce dépôt ; ce jeton déclenche aussi d'autres workflows, contrairement à `GITHUB_TOKEN`.
- Deliver : pousse les commits, garde `ci-head`, bundle si le push échoue, `--deny-tool='shell(rm:*)'`, PR non brouillon à la fin.
- Backlog : `skraft-slice` (gh-aw, Copilot, `strict: false`) produit UNE PR de plan ; sa fusion publie les issues (`skraft-slice-publish.yml`, sur `push` de `plan.json`, idempotent). `skraft-refine` (gh-aw) à l'ouverture d'une issue.
- Absent : tableau, enchaînement design → deliver, contrôle « déjà conçu », plafonds.
- À reprendre dans nos modèles `plugins/*/ci/` : variante Copilot, job `scope`, push + `ci-head`. Défaut de nos modèles vu au passage : `skraft-design.yml` sort en erreur sur toute réponse destinée à deliver.
- Fragilités de skwad : plugin cloné sur une branche mouvante (`feat/standalone-design-deliver`) ; jeton forge dans l'environnement du job où tourne le modèle ; le préfixe contredit la réponse à recopier écrite par le moteur.

## CI standard : un fichier identique, installé par commande

Décidé le 2026-11-28 (demande : « quelque chose de standard avec une intégration facile dans d'autres projets github »). Remplace la retouche des modèles à copier. Constat : nos modèles font 165 et 178 lignes que chaque projet copie puis modifie (skwad : 235 lignes, déjà divergent) ; leur logique est du bash dans du YAML, sans test.

Principe : le fichier de workflow est **le même, octet pour octet, dans tous les projets**. La logique vit dans le plugin, en commandes testées ; ce qui varie d'un projet à l'autre sort du fichier. Une correction arrive avec la version du plugin, sans toucher au projet. Ne modifie que skraft-design et skraft-deliver (moteur source dans skraft-design, copié par `standalone-engine.mjs --sync`).

- [x] 76. Commandes CI dans le moteur, en TDD (entrée par le cas d'usage, pilotes dans `drivers/cli/`, limites de lint), à côté de `ci-reply`, `ci-consent`, `ci-check` :
  - [x] 76a. `ci-scope` : ce commentaire est-il une réponse pour ce workflow, son auteur a-t-il le droit d'écriture (admin, maintain, write), quelle branche reprendre. Une réponse pour l'autre workflow s'arrête sans erreur et sans rien installer (corrige `skraft-design.yml`, qui sort en erreur sur toute réponse destinée à deliver).
  - [x] 76b. Routage **sans préfixe** : lire le marqueur caché de la dernière question en attente (`skraft-design:question:v1` ou `skraft-deliver:question:v1`) sur l'issue ou la PR. On répond `/skraft-answer CONTINUE`, comme le moteur l'écrit. Le préfixe `design` / `delivery` de skwad reste accepté.
  - [x] 76c. `ci-restore` : artefacts non expirés du run (pagination), dépaquetage. Choix **par contenu, pas par date** (décidé le 2026-11-30) : parmi les artefacts de ce nom, garder celui dont le `ci-head` est la tête de la branche ; aucun ne correspond : refuser. Raison : en CI le checkout est neuf, `run-identity.mjs` ne voit aucun journal et un second lancement de la même story reprend le slug `issue-<n>`, donc deux artefacts de même nom ; les métadonnées GitHub de l'artefact n'aident pas (ces runs tournent sur la branche par défaut) ; le modèle actuel prend `per_page=1` sans regarder date ni expiration. Deux stories différentes, design et deliver, deux dépôts : déjà distingués par le nom. À vérifier d'abord : ce que le moteur pousse déjà lui-même.
  - [x] 76d. `ci-run` : écrit la consigne (lancement ou reprise) et la ligne de commande de l'hôte choisi, avec sa liste d'outils permis ; refuse un lancement quand la branche du run existe déjà. Le YAML ne contient plus ni consigne ni liste d'outils. Relivrer une story en CI (décidé le 2026-11-30) : le refus reste tant que la branche existe ; pour relivrer, supprimer la branche ou fermer sa PR, comme skwad. La numérotation `-run-<k>` du moteur n'est donc pas atteinte en CI.
  - [x] 76e. `ci-keep` : nom de l'artefact, `ci-head`, bundle des commits non poussés si le push échoue.
- [x] 77. Les deux YAML amincis (`plugins/skraft-design/ci/skraft-design.yml`, `plugins/skraft-deliver/ci/skraft-deliver.yml`) : deux jobs (tri léger, puis job lourd), plomberie seulement, actions `actions/*` épinglées par SHA. Remplace le point 43.
- [x] 78. Ce qui varie sort du fichier :
  - hôte : variable de dépôt `SKRAFT_HOST` (`claude` | `copilot`). Copilot : `COPILOT_GITHUB_TOKEN: ${{ github.token }}` + `copilot-requests: write`, CLI épinglée, sans clé ni PAT (lu chez skwad) ; Claude : `ANTHROPIC_API_KEY` ;
  - version du plugin : variable `SKRAFT_PLUGIN_REF`, un tag, jamais une branche (skwad clone `feat/standalone-design-deliver` : chaque push ici change sa CI) ;
  - serveur GitHub : déduit de `github.server_url` (github.com ou GHE.com), rien en dur ;
  - chaîne d'outils : action locale du projet `.github/actions/skraft-toolchain/action.yml`, lancée seulement si elle existe (`hashFiles`). À mesurer au premier run ;
  - jeton forge : secret optionnel `SKRAFT_FORGE_TOKEN` ; sans lui, le jeton Actions.
- [x] 79. `ci-install` : écrit les fichiers dans `.github/workflows/` du projet et liste les secrets et variables à poser. `ci-install --check` : dit si les fichiers du projet ont dérivé de ceux du plugin. Intégration d'un projet : lancer la commande, poser la clé de journal, ajouter l'action de chaîne d'outils pour deliver.
- [x] 80. Doc EN et FR (`docs/v2/standalone-plugins.md`, `how-to/design-then-deliver.mdx` et son jumeau) : l'installation par commande remplace « copiez ce fichier ».
- [ ] 81. Mesurer par un vrai run, par hôte. Copilot : seulement avec accord (crédits) ; `copilot-requests: write` est lu chez skwad sur une organisation GHE.com, pas mesuré sur un compte personnel github.com (fork microcks). Remplace le point 44. Le lot 5 (57b) peut passer par Copilot si la clé Anthropic n'est pas posée.
- [ ] 82. Plus tard : enveloppe « reusable workflow » de 12 lignes pour les organisations ouvertes. Pas la base : une organisation qui restreint les actions la refuse (skwad note que `microsoft/apm-action` y est interdite), et le fichier doit vivre à la racine de skraft-plugin.
- [x] 83. Le conducteur (points 65 à 75) suit le même moule : un troisième fichier écrit par `ci-install`, sa logique en commande du moteur. **Fait avec 67** : troisième fichier, mais écrit par sa propre commande `ci-conduct-install` (le cas d'usage de `ci-install` installe maintenant n'importe quel workflow fourni).
- Hors de ce chantier : le backlog. Il a son standard gh-aw (`gh aw add`, `aw.yml`) et `skraft-backlog` n'est pas à modifier. La PR de plan de skwad (`skraft-slice` : une PR, sa fusion publie les issues) mériterait d'y remonter : à décider par l'utilisateur.
- Reste hors du YAML standard tant que l'outbox n'est pas faite (73) : le jeton forge est dans l'environnement du job où tourne le modèle.
- Ordre : 76, 77 + 78, 79, 80, puis 81 avec accord. Ensuite 66, 67, 73, 68 à 72.
- En attente : accord de l'utilisateur pour démarrer le lot A (plan de développement ci-dessous).

### Plan de développement de la CI standard (écrit le 2026-11-30)

Lu dans le code avant d'écrire ce plan :
- Le moteur ne lance que `git`, `gh` et `az`, et aucun `node` enfant. Donc `ci-run` écrit la consigne et les arguments de l'hôte, et c'est le YAML qui lance `claude` ou `copilot` ; `ci-restore` ne lance pas `unzip` : il passe par `gh run download`, qui dépaquette.
- `drivers/cli/standalone-run.mjs` est « ownedByBoth » (`scripts/standalone-engine.json`) : chaque commande est une ligne à écrire dans les deux fichiers. Le reste (cas d'usage, pilotes `ci-*.mjs`, adaptateur `gh`) est écrit dans skraft-design et copié par `npm run standalone:sync`.
- Le port `CodeHost` ne sait ni lister les commentaires d'une issue, ni lister les branches, ni lire les artefacts : à ajouter dans `gh-code-host.mjs` ; côté Azure, un refus à message fixe.
- Modèles de test : `tests/skraft-design/integration/hosts/ci-reply.test.mjs` (l'exécutable sur un dépôt temporaire) et `tests/skraft-design/unit/pipeline-flow/design-session.test.mjs` (cas d'usage, doubles de `tests/skraft-design/unit/support/`).
- `actionlint` n'est pas installé : rien ne teste un YAML ici. Seul un vrai run le prouve (lot G).

Corrections à ce qui était noté :
- 76c : le `ci-head` gardé doit être un **ancêtre** de la tête de branche, pas son égal. La doc demande de fusionner soi-même la branche par défaut dans la branche du run avant REFRESH ou RESUME : l'égalité refuserait ce cas. Une branche réécrite (push forcé) reste refusée.
- 78 : ajouter la variable `SKRAFT_PLUGIN_REPOSITORY` (défaut `SebastienDegodez/skraft-plugin`), sinon le lot G ne peut pas viser ce dépôt avant fusion.
- 79 : `ci-install` n'écrase pas un fichier que le projet a modifié sans `--force`.

Règle de chaque lot : un scénario rouge sur une assertion métier, vert, `npm run standalone:sync`, puis `npm run test:standalone`, `npm run lint:standalone`, `npm run standalone:check` ; un commit `feat(standalone): …` par comportement, sur `feat/standalone-design-deliver`, poussé seulement sur demande.

- [x] Lot A. Tri d'un commentaire (76a, 76b). Cas d'usage `ci-scope` ; dossier de tests `ci-replies`. Fait le 2026-11-30, commit local ea0ccbac (non poussé) : `drivers/cli/ci-scope.mjs --event --author --number --comment-file [--pull-request] [--output]`, écrit `run`, `kind`, `branch`.
  - un commentaire qui n'est pas une réponse : rien à lancer, code de sortie 0 ;
  - une réponse d'un lecteur sans droit d'écriture : rien à lancer, et rien d'autre n'est lu ;
  - une réponse sur une PR `design/…` : reprise, avec la branche ;
  - une réponse sur une PR `deliver/…` reçue par design : rien à lancer, code 0 (le défaut actuel) ;
  - une PR venue d'un fork : rien à lancer ;
  - une réponse sur une issue : le marqueur de la dernière question en attente dit quel plugin reprend ;
  - le préfixe `design` / `delivery` de skwad : il ne route plus rien (la branche ou le marqueur de la dernière question route). ÉCART : il n'est PAS retiré de la réponse enregistrée, car une réponse libre peut commencer par « design » ; à décider avec l'utilisateur (règle étroite possible : retirer le mot seul sur la première ligne ou suivi d'une option de la question) ; **Résolu (94a38bee, local)** : le mot est retiré de la réponse enregistrée quand ce qui le suit est une réponse à lui seul (JSON, une ligne par question, une option offerte, un refus avec sa raison) ; il reste tel quel dans une prose envoyée à l'interprète.
  - limite connue : le dernier marqueur de question est lu quel que soit son auteur (le login du jeton CI ne se lit pas de façon fiable) ; un non-rédacteur peut au pire dérouter une réponse, jamais en enregistrer une ;
  - « la question est-elle encore en attente » reste à `ci-reply`, qui refuse déjà précisément ;
  - le job de tri doit extraire le projet (superficiel) et le plugin : les adaptateurs lisent le remote git et la configuration dans la copie de travail ;
  - un lancement manuel : à lancer, sans branche.
- [x] Lot B. Garder puis reprendre (76e, puis 76c). Dossier `ci-resume`. Fait : commit local `e776f9ef` (non poussé).
  - ÉCART au plan : pas de fichier `ci-head`. Le nom de l'artefact porte le commit : `<plugin>-<slug>-at-<sha>` (sha = pointe locale de la branche du run) ;
  - constat : le moteur ne pousse rien tant qu'une question est posée sur l'issue avant tout commit, donc `ci-keep` pousse lui-même la branche et relit la pointe distante ;
  - `ci-keep [--output <path>]` : écrit `name=` et `path=` ; les deux vides quand il n'y a rien à garder (pas de run, run interactif) : le YAML ne téléverse que si `name` n'est pas vide ;
  - le push échoue : les commits que le remote n'a pas partent dans `ci-commits.bundle` du dossier du run (`git bundle create … --not --remotes`), le job échoue et nomme le bundle ;
  - `ci-restore --branch <branche>` : remonte les premiers parents de la branche (20 commits), prend au commit le plus récent qui en a un l'artefact non expiré le plus récent, le déballe avec `gh run download`, puis vérifie le slug actif et le journal ;
  - refus distincts : `invalid-request` (branche d'un autre plugin), `run-present`, `history-unreadable`, `kept-runs-unreadable`, `kept-run-expired`, `no-kept-run` (jamais gardé ou branche réécrite), `download-failed`, `kept-run-unusable` ;
  - mesuré sur gh 2.102.0 : `gh api --method=GET --raw-field=name=<nom>` filtre par nom exact ; `gh run download <run> --name=<nom> --dir=<dossier>` déballe dans le dossier même et refuse d'écraser un fichier ;
  - compromis connu : si un job a gardé un état plus récent dont le push a échoué, la réponse suivante reprend l'état plus ancien qui correspond à la branche ; le job en échec est rouge et nomme le bundle ;
  - les artefacts gardés sous les anciens noms (`skraft-design-design-issue-42`, `skraft-deliver-issue-42`) ne sont plus retrouvés ;
  - Azure DevOps : refus fixe (« on GitHub only ») ; reste à vérifier sur un vrai GitHub au lot G (téléversement des fichiers cachés, `actions: read`).
- [x] Lot C. Lancer l'hôte (76d). Dossier `ci-launch`. Fait : commit local `12961d5f` (non poussé).
  - `ci-run.mjs --kind <start|resume> --host <claude|copilot> [--issue <n>] [--epic <n>] --launch-file <path>` : écrit le lancement, le programme en première ligne puis un argument par ligne ; le YAML fait `mapfile -t launch < fichier; "${launch[@]}" < /dev/null` (testé avec bash et un faux hôte). Rien n'est démarré par le moteur (il ne lance que git, gh, az) ;
  - la consigne tient sur une ligne et suit `-p`, sur les deux hôtes (avant : stdin pour Claude) ;
  - `--host` est strict : vide = refus. Le YAML pose une fois `SKRAFT_HOST: ${{ vars.SKRAFT_HOST || 'claude' }}` ;
  - refus : `unknown-host` (jamais renvoyé), `invalid-request` (ni issue ni épique, les deux, un numéro mal écrit comme `0x2A`), `run-exists` (dit : répondre à la question, ou supprimer la branche), `no-active-run`, `not-on-run-branch`, `branches-unreadable`, erreurs de forge ;
  - ce que demandent les deux plugins diffère : chacun a son `domain/architecture/ci-task.mjs` écrit à la main (ajouté à `ownedByBoth`). Design : issue ou épique. Deliver : une story ; consigne « reste sur ta branche, supprime avec git rm » ; `git rm` permis seulement à la reprise ; Copilot : `--add-dir <plugin>`, `--deny-tool=shell(rm:*)` (lu chez skwad) ; Claude : `Bash(git rm:*)` à la reprise (jumeau, non mesuré) ;
  - NON MESURÉ par un run : drapeaux Claude Code lus dans l'aide de 2.1.332 ; arguments Copilot lus chez skwad (1.0.115), drapeaux présents dans l'aide de 1.0.111 ;
  - pour le lot D : Copilot CLI a aussi `--plugin-dir` (aide de 1.0.111), qui éviterait `plugin marketplace add` + `plugin install` ; non mesuré (nom du serveur MCP à permettre ?), donc le YAML garde l'installation de skwad ; à essayer au lot G.
- [x] Lot D. Les deux YAML (77, 78). Job `scope` (plugin, Node, `ci-scope`), puis job lourd conditionné par sa sortie ; `concurrency` du job lourd par branche et non par numéro (une réponse sur la story et une sur la PR visent le même run) ; variables `SKRAFT_HOST`, `SKRAFT_PLUGIN_REF`, `SKRAFT_PLUGIN_REPOSITORY` ; action locale de chaîne d'outils ; secret `SKRAFT_FORGE_TOKEN` optionnel. Pas de test automatique : relecture, puis lot G.
  - Fait (`925a450b`, `35bd022b`, non poussés). Ajouts moteur : `ci-scope` rend `lane` (la branche du run, y compris pour un lancement à la main où `branch` reste vide) et refuse un lancement mal nommé avant toute installation ; `ci-run` rend `install` (paquet npm de l'hôte épinglé : `@anthropic-ai/claude-code@2.1.332`, `@github/copilot@1.0.115`), écrit dans `--output`. YAML : `permissions: {}` au niveau du fichier, job `scope` en lecture seule, job lourd avec `copilot-requests: write` toujours accordé ; plugin pris dans `$RUNNER_TEMP/skraft-plugin` par `git fetch --depth 1 <url> <ref>` (mesuré : tag, branche, SHA) ; identité git `github-actions[bot]` ; entrées passées en `--issue=<valeur>` ; `ANTHROPIC_API_KEY` seulement pour l'hôte claude, `COPILOT_GITHUB_TOKEN` seulement pour copilot.
  - À mesurer au lot G : `main` ne contient pas encore `skraft-design` ni `skraft-deliver` (le YAML le dit et demande `SKRAFT_PLUGIN_REF`) ; action locale absente avec `if: hashFiles` ; jeton Actions pour Copilot sur un compte personnel ; lecture du plugin hors de l'espace de travail par Claude Code ; lecture du droit d'un auteur avec `contents/issues/pull-requests: read` ; de plusieurs réponses en attente dans une même voie, GitHub ne garde que la dernière.
- [x] Lot E. `ci-install` (79). Dossier `ci-install`. Fait (`e08b6c51`, non poussé) : chaque plugin écrit son seul fichier (`.github/workflows/skraft-<x>.yml`) ; un fichier déjà identique n'est pas réécrit, même avec `--force`, fins de ligne CRLF ignorées ; `--check` échoue aussi sur un fichier absent ; `ANTHROPIC_API_KEY` listée comme requise (hôte par défaut : claude) ; un test tient la liste aux `secrets.*` / `vars.*` que lit le YAML livré ; l'en-tête des YAML nomme la commande. 20 casses à la main vues rouges, 203 tests.
  - écrit les deux fichiers, identiques à ceux du plugin, et liste secrets et variables ;
  - `--check` sur un fichier modifié : code 1, le fichier est nommé ;
  - un fichier modifié n'est pas écrasé sans `--force`.
- [x] Lot F. Doc EN et FR (80), puis `npm run docs:check`. Fait (commit docs après `e08b6c51`, non poussé) : section « 4. Run them in CI » (`#ci`) dans le how-to EN et FR (commande, secrets et variables, action locale de chaîne d'outils, lancer et répondre), avec un encart « pas encore mesuré par un vrai run » ; `docs/v2/standalone-plugins.md` : le workflow, la commande derrière chaque étape, ce qui n'est pas mesuré. `docs:check` et `docs:build` (EN + FR) passent.
- [x] Durées par étape (hors lots) : lues dans le journal (`step.started` → enregistrement, moins l'attente des réponses) au lieu de l'horloge de la commande qui enregistre ; commit local `92d4d901`. Revue de PR corrigée de même (commit local `7994eee7`, scénario `tests/skraft-deliver/unit/pull-request-review/`). Limite connue : une tentative laissée ouverte par un hôte tué compte son temps mort.
- [ ] Lot G. Mesure (81) : un vrai run par hôte sur le fork microcks, avec accord pour Copilot ; corriger ce que le run montre (action locale via `hashFiles`, `copilot-requests: write` sur un compte personnel).

Ordre : A, B, C, D, E, F, G. A à C n'ajoutent que des commandes : les YAML déjà copiés (skwad) ne changent pas de comportement.

## Ménage, à la fin

- [ ] 22. Fork microcks-foundry : issues activées, 9 labels, issues copiées #1 à #5 — garder pour les tests ou nettoyer.
