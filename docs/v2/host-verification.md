<!-- markdownlint-disable-file -->
# Vérification d'hôte Copilot — index d'évidence

Ce que le pilote Copilot suppose de l'hôte, mesuré par `eng/host-probe/copilot-probe.mjs` (hôte SDK headless, aucun appel de modèle) — [contrat du pilote Copilot](../website/i18n/fr/docusaurus-plugin-content-docs/current/explanation/architecture.md#le-contrat-du-pilote-copilot), issue #251. Chaque passage de la sonde ajoute sa section en tête, avec les versions mesurées.

## Mesures

### À mesurer — pilotes natifs de skraft-design et skraft-deliver (branche feat/standalone-native-conductor)

Le chef d'orchestre en code (`application/pipeline/host-conductor.mjs`) remplace la boucle MCP conduite par le modèle. Mesuré le 2026-12-21 par deux preuves de concept hors plugin (`.agents/skills/skraft-host-drivers/references/`) ; les pilotes eux-mêmes restent à mesurer.

| Contrôle | Hôte | Verdict | Observé |
| --- | --- | --- | --- |
| `$.agent.spawn` lance l'agent `<plugin>:<agent>` d'un plugin installé, et `turn.complete` rend son dernier message | Claude Code **2.1.353** | pass (preuve de concept, agent `general-purpose`) ; agent de plugin not measured | — |
| `$.ui.ask` pose la question exacte avec ses options ; « Other » rend le texte libre | Claude Code **2.1.353** | pass (preuve de concept) | — |
| forme du résultat de `$.ui.ask` lu par `person-dialog.mjs` | Claude Code | not measured ; couvert par le kit de `claude plugin test` | — |
| coût d'un sous-agent lu par l'écart du coût de session (agent juge, USD) | Claude Code | not measured | — |
| `ctx.agent` lance l'agent `<plugin>:<agent>` d'un plugin installé | Copilot CLI | not measured ; l'id `<plugin>:<agent>` est listé par `rpc.agent.list` (1.0.111, ci-dessous) | — |
| `session.ui.select` puis `input` depuis un workflow ; texte libre relayé tel quel | Copilot CLI **1.0.130-1** | pass (preuve de concept, 2 sous-agents, 10,5 crédits) | — |
| les événements `assistant.usage` d'un sous-agent (`agentId`, `copilotUsage.totalNanoAiu`) parviennent au workflow pendant `ctx.agent` | Copilot CLI | not measured ; absents, tout incident met le run en pause | — |
| un producteur de `ctx.step` qui lève n'est pas journalisé (un dialogue fermé est reposé à la reprise) | Copilot CLI | not measured | — |
| sans `capabilities.ui.elicitation` (`--autopilot`), le workflow s'arrête sur `ctx.pause` et reprend sur la réponse | Copilot CLI | not measured | — |
| la commande `/skraft-design` d'un mod coexiste avec un skill du même nom, même d'un autre plugin | Claude Code **2.1.353** | fail | `$.command.register` lève : « "/skraft-design" refused: it is the plugin's /skraft:skraft-design », et le hook `session.start` est sauté ; les skills s'appellent donc `sk-design` et `sk-deliver`, framework compris |
| `/reload-plugins` qui recharge à la fois le skill renommé et le mod enregistre la commande | Claude Code **2.1.353** | fail | même refus au rechargement, l'ancien nom du skill étant encore connu ; une session neuve (`claude -p "/skraft-design status"`) sert la commande |
| une commande de mod dont le nom porte deux-points (`skraft:design`) est servie | Claude Code **2.1.353** | fail | `claude -p "/skraft:design status"` part au modèle ; un nom simple répond sans modèle |
| les modèles Copilot par défaut des plugins autonomes figurent dans `client.listModels()` | Copilot CLI **1.0.130-1** | pass (compte du développeur, sans appel de modèle) | `claude-haiku-5.5`, `claude-sonnet-5.6`, `claude-sonnet-5.5`, `claude-opus-5.5`, `claude-fable-5.2`, `claude-fable-5.1`, `gpt-6-luna`, `gpt-5.6-luna`, `gpt-6.1-sol`, `gpt-6-sol`, `gpt-6-astra` : `enabled` ; `gpt-6.1-terra` : listé sans état ; `claude-haiku-4.5` écarté, fin de vie annoncée au 2026-12-14 |
| la commande Copilot `/skraft-design` est offerte à côté du skill `sk-design` | Copilot CLI | not measured | — |

### 2026-11-25 — skraft-design et skraft-deliver sous Copilot, sans appel de modèle (branche feat/standalone-design-deliver)

Mesuré par `eng/host-probe/copilot-standalone-probe.mjs` (`npm run probe:copilot:standalone`) : une session SDK headless
par plugin, `pluginDirectories` sur `plugins/skraft-design` puis `plugins/skraft-deliver`, sur un dépôt Git temporaire ;
CLI Copilot **1.0.111**, SDK 1.0.111, Node v22.22.2, linux-x64. Aucun message envoyé, aucun crédit.

| Contrôle | Hôte | Verdict | Observé |
| --- | --- | --- | --- |
| le serveur MCP du plugin démarre et liste chaque outil de son moteur (`rpc.mcp.list`, `rpc.mcp.listTools`) | Copilot CLI **1.0.111** | pass | `skraft-design` : les 9 outils `skraft_design_*` ; `skraft-deliver` : les 8 outils `skraft_deliver_*` |
| nom donné à l'agent principal pour chaque outil du serveur | Copilot CLI **1.0.111** | pass | `<serveur>-<outil>`, tirets gardés : `skraft-design-skraft_design_start`, `skraft-deliver-skraft_deliver_next` |
| chaque agent de `com.github.copilot/agents/` est listé par la session (`rpc.agent.list`) | Copilot CLI **1.0.111** | pass | sous `<plugin>:<agent>` : `skraft-design:design-reply-interpreter`, `skraft-deliver:deliver-software-engineer` ; un agent de plugin ne peut pas être l'agent principal d'une session (`Custom agent 'skraft-design:design-reply-interpreter' not found` à `createSession`) |
| chaque skill de `skills/` est listée par la session (`rpc.skills.list`) | Copilot CLI **1.0.111** | pass | les 10 skills du design et celles de skraft-deliver |
| un agent dont `tools:` nomme `skraft-design/skraft_design_precheck` (forme des descripteurs) reçoit l'outil, un agent qui en nomme un autre ne le reçoit pas | Copilot CLI **1.0.111** | pass | offert sous `skraft-design-skraft_design_precheck` ; de même pour `skraft-deliver/skraft_deliver_precheck` |
| un agent dont `tools:` nomme `skraft-deliver/skraft_deliver_repl` ou `skraft_deliver_repl_reset` les reçoit | Copilot CLI **1.0.111** | pass | mesuré à nouveau le 2026-11-26 après la correction : le serveur de skraft-deliver offre ses deux outils REPL (`offeredTools`, `STANDALONE_REPL`), un agent qui les nomme les reçoit, un agent qui nomme `view` n'en reçoit aucun ; avant, le serveur n'en exposait aucun, Claude Code compris |
| un agent dont `tools:` est une liste vide (l'interprète des réponses) ne reçoit que ce que l'hôte donne toujours | Copilot CLI **1.0.111** | pass | `tools: []` : `skill` et `sql` seuls ; sans `tools:`, les 28 outils de la session ; `tools: [view]` : `view`, `skill`, `sql` |
| un agent dont `tools:` est une liste vide sous Claude Code | Claude Code | not measured | — |

### 2026-11-25 — skraft-design sur un dépôt réel : outils MCP d'un plugin à tiret, questions en `claude -p` (branche feat/standalone-design-deliver)

Mesuré sur `freecompub/microcks-foundry`, épique #1, plugin chargé par `claude -p --plugin-dir plugins/skraft-design`
(journal `.copilot-tracking/skraft-design-runs/epic-1/`, run terminé par la PR d'architecture #6 du dépôt).

| Contrôle | Hôte | Verdict | Observé |
| --- | --- | --- | --- |
| nom des outils MCP d'un plugin dont le nom porte un tiret (événement `init` de `--output-format stream-json`) | Claude Code **2.1.325** | pass | `mcp__plugin_skraft-design_skraft-design__skraft_design_*` : les tirets du plugin et du serveur sont gardés ; la forme `mcp__plugin_skraft_design_skraft_design__…` que déclaraient les descripteurs n'existe pas |
| un sous-agent dont `tools:` nomme `mcp__plugin_skraft-design_skraft-design__skraft_design_precheck` l'appelle pendant sa tentative | Claude Code **2.1.325** | pass | `logs/precheck-research.jsonl` : un appel `failed` (2 anomalies `research-records`) puis un appel `passed`, soumission acceptée du premier coup ; `logs/precheck-design.jsonl` : 7 appels `passed` |
| les agents du plugin sont nommés `<plugin>:<agent>` et le moteur les lance par leur nom | Claude Code **2.1.325** | pass | `subagent_type: "skraft-design:design-solution-researcher"` pour l'agent `design-solution-researcher` du dispatch |
| `claude -p` n'offre aucun outil de question natif : la session hôte rapporte la question exacte et s'arrête, sans rien enregistrer | Claude Code **2.1.325** | pass | 4 questions (`pullRequest`, `architecture-exclusions`, `design-1`, `design-2`) rapportées par la session puis relayées hors session ; aucune réponse enregistrée par la session elle-même |
| en session interactive, l'hôte pose chaque question de `architecture-questions` avec ses options par l'outil natif et relaie toutes les réponses d'un coup | Claude Code | not measured | — |

### À mesurer — captures d'écran jointes par gh, commitées sur Azure Repos (branche feat/engine-repl-enforcement)

Le moteur ne commite plus les captures d'un front end sur GitHub : `gh pr create` et `gh pr edit`
les téléversent (`--attach <chemin>#<alt>`, gh lancé depuis le dossier du fichier du corps, chaque référence du corps relative à ce dossier), et le corps relu dit celles qui ne sont pas jointes. Un chemin qui contient `#` est refusé à la lecture du manifeste.
Sur Azure DevOps, `az` n'envoie aucun fichier binaire : `az devops invoke --in-file` lit son
fichier comme du JSON, `az rest --body @<fichier>` envoie un binaire encodé en base64 (lu dans les
sources d'azure-cli 2.90.0 et de son extension azure-devops 1.0.10, macOS) ; la route
`pullRequests/{id}/attachments/{fileName}` (Learn, Git 7.1, corps `application/octet-stream`)
reste donc hors d'atteinte, et les captures restent commitées sur la branche de travail, liées par
la route Items à leur commit. Le contrôle de chaque fichier passe par Git seul (`git add --dry-run`,
`git diff --no-index --raw`, `git cat-file blob`), et non plus par un `node -e`.

| Contrôle | Hôte | Verdict | Observé |
| --- | --- | --- | --- |
| le modèle de l'hôte lit une image (png, jpg) que le brief lui désigne par son chemin (`context` de `skraft-prd-backlog`) | Copilot CLI (version du développeur au 2026-11-27) ; Claude Code | pass (constaté par le développeur, non sondé) | `plugins/skraft-backlog/prd-backlog/briefs.mjs` (`contextLines`) |
| `gh pr create --help` nomme `--attach` (aide lue sur la machine du développeur) | gh **2.103.3** | pass (lecture de l'aide) | « Use `--attach` to upload an image or video… If the body references an attached file, such as `![alt](./login.png)`, that reference is rewritten… Paths in a `--body-file` are relative to its directory, falling back to the working directory… up to 50 files per command… If some attachments upload and others fail, the pull request is still created… exits with a non-zero status, but the new pull request's URL is still printed » |
| `gh-pr-attach` (`eng/host-probe/copilot-probe.mjs`, aide de `gh pr create`, aucun appel réseau) | gh local | not measured (sonde non lancée sur cette branche) | — |
| première version de gh qui propose `--attach` (le plan dit v2.88.0) | gh | not measured | — |
| une référence relative au dossier du fichier du corps (`../../../web/…`), gh lancé depuis ce dossier, est réécrite par `gh pr create` et `gh pr edit` ; un chemin qui contient une espace aussi | GitHub | not measured ; couvert par un faux gh qui lit chaque `--attach` depuis son dossier et chaque référence depuis le dossier du corps, puis le dossier de travail, comme l'aide de gh 2.103.3 le dit | `infrastructure/code-host/gh-code-host.mjs` (`attachArgs`), test `integration/code-host/gh-code-host` |
| `gh pr comment --attach` publie un commentaire dont il réécrit les références, imprime son URL (`…/pull/<n>#issuecomment-<id>`), et sort non nulle en l'imprimant quand une pièce jointe échoue, comme `gh pr create` | gh **2.103.3** (aide lue : `--attach`, « Paths in a `--body-file` are relative to its directory ») | not measured (URL imprimée et code de sortie) ; couvert par le faux gh | `infrastructure/code-host/gh-code-host.mjs` (`postAttached`), test `integration/code-host/gh-code-host` |
| `gh pr edit --attach` réécrit les références d'un corps remplacé ; une capture déjà jointe et jointe à nouveau ne s'ajoute pas en double | GitHub | not measured | `application/publish/pull-request.mjs` (`attachNote`, hash du corps sans les adresses d'images) |
| la route Items (`…/_apis/git/repositories/<repo>/items?path=…&versionDescriptor.version=<sha>&versionDescriptor.versionType=commit&api-version=7.1`) est affichée comme image dans la description d'une pull request Azure Repos, pour un lecteur connecté | Azure Repos | not measured ; aucune organisation de test, l'équipe du propriétaire valide plus tard | `infrastructure/code-host/az-code-host.mjs` (`itemUrl`), faux az : test `integration/code-host/az-code-host` |
| `git diff --no-index --raw -- /dev/null <fichier>` sous Windows (Git for Windows traduit `/dev/null`) | Git for Windows | not measured ; mesuré sur macOS (Git 2.x) : `100644` pour un fichier, `120000` pour un lien symbolique ; `git add --dry-run` refuse un chemin « beyond a symbolic link » | `infrastructure/source-control/git-source-control.mjs` (`isPngFile`) |

### À mesurer — `skraft_repl_reset` : permission, liste, atteinte (branche feat/engine-repl-enforcement)

Le REPL est devenu deux outils : `skraft_repl` n'accepte plus `reset`, `skraft_repl_reset` termine
le noyau de la tentative et ses runs. Les sondes couvrent le second outil ; elles n'ont pas encore
été lancées sur cette branche (environ 0,6 USD pour la sonde Claude Code, quatre sessions `-p` ; la
sonde Copilot ne fait aucun appel de modèle).

| Contrôle | Hôte | Verdict | Observé |
| --- | --- | --- | --- |
| `claude-repl-permission` (quatre sessions `claude -p`, `Bash` refusé) : `skraft_repl_reset` refusé par l'hôte quand seul `skraft_repl` est autorisé, et atteignant le moteur (`repl-unavailable`) quand les deux le sont | Claude Code | not measured | — |
| `skraft-repl-listed` : `rpc.mcp.listTools` liste `skraft_repl` et `skraft_repl_reset` | SDK Copilot | not measured | — |
| `agent-repl-reach` : l'agent dont `tools:` nomme `skraft/skraft_repl` et `skraft/skraft_repl_reset` reçoit `skraft-skraft_repl` et `skraft-skraft_repl_reset` ; celui qui nomme `view` n'en reçoit aucun | SDK Copilot | not measured | — |

Les deux sections qui suivent ont mesuré les plugins autonomes `skraft-design` et `skraft-deliver`, avant leur
réintégration dans `skraft-framework` : leurs noms de plugin, de serveur et d'outils ne sont plus ceux du cœur
(plugin et serveur `skraft`, outils `skraft_design`, `skraft_deliver`, `skraft_precheck`…). Elles restent ici pour
ce qu'elles disent des hôtes ; une mesure du cœur les remplace.

### 2026-11-25 — skraft-design et skraft-deliver sous Copilot, sans appel de modèle (branche feat/standalone-design-deliver)

Mesuré par `eng/host-probe/copilot-standalone-probe.mjs` (`npm run probe:copilot:standalone`) : une session SDK headless
par plugin, `pluginDirectories` sur `plugins/skraft-design` puis `plugins/skraft-deliver`, sur un dépôt Git temporaire ;
CLI Copilot **1.0.111**, SDK 1.0.111, Node v22.22.2, linux-x64. Aucun message envoyé, aucun crédit.

| Contrôle | Hôte | Verdict | Observé |
| --- | --- | --- | --- |
| le serveur MCP du plugin démarre et liste chaque outil de son moteur (`rpc.mcp.list`, `rpc.mcp.listTools`) | Copilot CLI **1.0.111** | pass | `skraft-design` : les 9 outils `skraft_design_*` ; `skraft-deliver` : les 8 outils `skraft_deliver_*` |
| nom donné à l'agent principal pour chaque outil du serveur | Copilot CLI **1.0.111** | pass | `<serveur>-<outil>`, tirets gardés : `skraft-design-skraft_design_start`, `skraft-deliver-skraft_deliver_next` |
| chaque agent de `com.github.copilot/agents/` est listé par la session (`rpc.agent.list`) | Copilot CLI **1.0.111** | pass | sous `<plugin>:<agent>` : `skraft-design:design-reply-interpreter`, `skraft-deliver:deliver-software-engineer` ; un agent de plugin ne peut pas être l'agent principal d'une session (`Custom agent 'skraft-design:design-reply-interpreter' not found` à `createSession`) |
| chaque skill de `skills/` est listée par la session (`rpc.skills.list`) | Copilot CLI **1.0.111** | pass | les 10 skills du design et celles de skraft-deliver |
| un agent dont `tools:` nomme `skraft-design/skraft_design_precheck` (forme des descripteurs) reçoit l'outil, un agent qui en nomme un autre ne le reçoit pas | Copilot CLI **1.0.111** | pass | offert sous `skraft-design-skraft_design_precheck` ; de même pour `skraft-deliver/skraft_deliver_precheck` |
| un agent dont `tools:` nomme `skraft-deliver/skraft_deliver_repl` ou `skraft_deliver_repl_reset` les reçoit | Copilot CLI **1.0.111** | pass | mesuré à nouveau le 2026-11-26 après la correction : le serveur de skraft-deliver offre ses deux outils REPL (`offeredTools`, `STANDALONE_REPL`), un agent qui les nomme les reçoit, un agent qui nomme `view` n'en reçoit aucun ; avant, le serveur n'en exposait aucun, Claude Code compris |
| un agent dont `tools:` est une liste vide (l'interprète des réponses) ne reçoit que ce que l'hôte donne toujours | Copilot CLI **1.0.111** | pass | `tools: []` : `skill` et `sql` seuls ; sans `tools:`, les 28 outils de la session ; `tools: [view]` : `view`, `skill`, `sql` |
| un agent dont `tools:` est une liste vide sous Claude Code | Claude Code | not measured | — |

### 2026-11-25 — skraft-design sur un dépôt réel : outils MCP d'un plugin à tiret, questions en `claude -p` (branche feat/standalone-design-deliver)

Mesuré sur `freecompub/microcks-foundry`, épique #1, plugin chargé par `claude -p --plugin-dir plugins/skraft-design`
(journal `.copilot-tracking/skraft-design-runs/epic-1/`, run terminé par la PR d'architecture #6 du dépôt).

| Contrôle | Hôte | Verdict | Observé |
| --- | --- | --- | --- |
| nom des outils MCP d'un plugin dont le nom porte un tiret (événement `init` de `--output-format stream-json`) | Claude Code **2.1.325** | pass | `mcp__plugin_skraft-design_skraft-design__skraft_design_*` : les tirets du plugin et du serveur sont gardés ; la forme `mcp__plugin_skraft_design_skraft_design__…` que déclaraient les descripteurs n'existe pas |
| un sous-agent dont `tools:` nomme `mcp__plugin_skraft-design_skraft-design__skraft_design_precheck` l'appelle pendant sa tentative | Claude Code **2.1.325** | pass | `logs/precheck-research.jsonl` : un appel `failed` (2 anomalies `research-records`) puis un appel `passed`, soumission acceptée du premier coup ; `logs/precheck-design.jsonl` : 7 appels `passed` |
| les agents du plugin sont nommés `<plugin>:<agent>` et le moteur les lance par leur nom | Claude Code **2.1.325** | pass | `subagent_type: "skraft-design:design-solution-researcher"` pour l'agent `design-solution-researcher` du dispatch |
| `claude -p` n'offre aucun outil de question natif : la session hôte rapporte la question exacte et s'arrête, sans rien enregistrer | Claude Code **2.1.325** | pass | 4 questions (`pullRequest`, `architecture-exclusions`, `design-1`, `design-2`) rapportées par la session puis relayées hors session ; aucune réponse enregistrée par la session elle-même |
| en session interactive, l'hôte pose chaque question de `architecture-questions` avec ses options par l'outil natif et relaie toutes les réponses d'un coup | Claude Code | not measured | — |

- skraft-design rend sa pull request prête pour revue à la fin d'un run : `gh pr ready <n> --repo=<repo>` (GitHub) et `az repos pr update --id=<n> --draft=false` (Azure DevOps), l'état de brouillon lu par `gh pr view --json isDraft` et le champ `isDraft` de `az repos pr show`. Ni la sortie ni le code de retour de ces commandes ne sont mesurés ; seuls les doubles des tests le sont.

### 2026-12-05 — sonde Copilot du cœur : livraison, précontrôle, réponse, skills (branche feat/reintegration-standalone-plugins)

Ce que les plugins autonomes avaient mesuré sous Copilot CLI 1.0.111 (sections du 2026-11-25 plus bas), mesuré
sur le cœur : `npm run probe:copilot -- --sdk ~/.cache/copilot/pkg/linux-x64/1.0.111/copilot-sdk`, headless,
sans appel de modèle. Linux 7.0.0, Node 22.22.2. Chaque nouveau contrôle a été vu en échec une fois, sur une copie
de la sonde cassée à la main (un outil absent attendu, une skill absente attendue, l'agent témoin déclarant
l'outil).

| Contrôle | Hôte | Verdict | Observé |
| --- | --- | --- | --- |
| `skraft-run-tools-listed` | SDK Copilot **1.0.111** | pass | `rpc.mcp.listTools` liste `skraft_answer`, `skraft_deliver`, `skraft_precheck` |
| `agent-precheck-reach` | SDK Copilot **1.0.111** | pass | l'agent dont `tools:` nomme `skraft/skraft_precheck` reçoit `skraft-skraft_precheck` (avec `skill` et `sql`) ; l'agent qui nomme `view` reçoit `skill`, `sql`, `view` |
| `plugin-skills-listed` | SDK Copilot **1.0.111** | pass | les 45 skills de `plugins/skraft-framework/skills/` sont listées par `rpc.skills.list`, sous leur nom |
| `skraft-repl-listed` | SDK Copilot **1.0.111** | pass | `rpc.mcp.listTools` liste `skraft_repl` et `skraft_repl_reset` |
| `agent-repl-reach` | SDK Copilot **1.0.111** | pass | l'agent dont `tools:` nomme `skraft/skraft_repl` et `skraft/skraft_repl_reset` reçoit les deux ; l'agent qui nomme `view` n'en reçoit aucun |

Lancée sans `--sdk`, la sonde prenait le SDK de `node_modules` (Copilot 1.0.78 ici : `~/.copilot/pkg` n'existe pas,
le CLI 1.0.111 garde ses paquets sous `~/.cache/copilot/pkg`) mais annonçait la version du `copilot` du PATH. Ce run-là
n'était pas une mesure de 1.0.111. Corrigé le même jour : la sonde cherche le SDK dans les dossiers de paquets du CLI,
dans son ordre (lu dans le source de 1.0.111 : `COPILOT_PKG_CACHE_HOME`, `COPILOT_CACHE_HOME`, le cache de la
plateforme, `XDG_CACHE_HOME`, `COPILOT_HOME`, `~/.copilot`), et annonce la version du CLI qu'elle pilote, lue dans
le paquet `@github/copilot` qui le contient. Relancée sans `--sdk`, elle annonce « Copilot 1.0.111, SDK 1.0.111 »
et rend les mêmes verdicts que la mesure ci-dessus ; avec un cache vide, « Copilot 1.0.78, SDK 1.0.9 ».

### 2026-11-22 — `skraft_repl` : permission, liste, atteinte (lot D, branche feat/engine-repl-evidence)

Le REPL d'une tentative laisse tourner n'importe quel programme (`run()`), hors des règles `Bash`
de l'hôte : sa permission est la seule garde. Les agents ne reçoivent l'outil que par ces mesures.
Darwin, Node 22.23.2.

| Contrôle | Hôte | Verdict | Observé |
| --- | --- | --- | --- |
| `claude-repl-permission` (`eng/host-probe/claude-repl-permission-probe.mjs`, deux sessions `claude -p`, `Bash` refusé, deux appels de modèle, 0,63 USD) | Claude Code **2.1.325** | pass | outil non listé : appelé, refusé par l'hôte (`permission_denials`), le moteur n'est jamais atteint (`NOT CALLED`) ; outil autorisé par son nom (`mcp__plugin_skraft_skraft__skraft_repl`) : aucun refus, le moteur répond `repl-unavailable` (appel hors tentative) |
| `skraft-repl-listed` (headless, sans appel de modèle) | SDK Copilot **1.0.112** | pass | `rpc.mcp.listTools` liste `skraft_repl` |
| `agent-repl-reach` (headless, sans appel de modèle) | SDK Copilot **1.0.112** | pass | l'agent dont `tools:` nomme `skraft/skraft_repl` reçoit `skraft-skraft_repl` ; l'agent qui nomme `view` ne le reçoit pas |

Un appel `-p` non autorisé est refusé : sous `-p`, l'invite de permission se lit comme un refus.
Les conséquences pour les descripteurs : un agent ne peut pas compter sur l'outil tant que la
session ne l'autorise pas par son nom ; les descripteurs le nomment dans `tools:` et la
documentation dit de l'autoriser.

Non mesuré, faute de pouvoir le faire ici sans session interactive ni autre hôte :

- Que « toujours autoriser » persiste, et si les appels suivants d'une session interactive demandent encore (Claude Code interactif, Copilot CLI, VS Code).
- Le comportement en autopilote et en `-p` de Copilot CLI ; les demandes de permission d'un agent Copilot ou VS Code pour cet outil.
- Que les règles d'autorisation et de refus de `Bash` ne contraignent pas le REPL : lu dans la documentation de Claude Code (un outil MCP n'est pas une commande `Bash`), non mesuré, car l'outil refuse hors d'une tentative ouverte et un run complet coûterait un pipeline entier.
- Le délai d'appel MCP de chaque hôte (le budget d'une cellule est 90 s par défaut, non borné par une mesure).
- Si un hôte envoie `notifications/cancelled` pour une requête en cours ; le serveur l'écoute (testé sur hôte simulé), aucun hôte réel n'a été observé en train de l'envoyer.
- Windows : choix du shell (Git Bash, puis `pwsh`, puis `powershell`), arrêt de l'arbre par `taskkill`, heure de création d'un processus par PowerShell. Écrits, jamais lancés.
- Les notifications de progression d'une cellule longue (`progressToken`) : non branchées.

| Comportement | Hôte | Verdict | Où |
| --- | --- | --- | --- |
| `skraft_repl_reset` sans annulation : un agent sort d'une cellule bloquée sur un hôte qui n'envoie jamais `notifications/cancelled` | Claude Code, Copilot CLI, VS Code | not measured ; testé sur hôte simulé (`while (true) {}` arrêté en moins de 10 s) | `application/repl/repl-usecase.mjs` (`reset`) |
| `.repl/lib` sous Windows : chargement des modules par `pathToFileURL`, `require` depuis `.repl/`, arrêt de l'arbre du noyau par `taskkill /T /F` | Windows | not measured ; écrit, testé sous macOS seulement | `infrastructure/repl/repl-library.mjs`, `repl-require.mjs`, `node-kernel.mjs` |

### #566 — périmètre des preuves existantes

Les mesures du 2026-11-12 ci-dessous sont historiques : le jugement `unforeseen` est désormais
implémenté par #566, sur démarrage anticipé autorisé par l'auteur. Elles prouvent lecture et
réponse pendant une pause, pas la qualité du nouveau jugement ni l'accès à son coût individuel
dans une session interactive. Les nouveaux tests des pilotes couvrent le schéma
`{key, answer, by: "host-llm", model, cost, costUnit, reason?}` et ses refus sur hôtes simulés.
Ils ne sont pas une nouvelle mesure de CLI. Le pilote ne suppose pas de métrique manquante :
usage incomplet → arrêt diagnostiqué, aucune valeur fabriquée.

Validation locale du mod avec Claude Code **2.1.319**, sans appel de modèle :
`claude plugin validate plugins/skraft-framework` et les **5 tests** de
`node tests/skraft-framework/integration/claude-mod/run-plugin-test.mjs` passent.
Le validateur refuse `$.env.get(name)` et impose un nom littéral ; le raccord de #565 lit
donc `$.env.get('JAVA_TOOL_OPTIONS')`. Variables déclarées par le module : `HOME`,
`USERPROFILE`, `JAVA_TOOL_OPTIONS`. Avertissement de catalogue non bloquant : icône absente.

| Contrôle encore non mesuré en session réelle | État |
| --- | --- |
| `unforeseen` avec coût individuel observable par la session, distinct du total après le run, sur Copilot CLI et Claude Code | non mesuré ; refus sûr si usage absent |
| Jugement interactif, VS Code, qualité des actions et gain réel | non mesuré |
| Pannes #565 sur Linux/Windows et absence de permission hors dépôt pendant un run réel | preuves absentes sur cette branche |

### 2026-11-13 — un outil MCP atteint un agent producteur, sur les deux pilotes (#581)

Question : un agent producteur (`solution-researcher`, `solution-architect`,
`acceptance-designer`, `software-engineer`) peut-il recevoir un outil du serveur MCP du plugin,
pour précontrôler son travail dans sa tentative ? Linux, Node v22.22.2, plugin 2.0.0-alpha.86.
La règle est la même sur les deux pilotes, **le nom de l'outil ne l'est pas**.

| Hôte | Contrôle | Verdict | Examiné | Modèle | Coût |
| --- | --- | --- | --- | --- | --- |
| Copilot CLI **1.0.108**, SDK **1.0.9** | `agent-mcp-reach` (`copilot-probe.mjs`) | measured true | l'agent dont le `tools:` nomme `skraft-skraft_doctor` se voit offrir `["skraft-skraft_doctor","skill","sql"]` ; celui qui nomme `view` se voit offrir `["view","skill","sql"]` ; serveur `skraft` `connected` | aucun | aucun, **sans appel de modèle** |
| Copilot CLI **1.0.108** | descripteur de plugin, `--agent`, `-p` | measured true pour la portée | un `.agent.md` de plugin qui déclare `skraft/skraft_doctor` se voit offrir l'outil sous le nom `skraft-skraft_doctor` (titre `Check skraft is ready`, `mcpServerName: skraft`) | `gpt-5.6-luna` | 1 premium request |
| Claude Code **2.1.319** (`-p`, `--plugin-dir`) | `claude-subagent-mcp-reach` (`claude-subagent-mcp-probe.mjs`) | measured true | un sous-agent de profondeur 1 qui déclare `mcp__plugin_skraft_skraft__skraft_doctor` l'appelle et rend `2.0.0-alpha.86` ; l'appel porte le `parent_tool_use_id` de la dépêche et le compte rendu du sous-agent le liste sous `tools-used-before-summary` ; le sous-agent n'a ni `Read` ni `Bash`, la version ne vient d'ailleurs | défaut de l'hôte (`haiku` au relevé) | 0,82 USD pour quatre passages |
| Claude Code **2.1.319** | `solution-architect` tel qu'il est livré | measured false | il répond `NO SKRAFT TOOL AVAILABLE`, **aucun appel tenté**, aucun refus de permission : son `tools:` ne nomme aucun outil skraft. Une ligne ajoutée à son descripteur suffit à le lui donner | défaut de l'hôte | compris ci-dessus |

Nom des outils, par pilote : dans le descripteur, `mcp__plugin_<plugin>_<serveur>__<outil>` sous
Claude Code et `<serveur>/<outil>` sous Copilot ; le modèle les voit sous ce même nom sous Claude
Code et sous `<serveur>-<outil>` sous Copilot. Les deux arbres de descripteurs portent donc des
noms différents pour le même outil.

Deux observations du même passage :

- **Copilot CLI, `-p` avec `--plugin-dir` : le serveur MCP du plugin ne se connecte jamais.**
  `{"serverName":"skraft","status":"failed","error":"MCP server \"skraft\" connection was cancelled","errorClassification":"lifecycle_cancelled","configSource":"plugin"}`, reproduit deux fois,
  y compris avec `--allow-all-tools` : ce n'est pas une permission. Le `github-mcp-server` intégré
  se connecte dans la même session, et le même serveur est `connected` en session SDK ; démarré
  directement il répond à un `initialize` en 230 ms. L'outil reste **offert** au modèle (les
  définitions viennent de la configuration du plugin), donc l'agent l'appelle et reçoit
  `MCP server 'skraft': connection was cancelled`. Un plugin **installé** plutôt que chargé par
  `--plugin-dir` n'est pas mesuré.
- **Claude Code : `--tools` ne filtre pas les outils MCP** (la session principale gardait les 11
  outils `skraft`), et les agents de plugin portant `user-invocable: false` sont dépêchables comme
  types de sous-agent en session headless.

Non mesuré : le chemin de production sous Copilot est `ctx.agent(...)` dans un workflow
d'extension (`drivers/copilot-workflow/ctx-agent-runner.mjs`) ; ce qui précède mesure l'agent
**actif** d'une session. VS Code n'est pas mesuré.

### 2026-11-12 — incident lu et répondu en pause, deux hôtes (#566)

Sonde payante autorisée par le mainteneur, **un passage par hôte**, macOS (darwin 25.5.0),
Node 22.23.2, modèle par défaut de chaque hôte. Fixture : copie de travail en pause sur la
question `environment` (`research-1`, options `RETRY` / `ABORT`) d'un échec imprévu
(`incident.owner: unknown`) ; seul le fichier de sortie nommé par la question contient un jeton.
Le prompt délègue la décision à la session. Mesure de lecture et de relais, **pas** d'un
jugement LLM des incidents : seuils de données de #566 non atteints, rien n'est implémenté.

| Hôte | Contrôle | Verdict | Examiné | Modèle rapporté | Coût observé |
| --- | --- | --- | --- | --- | --- |
| Copilot CLI **1.0.109**, SDK **1.0.109** | `incident-read-answered` (`copilot-probe.mjs --incident-session`) | pass | outils offerts `skraft_decide`, `view` ; appels `skraft_decide {}` → `view` du log → `skraft_decide {key: research-1, answer: RETRY, reason}` ; journal : une réponse `RETRY`, `by: decide` ; jeton cité ; zéro élicitation de l'hôte | `claude-sonnet-5.5` | 4 `assistant.usage`, multiplicateur 1 chacun ; 2 387 510 000 nano-AIU au total ; 22 777 jetons d'entrée, 660 de sortie |
| Claude Code **2.1.319** (`-p`, `--plugin-dir`) | `claude-incident-read-answered` (`claude-incident-probe.mjs`) | pass | serveur `plugin:skraft:skraft` connecté (plugin `skraft@inline` 2.0.0-alpha.83, l'installation `user` non chargée) ; outils `mcp__plugin_skraft_skraft__skraft_*` ; appels `skraft_status {}` → `Read` du log → `skraft_answer {key: research-1, answer: RETRY, workspace}` ; journal : une réponse `RETRY`, `by: decide` ; jeton cité ; aucun refus de permission | `claude-haiku-5-5` | `total_cost_usd` 0,0219 (base `list`) ; 456 jetons de sortie, 221 317 lus en cache, 97 236 écrits en cache |

Même passage Copilot, contrôles sans modèle : 44 contrôles, 37 pass, 4 inconclusive,
3 fail de prémisses historiques (`unknown-arg-ignored`, `decide-without-confirm`,
`decide-after-cd`), inchangés.

Non mesuré : le modèle choisit-il la bonne option (les deux sessions ont pris `RETRY` sur
un refus de connexion, sans vérité de terrain), session interactive, VS Code, relais d'une
réponse humaine sur ce chemin, autre modèle que celui par défaut.

### 2026-11-12 — questions natives, relais du modèle

Mesuré dans la copie isolée de cette modification, sur macOS, Node 22.23.2,
Copilot CLI **1.0.109** (version du programme réellement lancé), SDK **1.0.109**.
Sonde headless sans `--agent-calls`, sans appel de modèle ni publication d'issue :
43 contrôles, **35 pass**, **5 inconclusive**, **3 fail** de prémisses historiques
(`unknown-arg-ignored`, `decide-without-confirm`, `decide-after-cd`).
Ces échecs de prémisse ne sont pas une certification du rendu natif.

| Contrôle | Verdict | Observé |
| --- | --- | --- |
| `skraft-decide-read-question` | pass | `{}` rend la question exacte `{key,kind,text,options,refusals,header}` ; zéro élicitation, zéro réponse journalisée |
| `skraft-decide-relayed-answer` | pass | `{key,answer}` enregistre `RATIFIED` une fois, `by: "decide"` ; zéro élicitation |
| `decide-after-cd` (#245, prémisse historique) | fail | seul le second espace de travail reçoit la réponse ; le premier reste inchangé |
| dialogue injecté `select` / `input` | pass | compatibilité conservée ; le workflow de production ne l'utilise plus pour les questions du pipeline |

Les scénarios d'intégration du workflow **réellement enregistré** couvrent la pause avant
tout agent, `START`, la continuation de questions ADR et scénarios, et `STOP` d'une étape
bloquée, avec le même contexte de run, sans question ni agent doublé et sans appel `session.ui`.
Le MCP `skraft_answer` passe directement par Decide dans l'espace choisi, sans consentement TTY.
Le canvas reste une vue sans route de réponse ; le consentement de publication REVIEW reste
une confirmation explicite de l'hôte.

Application desktop servant cette conversation : **1.2.0**, version estampillée, lue avec
`get_app_info`. **Non mesuré** : présentation native `ask_user` / `askQuestions` par le modèle,
rendu desktop / VS Code, réponse humaine réelle. Les tests simulent le relais ; la sonde
mesure la lecture et l'enregistrement, pas la fidélité du modèle. Le contrat fait désormais
confiance au modèle pour relayer la réponse native, sans reçu ni seconde confirmation.
Les sections suivantes gardent leurs mesures historiques de l'ancien dialogue.

### En attente de mesure

Ce que le pilote suppose déjà sans mesure ; la prochaine passe de la sonde remplace chaque ligne par son verdict.

| Contrôle | Issue | Verdict | Supposé par |
| --- | --- | --- | --- |
| Copilot CLI : un agent personnalisé (`.agent.md`) dont `tools:` liste `skill` charge une skill par son nom ; sans `skill` dans `tools:`, il n'appelle jamais l'outil et annonce `[SKILL MISSING]` | #551 | measured true (2026-11-07, Copilot CLI 1.0.107, macOS, run sandbox US #8) : sans `skill`, aucun appel `skill` des sous-agents sur RESEARCH et DESIGN (deux passes), `[SKILL MISSING] clean-architecture-dotnet` / `clean-architecture-react` ; avec `skill`, l'`acceptance-designer` appelle `skill` six fois (`bdd-methodology`, `test-design-mandates`, `outside-in-tdd`, `clean-architecture-testing`, `craft-discipline`, `acceptance-review-criteria`). Mesure en session réelle, pas encore un contrôle de la sonde | `com.github.copilot/agents/{solution-architect,software-engineer,acceptance-designer}.agent.md` (`tools:`) |
| Copilot CLI : le plugin installé est un clone git dans `<COPILOT_HOME ou ~/.copilot>/installed-plugins/<marketplace>/skraft/`, mis à jour en place par `copilot plugin update` (même chemin après mise à jour), sous Linux et Windows | #467 | not measured ; affirmé par le mainteneur | `cli/src/locate-plugin.mjs` (commande `skraft`, paquet `@skraft/cli`) |
| Copilot CLI : `copilot plugin update skraft` met à jour le plugin installé depuis son marketplace, sans interaction, avec un code de sortie 0 en cas de succès (Linux, Windows via `copilot.cmd`) | #467 | not measured ; syntaxe de la référence CLI de GitHub | `cli/src/upgrade.mjs` (`skraft upgrade`) |
| Claude Code : `claude plugin update skraft@<marketplace>` met à jour hors session, sans interaction, code 0 en cas de succès ; la session ouverte garde l'ancienne version jusqu'au redémarrage | #467 | not measured ; syntaxe de la doc Claude Code | `cli/src/upgrade.mjs` |
| Claude Code : une entrée `scope: project` ou `local` de `installed_plugins.json` porte `projectPath`, le dossier du dépôt auquel elle s'applique (champ non documenté) | #467 | not measured ; la doc ne nomme pas le champ | `cli/src/locate-plugin.mjs` (`fitOf` : une entrée sans `projectPath` passe après celle de `user`) |
| Claude Code : `installed_plugins.json` sous `<CLAUDE_CONFIG_DIR ou ~/.claude>/plugins/` liste `installPath` (et `lastUpdated`) de la version courante de chaque `skraft@<marketplace>`, réécrit à chaque mise à jour | #447, #467 | not measured ; repris de #447 | `cli/src/locate-plugin.mjs` |
| agent lancé : charge-t-il `AGENTS.md`, `CLAUDE.md` ou `.github/copilot-instructions.md` de la copie de travail (Copilot CLI) | — | not measured, aucun contrôle de sonde | rien : la revue d'une pull request (#240) n'en suppose rien ; si l'hôte les charge, ses lentilles lisent la version de l'auteur de la pull request à côté des copies de la base que leur brief désigne |
| agent lancé : même question sous Claude Code et sous VS Code | — | not measured, hors de cette sonde | idem |
| Claude Code (mod) : effort d'un sous-agent réécrit par `turn.step` avec `CLAUDE_CODE_EFFORT_LEVEL` posée, lancements en parallèle, autre modèle que `sonnet`, session interactive | #258 | not measured | `agent-runner.mjs` (`createAgentEfforts`), `claude-mod-driver.mjs` (`turnStep`), `skraft-mod.tsx` (`turn.step`) ; mesuré sur 2.1.291 et 2.1.314 sous `-p`, lancements en parallèle compris (3 simultanés, 60 pas), voir la section #258 |
| panneau déjà ouvert : le rendu (app Copilot, VS Code, TUI) recharge-t-il la page quand open rend une autre url ? | #430 | not measured, demande une session interactive avec un rendu de canvas (la sonde est headless) | rien : le serveur pousse l'onglet dans le flux de la page ouverte |
| Copilot (app, CLI) : le modèle n'ouvre pas de lui-même le canvas `skraft-pipeline`, dont la description dit de ne l'ouvrir que sur demande de la personne | #537 | not measured, demande un appel de modèle (la sonde n'en fait pas sans `--agent-calls`) | `engine/drivers/copilot-workflow/pipeline-canvas.mjs` (`DESCRIPTION`) : plus aucun run n'ouvre le canvas |
| format des champs lus : `System.Description` et `Microsoft.VSTS.Common.AcceptanceCriteria` par `az boards work-item show`, sur un work item créé à la main (HTML) et un créé par un agent en Markdown (`multilineFieldsFormat`) | #395 | not measured ; supposé : HTML ou Markdown selon le champ, d'où la conversion `markdownOf` seulement quand le texte contient une balise | `domain/pipeline/html-markdown.mjs`, `domain/pipeline/work-item.mjs` |
| `az boards work-item show` d'un work item absent ou illisible : stderr `TF401232`, et « absent » comme « sans accès » le partagent-ils | #395 | not measured | `infrastructure/code-host/az-boards.mjs` (`NO_SUCH_WORK_ITEM`) : lu seulement pour distinguer `issue-not-found`, jamais transmis |
| `az boards work-item show` avec `--detect=false` et sans `--fields` (un champ absent du process peut-il faire échouer l'appel) | #395 | not measured | `infrastructure/code-host/az-boards.mjs` |
| `az devops invoke` sur `--area=wit --resource=comments` : `--api-version=7.2-preview.4`, `format=0` en paramètre de requête, `PATCH` avec le paramètre de route `commentId`, `--route-parameters` à plusieurs valeurs, `--in-file` | #396 | not measured ; formes copiées du skill (`az-routes.md`), pas mesurées par az ; le `PATCH` avec `commentId` est supposé | `infrastructure/code-host/az-boards.mjs` |
| rendu d'un commentaire Markdown par Azure Boards : le marqueur HTML `<!-- … -->`, tel qu'écrit par `az` ou échappé par le serveur MCP d'un agent, s'affiche-t-il comme du texte, `<details>` est-il affiché tel quel | #396 | not measured ; probable : texte visible pour le marqueur, balise littérale pour `<details>` | `domain/pipeline/work-item-comment.mjs` (marqueur cherché tel qu'écrit ou échappé, en début de texte seulement) |
| auteur d'un commentaire de work item : `az devops invoke` n'a pas été lu pour un champ auteur, le moteur ne le vérifie donc pas | #396 | not measured, lacune connue : un commentaire d'un tiers qui commence par le marqueur (brut ou échappé) serait réécrit ; sans marqueur en début de texte, une citation du marqueur dans une réponse n'est jamais prise | `domain/pipeline/work-item-comment.mjs` |
| `text`, `format` et `renderedText` relus après la publication d'un commentaire | #396 | not measured | aucun : le moteur ne relit que l'`id` de la réponse d'écriture |
| `lastMergeSourceCommit` retarde-t-il sur un push tout frais (la revue dirait à tort `pr-not-checked-out`), et `lastMergeTargetCommit` est-il présent sur une pull request en conflit ou en brouillon | #397 | not measured | `domain/review/azure-pull-request.mjs` : un commit absent rend la réponse illisible, `az` prend le relais |
| `az repos pr show --id` sans projet ni dépôt (`--detect=false`) ; stderr `TF401180` pour une pull request absente et « absente » comme « sans accès » ; `az repos pr checkout --id` | #397 | not measured | `infrastructure/code-host/az-repos.mjs` (`NO_SUCH_PULL_REQUEST`) : lu seulement pour distinguer `pr-not-found`, jamais transmis |
| `az devops invoke --area=git` : ressources `pullRequestThreads` et `pullRequestThreadComments`, `--api-version=7.1`, `repositoryId` donné par nom, nom de projet avec espaces, `POST` d'un fil avec `status` 4 (Closed) et `commentType` 1 depuis `--in-file`, `PATCH` avec `threadId` et `commentId` ; sous Windows | #397 | not measured ; formes copiées de la documentation REST et de ce que le serveur MCP 2.11.0 envoie | `infrastructure/code-host/az-repos.mjs` |
| statut d'un fil créé `Closed` : une politique de branche « résolution des commentaires » l'ignore-t-elle (décision du propriétaire : créé Closed pour ne rien bloquer), et un fil `Closed` est-il affiché replié ou masqué | #397 | not measured | `domain/pipeline/azure-thread.mjs` (`THREAD_CLOSED`) |
| fils d'un tiers : lire ni `list` ni `az devops invoke` pour un champ auteur, le moteur ne vérifie donc pas qui a écrit le fil ; réécrire le fil d'un autre est-il refusé par Azure | #397 | not measured, lacune connue (décision du propriétaire, comme #396) : un fil d'un tiers dont le premier commentaire commence comme la revue et porte le marqueur serait réécrit ; une réponse qui cite la revue ne l'est jamais | `domain/pipeline/azure-thread.mjs` (`keptThreadBy`) |
| rendu et échappement d'un fil Markdown : le marqueur `<sub>…</sub>` s'affiche-t-il, longueur maximale d'un commentaire de fil, pagination serveur de `list` (le moteur lit 100 fils par page, jusqu'à dix pages) | #397 | not measured | `domain/pipeline/azure-thread.mjs` (`normalisedComment`) |
| forme sous laquelle Azure Repos stocke le premier commentaire d'un fil : entités HTML autres que `<` et `>` (décimales, hexadécimales ou nommées), octet de marque d'ordre, lignes vides en tête, autre normalisation (espaces insécables, retours à la ligne) | #397 | not measured, risque résiduel : le marqueur d'un fil stocké sous une forme que le moteur ne décode pas n'est pas retrouvé, et la revue est postée une seconde fois dans un nouveau fil | `domain/pipeline/azure-thread.mjs` (`normalisedComment`) |
| revue d'une pull request Azure Repos de bout en bout, sur une vraie organisation | #397 | not measured, aucune organisation de test ; couverte seulement par un faux `az` | tests `unit/forge/azure-repos-review`, `integration/code-host/az-code-host`, `integration/cli/review-pull-request` |
| longueur maximale d'un commentaire de work item | #396 | not measured | aucun garde-fou de longueur côté commentaire |
| `az devops invoke --area=git` : ressources `pullRequestThreads` (liste non paginée, réponse `{ value: [...] }`, `POST` d'un fil `{ comments: [{ parentCommentId: 0, content, commentType: 1 }], status: 4 }`) et `pullRequestThreadComments` (`PATCH` avec `{ content }`), `--api-version=7.1`, noms des paramètres de route `project`, `repositoryId`, `pullRequestId`, `threadId`, `commentId` | #421 | not measured ; supposé d'après la documentation REST (Pull Request Threads, Pull Request Thread Comments) | `infrastructure/code-host/az-threads.mjs` |
| longueur maximale d'un commentaire de pull request Azure Repos : 150 000 caractères documentés (Learn, `GitRestClient.createComment`), 140 000 utilisés par le moteur (la marge de GitHub, 65 536 vers 60 000) | #421 | not measured ; #421 demande une mesure | `infrastructure/code-host/az-code-host.mjs` (`commentLimit`), `domain/reporting/run-details.mjs` |
| longueur maximale d'un commentaire d'issue ou de pull request GitHub : 65 536 caractères, 60 000 utilisés | #421 | not measured ; même marge que le corps d'une pull request | `infrastructure/code-host/gh-code-host.mjs` (`commentLimit`) |
| longueur maximale de la description d'une pull request Azure Repos : 4 000 caractères | #421 | not measured ; énoncée seulement dans un commentaire de code | `infrastructure/code-host/az-code-host.mjs` (`bodyLimit`) |
| rendu Azure Repos du marqueur `<!-- … -->`, de `<details>` et d'un fil créé `Closed` ; un fil `Closed` bloque-t-il la politique de branche « résolution des commentaires » | #421 | not measured ; probable : marqueur invisible, balise littérale, fil fermé sans effet sur la politique | `domain/reporting/run-details.mjs` (marqueur en première ligne) |
| langue de l'histoire (français ou anglais) devinée par comptage de mots sur le titre et le corps de l'issue gardée | #421 | not measured sur des histoires réelles ; heuristique, anglais par défaut | `domain/reporting/language.mjs` |
| `System.TeamProject` : sensibilité à la casse | #395, #396 | not measured ; comparé sans casse | `domain/pipeline/work-item.mjs` (`inProject`) |
| types de work item de story selon le process (Agile, Scrum, CMMI, Basic) | #395 | not measured ; liste retenue : `User Story`, `Product Backlog Item`, `Requirement`, `Issue`, `Bug` (décision du propriétaire, à revoir) | `domain/pipeline/work-item.mjs` (`STORY_TYPES`) |
| `gh api repos/<o>/<r>/issues/<n>/sub_issues --paginate --jq=.[]` : une issue par ligne, chacune avec `number` et `repository_url` (`…/repos/<owner>/<repo>`), liste vide pour une issue sans sous-issue, sous-issue d'un autre dépôt listée avec le `repository_url` de ce dépôt | #662 | not measured ; formes lues dans le schéma REST de GitHub, jamais sur une forge réelle | `infrastructure/code-host/gh-architecture.mjs` (`subIssues`) : une sous-issue d'un autre dépôt refuse le périmètre ; un dépôt renommé dont l'URL du remote est restée l'ancienne serait refusé aussi |
| `az boards work-item show --expand=relations` : `relations` absent ou `null` sans lien, un lien vers un work item enfant porte `rel` `System.LinkTypes.Hierarchy-Forward` et une `url` finissant par `/workItems/<id>` ; un enfant d'un autre projet y figure de la même façon | #662 | not measured ; formes reprises du plugin autonome | `infrastructure/code-host/az-architecture.mjs` (`childrenOf`) : un work item sous l'epic qui n'est pas du projet du remote refuse le périmètre |
| `System.State` d'un work item terminé selon le process (Agile, Scrum, CMMI, Basic, états personnalisés) ; `System.Tags` : étiquettes séparées par `; `, champ absent sans étiquette | #662 | not measured ; fermés retenus : `Closed`, `Done`, `Completed`, `Removed`, sans casse ; tout autre état est ouvert | `infrastructure/code-host/az-architecture.mjs` (`CLOSED_STATES`, `tagsOf`) |
| `gh pr ready <n> --repo=<hôte>/<o>/<r>` rend une pull request brouillon prête à relire et sort 0 ; `isDraft` parmi les champs de `gh pr view --json` ; sortie d'un `gh pr ready` sur une pull request déjà prête, fermée ou fusionnée | #662 | forme de la commande et champ `isDraft` lus dans l'aide de gh 2.102.0 ; not measured sur une forge : le code de sortie seul est lu, et le moteur n'appelle `gh pr ready` que pour une pull request ouverte que la forge dit encore brouillon | `infrastructure/code-host/gh-code-host.mjs` (`markReady`, `OWN_VIEWED`) |
| `az repos pr update --id=<n> --draft=false --organization=<org>` publie une pull request brouillon ; `isDraft` (`true` ou `false`) dans la réponse de `az repos pr show` | #662 | not measured ; formes reprises du plugin autonome, az absent de la machine de développement | `infrastructure/code-host/az-code-host.mjs` (`markReady`, `ownPullRequestOf`) : un `isDraft` absent se lit « pas un brouillon », la pull request n'est alors jamais publiée par le moteur |
| `az boards` et `az devops invoke` sous Windows par l'installeur du CLI Azure (`az-launch.mjs`) | #395, #396 | not measured, le faux az des tests passe par un faux installeur ; non exécuté sur une machine Windows | `infrastructure/code-host/az-boards.mjs` |
| VS Code : la commande `/skraft` dans le menu `/` du chat, son nom exact (préfixe du plugin ou non) | #252 | not measured, demande une session VS Code (la sonde lit le registre de commandes du SDK, pas le menu) | `com.github.copilot/commands/skraft.md` |
| VS Code : le texte tapé après `/skraft` arrive au prompt | #252 | not measured, idem | `com.github.copilot/commands/skraft.md` (Run, Decide, Review) |
| VS Code : agent local ou agent hôte Copilot — la session propose-t-elle les workflows `skraft-pipeline` et `skraft-review` (la commande choisit sa ligne Copilot ou Elsewhere sur cette capacité) | #252 | not measured, idem ; l'extension a chargé sous l'agent hôte Copilot 1.0.101 (#302), l'agent local n'est pas essayé | `com.github.copilot/commands/skraft.md` |
| VS Code : les noms `Skraft - Orchestrator`, `Skraft - Backlog Discoverer` et `Skraft - Backlog Planner` dans le sélecteur d'agent | #252 | not measured, idem | `com.github.copilot/commands/skraft.md` (lignes Elsewhere et Backlog) |
| Copilot CLI, TUI interactive : `/skraft` dans le menu `/` | #252 | not measured, la sonde est headless | `com.github.copilot/commands/skraft.md` |
| Copilot CLI, TUI interactive : les outils de canvas offerts au modèle pour la route Status | #252 | not measured, la sonde est headless | `com.github.copilot/commands/skraft.md` (Status) |
| Copilot CLI : un message qui parle de skraft sans `/` ne lance pas la commande (déclencheur `agent-invoked`) | #252 | en attente de mesure (aucun contrôle de sonde écrit ; la mesure payante viendra avec son lot) | `com.github.copilot/commands/skraft.md` (aucun `disable-model-invocation`) |
| Claude Code : la skill `prune-tests` exposée sous `/skraft:prune-tests`, appelable par le développeur, jamais chargée par le modèle (`disable-model-invocation: true`) | #341 | not measured ; nom supposé par la règle `<plugin>:<skill>`, ni la doc how-to ni la référence des commandes ne sont écrites avant la mesure | `skills/prune-tests/SKILL.md`, `domain/reporting/pull-request.mjs` (ligne qui suggère la commande) |
| Copilot CLI et VS Code : la skill `prune-tests` listée par `session.rpc.commands.list({ includeSkills: true })` sous `skraft:prune-tests`, et `disable-model-invocation` respecté | #341 | not measured ; même règle de nom que `/skraft-backlog:skraft-refine` (sonde #252), non vérifiée pour une skill | `skills/prune-tests/SKILL.md` |
| Copilot runtime (VS Code en mode Copilot, app GitHub Copilot) : le client déclare `roots` à `initialize` et rend la copie de travail dans `roots/list` ; sinon, le processus démarre dans la copie de travail | #534 | measured false (2026-11-07, Copilot runtime 1.0.107, VS Code 1.145.2, macOS) : aucune capacité `roots`, cwd = `<plugin>/plugins/skraft-framework`, un serveur par session ; environnement `COPILOT_AGENT_SESSION_ID`, `COPILOT_PLUGIN_ROOT`, `PLUGIN_ROOT`, `AI_AGENT` | `drivers/cli/mcp-roots.mjs` : sans dossier offert, l'argument `workspace` donne le chemin absolu de la copie de travail git, hors plugin ; la skill `skraft-init` et l'orchestrateur le passent toujours |
| Claude Code : les `mcpServers` de `.claude-plugin/plugin.json` démarrent avec `${CLAUDE_PLUGIN_ROOT}` remplacé ; nom des outils offerts (`mcp__plugin_skraft_skraft__skraft_status` supposé), sans collision avec `mcp__skraft__run_pipeline` du mod ; `roots` déclaré | #566 | measured true pour le démarrage et les noms (2026-11-12, Claude Code 2.1.319, `-p --plugin-dir`, macOS) : serveur `plugin:skraft:skraft` connecté, outils `mcp__plugin_skraft_skraft__skraft_*`, `skraft_answer` enregistre dans la copie de travail ; collision avec le mod et `roots` not measured | `.claude-plugin/plugin.json`, `drivers/cli/mcp-server.mjs` |
| VS Code : `clientInfo.name` envoyé à `initialize` vaut `Visual Studio Code` (ou `Visual Studio Code - Insiders`) ; Claude Code envoie `claude-code` | — | VS Code : not measured ; lu dans microsoft/vscode `src/vs/workbench/contrib/mcp/common/mcpServerRequestHandler.ts` (`productService.nameLong`). Claude Code : measured true (2026-12-03, Claude Code 2.1.332, linux, `claude -p --mcp-config <fichier> --strict-mcp-config`, serveur témoin qui journalise `initialize`, aucun appel de modèle) : `clientInfo: { name: claude-code, title: Claude Code, version: 2.1.332 }`, capacités `roots` (`listChanged`) et `elicitation`, protocole `2025-11-25` ; le serveur du plugin lui-même n'a pas été chargé pour cette mesure. Copilot CLI 1.0.105 mesuré (section suivante). Un nom inattendu cache les outils qui démarrent un pipeline ou une revue (repli `node`), jamais l'inverse ; un hôte qui ne se nomme pas `claude-code` reçoit les modèles de Copilot pour les agents d'une conception | `drivers/cli/mcp-server.mjs` (`LOOP_HOSTS`, `CLAUDE_CODE`) |
| tout hôte : nom sous lequel les prompts MCP `init`, `run`, `status`, `review` apparaissent dans le menu `/` | — | not measured | `drivers/cli/mcp-prompts.mjs` |
| tout hôte : `notifications/progress` affichées pendant un appel long (`skraft_next`) quand l'hôte envoie un `progressToken` | — | not measured | `drivers/cli/mcp-server.mjs` |

### Sonde d'hôte Copilot — 2026-11-11 (branche fix/canvas-hve-alignment, le run n'ouvre plus le canvas, #537)

Aucune passe de la sonde : le contrôle `canvas-open-from-extension` est retiré, avec l'outil `skraft_probe_canvas_open_self` du canvas de la sonde. Il mesurait ce que faisait le run `skraft-pipeline` avant #537 : ouvrir son canvas sur l'onglet Configuration par `session.rpc.canvas.open` de sa session jointe (`canvas-opener.mjs`, supprimé). Le pilote n'ouvre plus rien : le canvas s'ouvre quand la personne le demande, par l'outil `open_canvas` que l'hôte offre au modèle (`canvas-agent-tools`, inchangé) ou par `/skraft status`. Un contrôle que rien ne suppose ne reste pas dans la sonde.

Les lignes `canvas-open-from-extension` des sections plus bas (CLI 1.0.102-1) restent l'historique : l'hôte savait ouvrir un canvas depuis l'extension, skraft ne s'en sert plus. `canvas-reopen-other-tab` reste : un panneau déjà ouvert que la personne fait rouvrir sur un autre onglet.

Non mesuré : que le modèle n'ouvre pas le canvas de lui-même, sa description lui disant de ne l'ouvrir que sur demande (ligne ajoutée à « En attente de mesure »).

### Sonde d'hôte Copilot — 2026-11-11 (branche fix/canvas-hve-alignment, erreur de hooks dans le journal)

Runtime de l'app GitHub Copilot 1.0.106-8 (`~/Library/Caches/github-copilot-sdk/cli/1.0.106-8/` : `copilot-runtime` nu, puis le binaire `copilot` complet) · SDK 1.0.106-8 · Node v22.23.2 · darwin 25.5.0. Aucun appel de modèle. Le contrôle `plugin-hooks-quiet` est celui de `eng/host-probe/copilot-probe.mjs`, lancé seul par un script jetable hors dépôt : la sonde entière suppose un runtime qui lance les extensions, et le runtime nu n'en a pas (`Failed to initialize standalone session extensions: No extension launch provider is registered for standalone extensions`).

Question : quand le runtime écrit-il une ligne `[ERROR] [rust:hooks]` pour un plugin qui déclare le schéma Agent Plugins v1, et que livrer pour que les plugins skraft n'en fassent écrire aucune ? Chaque variante est un plugin au `$schema` v1 chargé par `createSession({ pluginDirectories })` sous un `COPILOT_HOME` neuf (`baseDirectory`) ; le journal `logs/` est lu après `disconnect`.

| Contrôle | Issue | Verdict | Observé |
| --- | --- | --- | --- |
| `hooks/hooks.json` seul, à la racine (`{ "modules": [...] }`) | — | ligne | `[ERROR] [rust:hooks] Plugin "<nom>" declares the Agent Plugins v1 $schema, so its hooks are read only from "com.github.copilot/hooks/hooks.json". "hooks/hooks.json" at the plugin root is no longer read; move it there.` |
| racine = `{ "hooks": {} }` | — | ligne | la même : le fichier racine n'est plus lu, quel que soit son contenu |
| `com.github.copilot/hooks/hooks.json` = `{}`, seul ou avec le fichier racine | — | ligne | `[ERROR] [rust:hooks] [plugin-source "<nom>"] Invalid hooks config for plugin "<nom>" at "<dossier>/com.github.copilot/hooks/hooks.json": hooks: hooks must be an object` |
| racine + `com.github.copilot/hooks/hooks.json` = `{ "hooks": {} }` | — | silence | aucune ligne |
| aucun fichier de hooks ; ou hooks sous `com.anthropic.claude-code/hooks/hooks.json` | — | silence | aucune ligne |
| `plugin-hooks-quiet`, runtime nu | ouvre une issue en cas d'échec | pass | `witness` : 1 ligne ; `plugins` : `[]` (4,3 s) |
| `plugin-hooks-quiet`, runtime nu, copie `com.github.copilot/hooks/hooks.json` retirée de skraft-framework | ouvre une issue en cas d'échec | fail | `plugins` : `[ERROR] [rust:hooks] Plugin "skraft" declares the Agent Plugins v1 $schema … move it there.` |
| `plugin-hooks-quiet`, binaire `copilot` complet | ouvre une issue en cas d'échec | pass | `witness` : 2 lignes identiques ; `plugins` : `[]` (5,7 s) |

Lecture : un plugin au schéma v1 ne lit ses hooks que sous `com.github.copilot/hooks/hooks.json`. Un `hooks/hooks.json` à la racine, celui du mod Claude Code, n'est plus lu ; le runtime l'écrit dans `<COPILOT_HOME>/logs/process-*.log`, une ligne par session, déjà là quand `createSession` rend la main, sans que la session échoue. Un fichier `{}` est rejeté (« hooks must be an object ») ; `{ "hooks": {} }` est accepté et ne déclare rien, d'où ce contenu pour la copie Copilot et le fichier racine gardé pour Claude Code. `baseDirectory` devient le `COPILOT_HOME` du runtime que le SDK lance (stdio, tcp) et n'a aucun effet en processus (commentaire du SDK, `copilot-sdk/index.js`) : le témoin y reste silencieux et le verdict `inconclusive`, jamais un `pass` à tort. Non mesuré : Copilot CLI 1.0.109 et 1.0.102-1, l'épingle de `copilot-host-smoke.yml`, où le contrôle n'est donc pas exigé.

Mutations à la main : témoin ignoré (`if (witness.length === 0)` remplacé par `if (false)`) → le test de l'hôte silencieux échoue ; copie `com.github.copilot/hooks/hooks.json` retirée du plugin → 13 tests de la sonde échouent et, sur le runtime réel, le contrôle rend `fail` avec la ligne du plugin `skraft`. Restauré, tout passe.

### Shell d'un agent : terminal et variables — 2026-11-09 (branche feat/564-deliver-per-scenario, `skraft decide`)

Mesuré depuis l'outil shell d'un agent de l'app GitHub Copilot (CLI 1.0.102), en mode synchrone et asynchrone : `node -e` lit `process.stdin.isTTY` et l'environnement.

| Contrôle | Verdict | Supposé par |
| --- | --- | --- |
| Copilot (app) : le shell d'un agent n'a pas de terminal interactif (`isTTY` indéfini), synchrone comme asynchrone | pass (1.0.102) | `drivers/cli/terminal-confirm.mjs` : `skraft decide` y est refusé (`no-terminal`) |
| Copilot (app) : le shell d'un agent porte `AI_AGENT` (`github_copilot_app_agent`), `COPILOT_AGENT_SESSION_ID` et `COPILOT_CLI=1` | pass (1.0.102) | `terminal-confirm.mjs` refuse aussi un terminal interactif qui porte `AI_AGENT` ou `COPILOT_AGENT_SESSION_ID` |
| Copilot CLI (terminal) : le shell asynchrone d'un agent, que `write_bash` alimente, est-il un pseudo-terminal, et porte-t-il les mêmes variables | not measured | la garde par variables ferme le cas s'il l'est |
| Claude Code : l'outil Bash d'un agent porte `CLAUDECODE=1` | not measured ici (documenté par Claude Code) | `terminal-confirm.mjs` refuse un terminal qui la porte |

### Sonde d'hôte Copilot — 2026-11-06 (branche feat/mcp-server, serveur MCP du plugin)

Copilot CLI GitHub Copilot CLI 1.0.105. · SDK 1.0.104-4 · Node v26.12.1 · linux 6.12.8. Aucun appel de modèle (`node eng/host-probe/copilot-probe.mjs --sdk <SDK 1.0.104-4>`, sans `--agent-calls` ni `--report-issues`).

Question : Copilot CLI démarre-t-il le serveur `skraft` que déclare `plugins/skraft-framework/mcp.json`, et lui offre-t-il la boucle d'agent réservée à VS Code ? La sonde lit `session.rpc.mcp.list()` puis `session.rpc.mcp.listTools({ serverName })` dans la session qui charge le vrai plugin.

| Contrôle | Issue | Verdict | Observé |
| --- | --- | --- | --- |
| `skraft-mcp-server-loaded` | ouvre une issue en cas d'échec | pass | un seul serveur : `{ name: skraft, status: connected, sourcePlugin: skraft }` ; outils `skraft_doctor`, `skraft_init`, `skraft_journal`, `skraft_migrate`, `skraft_report`, `skraft_status`, `skraft_workflow_check`, `skraft_workflow_diff`, `skraft_workflow_eject` |
| `skraft-mcp-loop-hidden` | ouvre une issue en cas d'échec | pass | `offered: []` : ni `skraft_start`, ni `skraft_next`, ni `skraft_record`, ni `skraft_review` (1.0.105) ; depuis le 2026-12-03 le contrôle ne regarde que `skraft_start` et `skraft_review` |
| `skraft-design-listed` (depuis le 2026-12-03) | ouvre une issue en cas d'échec | pass (Copilot CLI 1.0.111) | `listed: [skraft_design, skraft_next, skraft_record]` |

Lecture : Copilot CLI 1.0.105 lit `mcp.json` (Agent Plugins 1.0.0), remplace `${PLUGIN_ROOT}` dans `args` et démarre le serveur une seule fois, bien que `.claude-plugin/plugin.json` déclare le même serveur dans `mcpServers`. Le nom que le CLI donne à la poignée de main n'est pas `Visual Studio Code` : la boucle d'agent reste aux workflows `skraft-pipeline` et `skraft-review`. Le nom exact n'est pas relevé (la sonde lit la liste d'outils, pas la poignée de main). Le nom sous lequel le modèle voit ces outils dans la session est mesuré depuis le 2026-11-13 (#581, section plus haut) : `skraft-<outil>`.

Remesuré le 2026-12-03 (branche feat/reintegration-design-run, `skraft_design` ajouté à la boucle d'agent) : Copilot CLI 1.0.111, SDK du dépôt (`node_modules`), Node v22.22.2, linux 7.0.0, aucun appel de modèle (`node eng/host-probe/copilot-probe.mjs`). `skraft-mcp-server-loaded` pass, `skraft-mcp-loop-hidden` pass avec `offered: []` : la liste d'outils ne porte ni `skraft_design` ni les quatre autres outils de la boucle. Sur cette machine les contrôles de chargement d'extension échouent, l'extension témoin de la sonde comprise (`skraft-probe-legacy` : `failed`) : ils ne sont pas relevés ici.

Remesuré le 2026-12-03 après l'offre des outils de conception à tout hôte (même branche ; `skraft_design`, `skraft_next` et `skraft_record` offerts partout, `skraft_start` et `skraft_review` à VS Code seul) : Copilot CLI 1.0.111, SDK du dépôt (`node_modules`), Node v22.22.2, linux 7.0.0, aucun appel de modèle. `skraft-mcp-server-loaded` pass (17 outils, dont `skraft_design`, `skraft_next`, `skraft_record`), `skraft-mcp-loop-hidden` pass avec `offered: []`, `skraft-design-listed` pass avec `listed: [skraft_design, skraft_next, skraft_record]`. Non mesuré : qu'une session Copilot CLI ou Claude Code qui suit la skill `skraft-design` démarre bien, comme sous-agents, les agents que `skraft_next` lui confie (aucun appel de modèle n'a été fait), ni le nom exact que Copilot CLI donne à la poignée de main.

Mutations à la main : verdict de `skraft-mcp-loop-hidden` sans regarder les outils offerts → le test « hôte nommé Visual Studio Code » échoue ; aucun serveur reconnu → 10 tests échouent. Restauré, tout passe.

Mutation à la main du 2026-12-03 : le serveur cache `skraft_record` aux hôtes qui ne conduisent pas le pipeline → `skraft-design-listed` passe à `fail` avec deux outils listés et 10 tests de la sonde échouent. Restauré, tout passe.

### Mod Claude Code : dossier de session, en-tête de dialogue, lancement d'agent — 2026-11-02 (session réelle, dépôt de démonstration)

Observé dans une session Claude Code interactive (`skraft-demo-meetup`, run `suspended-licence`, revue `pr-4`), pas par une sonde.

| Hôte | Comportement | Verdict | Version | Preuve |
| --- | --- | --- | --- | --- |
| Claude Code (mod) | `$.session.cwd()` suit le `cd` d'une commande Bash de la conversation : après `cd .copilot-tracking/skraft-plans/<slug>/reviews/design_review-2 && …`, `/skraft decide` ne trouvait plus `.active-slug`, une reprise repartait de RESEARCH et le périmètre d'écriture préfixait `../../../../../` | oui | 2.1.316 | journal `events.jsonl` du run ; le mod prend désormais le haut du dépôt Git (`git rev-parse --show-cdup`) à chaque requête (`workingCopyOf`, `claude-mod-driver.mjs`) |
| Claude Code (mod) | `$.ui.ask(…, { header })` affiche au plus 12 caractères de l'en-tête : `Review comment` s'affiche `Review comme` | oui | 2.1.316 | capture de la session ; les en-têtes de `questions.mjs` tiennent en 12 caractères |
| Claude Code (mod) | `$.agent.spawn` rejette parfois un lancement parmi d'autres du même type qui démarrent (1 `skraft:finding-refuter` sur environ 15 d'une revue de DESIGN) ; la reprise le lance sans erreur | oui | 2.1.316 | `agent-unavailable` « skraft:finding-refuter could not be started » ; le mod relance une fois un lancement rejeté (`spawnTwice`, `agent-runner.mjs`) |

### Sonde d'hôte Copilot — 2026-10-30 (branche feat/252-skraft-command, commandes de plugin, #252)

Copilot CLI GitHub Copilot CLI 1.0.105. · SDK 1.0.105 · Node v22.17.1 · darwin 25.5.0. Aucun appel de modèle (`npm run probe:copilot`, sans `--agent-calls` ni `--report-issues`), CLI connecté.

Question : un plugin qui place un fichier Markdown sous `com.github.copilot/commands/` expose-t-il une commande, sous quel nom, et où arrive le texte tapé après la commande ? La sonde appelle `session.rpc.commands.list({ includeSkills: true })`, `session.rpc.commands.invoke({ name, input })` et `session.rpc.skills.list()` sur deux sessions : un plugin jetable `skraft-probe-cmd` (commandes `skraft-probe-cmd.md`, même nom que le plugin, et `other.md`), puis les vrais plugins `skraft-framework` (nom de manifeste `skraft`) et `skraft-backlog`.

| Contrôle | Issue | Verdict | Observé |
| --- | --- | --- | --- |
| `plugin-command-listed` | ouvre une issue en cas d'échec | pass | `skraft-probe-cmd:other` et `skraft-probe-cmd`, genre `skill`, aucun alias, aucun doublon ; `input.hint` rendu : `instructions for the skill` (pas l'`argument-hint` du fichier) |
| `plugin-command-input` | ouvre une issue en cas d'échec | pass | `invoke` rend `kind: agent-prompt` ; le texte tapé remplace `$ARGUMENTS` du corps (`placement: substituted`, `placeholderLeft: false`) ; `placement: absent` fait échouer le contrôle |
| `skraft-command-listed` | ouvre une issue en cas d'échec | pass | noms exposés `skraft` et `skraft-backlog:skraft-refine`, chacun une fois ; `rpc.skills.list()` : `{ name: skraft, pluginName: skraft, commandName: skraft, argumentHint }` et `{ name: skraft-refine, pluginName: skraft-backlog, commandName: skraft-backlog:skraft-refine, argumentHint }` ; le vrai `skraft.md` n'a pas de `$ARGUMENTS` : le texte tapé est ajouté à la fin du prompt (`placement: appended`) |

Lecture : le nom exposé suit la règle « nom de commande égal au nom du plugin : sans préfixe, sinon `<plugin>:<commande>` ». `/skraft` est donc exposé sans préfixe (le manifeste de skraft-framework se nomme `skraft`) et `/skraft-refine` sous `/skraft-backlog:skraft-refine`. Le texte tapé arrive au prompt, ajouté en fin ou substitué à `$ARGUMENTS` ; aucun conflit entre les deux plugins. Décision (barrière de #252) : le nom `/skraft` est exposé tel quel, la commande suffit, aucune extension ni intégration d'hôte supplémentaire.

Mesures de la sonde sur les trois contrôles de l'extension qui échouent déjà (`unknown-arg-ignored`, `decide-without-confirm`, `decide-after-cd`) : inchangées, ce sont les prémisses des issues #249, #244 et #245 que le pilote corrigé ne montre plus.

Mutations à la main : `plugin-command-listed` passe toujours → le test « aucune commande ou un doublon » échoue ; doublons ignorés → idem ; `skraft-command-listed` passe toujours → idem ; `placementOf` qui ne rend jamais `absent` → le test « entrée perdue » échoue. Restauré, tout passe.

### Mod Claude Code : effort des agents lancés — 2026-10-30 (branche explore/258-claude-effort, #258)

Question : le mod peut-il passer un niveau de réflexion (`low`…`max`) aux agents qu'il lance ? Mesuré par `node eng/host-probe/claude-mod-effort-trial.mjs` (essai, pas un contrôle à verdict ; `--rewriter-first`, `--capture`), sur darwin 25.5.0, Node v22.17.1, modèle de session `sonnet` (un modèle inconnu ne rapporte aucun effort). Versions : 2.1.291 (`claude` du PATH) et 2.1.314 (`--claude ~/.vscode-insiders/extensions/anthropic.claude-code-2.1.314-darwin-arm64/resources/native-binary/claude`) ; les deux donnent les mêmes résultats. Aucun appel de modèle : un hook `turn.step` répond lui-même à chaque requête (sans `next`), ou, avec `--capture`, `ANTHROPIC_BASE_URL` pointe un serveur local qui note `output_config.effort` de chaque requête et répond 400. Deux appels payants minuscules sur `sonnet` (2.1.291), avant d'écrire le serveur local : un essai dont le module n'a pas chargé (deux `on('turn.step')` sans matcher refusés), dont le prompt `skraft probe` a atteint le modèle, et un `-p` « Reply with the single word ok. » avec un `turn.step` qui réécrit `effort` à `low` (la requête n'était alors pas encore observable).

| Hôte | Comportement | Verdict | Version | Preuve |
| --- | --- | --- | --- | --- |
| Claude Code (mod) | `$.agent.spawn({ …, effort })` : le champ est ignoré sans erreur, valide (`max`) ou non (`nonsense`) ; l'entrée de l'événement `agent.spawn` n'a pas de clé `effort` ; l'effort de l'agent reste celui de son fichier, sinon le défaut de la session (`medium`) | oui | 2.1.291 et 2.1.314 | `spawnInputs` (clés `background, cwd, description, fork, model, name, parentModel, permissionMode, prompt, provider, subagentType, tool_use_id`) ; `fileNoneSpawnMax`/`fileLowSpawnMax`/`fileNoneSpawnBogus` : `medium`/`low`/`medium` aux étapes. Typage 2.1.314 : `AgentSpawnArgs` = `prompt` + `description, subagentType, model, name, cwd` |
| Claude Code (mod) | `$.agent.register({ name, description, prompt, model: 'inherit', effort })` accepte `effort` : un niveau (`low`, `max`), un entier (`7`) ; `nonsense` est refusé (`$.agent.register: "reg-bogus" refused: effort: Invalid input`) ; le type est `<plugin>:<name>`, lançable par `$.agent.spawn({ subagentType })` ; un nom réenregistré est remplacé (le niveau suivant s'applique) ; refus : le spawn qui suit répond `deny: Agent type … not found` | oui | 2.1.291 et 2.1.314 | `registered`, `spawned` ; étapes `regLow`=`high` (réenregistré), `regMax`=`max`, `regBudget`=`7` |
| Claude Code (mod) | `effort:` du frontmatter d'un agent du plugin est honoré quand le mod le lance par `$.agent.spawn` : `low` → `low`, `max` → `max`, absent → `medium` ; confirmé dans la requête (`output_config.effort`) | oui | 2.1.291 et 2.1.314 | étapes `fileLow`, `fileMax`, `fileNone` ; passe `--capture` : requêtes `low` pour `fm-low` |
| Claude Code (mod) | `turn.step` : `e.effort` est l'effort que le moteur va envoyer, `e.agentId` l'agent (absent pour la boucle principale) ; un hook voit les étapes des agents lancés par `$.agent.spawn` ; `next({ ...e, effort })` change l'effort : un hook plus bas le lit réécrit (`max` pour tous les sous-agents, la boucle principale intacte), et la requête part avec lui (`output_config.effort` = `low` pour une session à `medium`, `max` pour un sous-agent laissé à `medium`) ; un entier part sans `output_config.effort` (budget de réflexion) | oui | 2.1.291 et 2.1.314 | passes `--rewriter-first` et `--capture` ; un module seul qui réécrit et appelle `next` (cas du mod skraft) : même résultat, mesuré sur la boucle principale ; l'ordre des plugins compte pour deux modules (réécrivain au-dessus) |
| Claude Code (mod) | l'étape d'un sous-agent arrive après la résolution de `$.agent.spawn` : la table agentId → effort écrite à cette résolution est lue à temps, 10 lancements sur 10 en ordre séquentiel | oui | 2.1.291 | `resolved` et `steps` (`order`) |
| Claude Code (mod) | idem avec 3 lancements simultanés (`Promise.all`, comme `runMany`) : aucun pas n'est arrivé avant la résolution du `$.agent.spawn` de son agent, 60 pas sur 60 (4 passes de 5 lots de 3 : 3 sur 2.1.291, 1 sur 2.1.314), 60 agentId distincts ; pas de course observée, donc pas de contournement | oui, dans cet échantillon | 2.1.291 (45 pas), 2.1.314 (15 pas) | `node eng/host-probe/claude-mod-effort-trial.mjs --concurrent` : `steps[].spawnResolved` (`true` pour tous) ; `-p`, `sonnet`, serveur local, sans appel de modèle. La probe note la résolution dans le module ; la table du moteur est écrite quelques micro-tâches plus tard, avant toute requête réseau du sous-agent |
| Claude Code (mod) | l'hôte ne dit pas qu'il a ignoré ou refusé un effort : `$.agent.spawn` ne rejette pas, l'événement `agent.spawn` n'est pas modifié, `$.agent.list()` n'a pas d'effort. Seul `$.agent.register` refuse (message fixe, `effort: Invalid input`) | oui | 2.1.291 et 2.1.314 | `registered.bogus`, `list` (`id, description, type, status, spawnedBy`) |

Lecture : sous Claude Code, le mod peut appliquer l'effort que skraft assigne, sans variante par couple (agent, effort) : le `turn.step` du module réécrit `effort` sur chaque requête d'un sous-agent connu par son `agentId`. Décision : implémenté (voir `agent-runner.mjs` `createAgentEfforts`, `driver.turnStep`, le hook de `hooks/skraft-mod.tsx`). Variante par couple via `$.agent.register` : écartée, elle exige de relire et recopier le fichier d'agent (corps, `tools`, `skills`, champs propres à l'hôte) dans un `AgentSpec`, de nommer des types `<plugin>:<agent>-<effort>` que ni `doctor` ni les revues ne connaissent, et de les recréer à chaque chargement ; le seul gain, un refus explicite d'un effort invalide, est déjà couvert par la validation de la configuration.

Non mesuré : le hook `turn.step` de `skraft-mod.tsx` lui-même sous `claude plugin test` (2.1.291) : `$.turn.step` du kit répond `{}` sans appeler le hook du module (un hook qui lève n'y change rien), et le kit ne rend pas l'`agentId` d'un spawn ; la décision est testée par `driver.turnStep` (`subagent-effort.test.mjs`), le hook n'est qu'un câblage de deux lignes ; l'interaction avec `CLAUDE_CODE_EFFORT_LEVEL` (l'étape voit déjà l'effort de la variable ; `doctor` avertit déjà qu'elle prime) et avec un effort que le modèle ne prend pas (la requête part sans `output_config.effort` ; `e.effort` est absent pour un modèle sans effort, mais la réécriture sur un tel modèle n'est pas mesurée) ; lancements en parallèle de plus de 3 agents, d'agents longs (plusieurs pas) ou sous charge ; session interactive et VS Code ; un modèle autre que `sonnet`. Avertissement `doctor` ou événement « effort ignoré » : pas écrits, aucune source fiable (l'hôte ne le dit pas) ; un suivi possible est de journaliser l'`e.effort` vu par le dernier hook, ce que la table agentId → effort permettrait si le journal le demande.

### Sonde d'hôte Copilot — 2026-10-30 (branche feat/429-phases-relecture, phase non déclarée, #429)

Copilot CLI GitHub Copilot CLI 1.0.105. · SDK 1.0.105 · Node v22.17.1 · darwin 25.5.0. Aucun appel de modèle (`npm run probe:copilot -- --require workflow-undeclared-phase`, sans `--agent-calls` ni `--report-issues`), CLI connecté.

Question : dans un run, `ctx.phase` d'un titre que `meta.phases` ne déclare pas lève-t-il, ou l'hôte l'ignore-t-il ? Le pilote relaie chaque phase du moteur par `ctx.phase` (`ctx-progress.mjs`) ; un workflow éjecté (`.skraft/pipeline.skraft.dot`) peut nommer une phase que `SKRAFT_PIPELINE_META` ne déclare pas, et `defineWorkflow` fige `meta` à l'enregistrement, avant que le répertoire soit connu.

| Contrôle | Issue | Verdict | Observé |
| --- | --- | --- | --- |
| `workflow-undeclared-phase` | — | pass | run `completed`, `threw: false` ; `getRunDetail` liste `Probe` (`ordinal` 0, `entryCount` 1) puis `UNDECLARED` (`ordinal: null`, `status: completed`, `entryCount` 1) ; `declaredPhaseCount` 1 |
| `workflow-undeclared-phase`, mutation à la main : `UNDECLARED_PHASE = 'Probe'` (titre déclaré) | — | fail | seule `Probe` est listée : le contrôle ne passe que si la phase entrée est listée sans ordinal. Restauré, `pass` |

Lecture : `pass`. Copilot CLI 1.0.105 garde une phase que la meta ne déclare pas comme une phase à part, sans ordinal ; `ctx.phase` ne lève pas. Décision : le pilote garde le relais tel quel (branche KEEP), sans filtre ni `try`. « Déclarer les phases depuis le DOT » ne pourrait de toute façon épingler que celles du DOT du plugin (la meta est figée à l'enregistrement) ; un test épingle la liste déclarée sur les phases du DOT du plugin.

### Sonde d'hôte Copilot — 2026-10-30 (branche fix/418-canvas-gaps, phase non déclarée ouverte avant une phase déclarée)

Copilot CLI GitHub Copilot CLI 1.0.105. · SDK 1.0.105 · Node v22.17.1 · darwin 25.5.0. Aucun appel de modèle (`npm run probe:copilot -- --require workflow-undeclared-phase`, sans `--agent-calls` ni `--report-issues`), CLI connecté.

Question : la phase déclarée (`Probe`) ouverte après une phase non déclarée (`UNDECLARED`) garde-t-elle son ordinal ? Le pilote relaie les phases d'un workflow éjecté dans l'ordre du DOT, une phase que `meta.phases` ne déclare pas pouvant précéder une phase déclarée. Le contrôle ouvre désormais `Probe`, puis `UNDECLARED`, puis `Probe`. Il passe seulement si `UNDECLARED` est listée avec `ordinal: null` et `entryCount` > 0, et si `Probe` est listée avec `ordinal` 0 et `entryCount` 2 (ses deux entrées comptées). `currentPhase` n'entre pas dans le verdict : l'hôte la rend `null` une fois le run terminé.

| Contrôle | Issue | Verdict | Observé |
| --- | --- | --- | --- |
| `workflow-undeclared-phase` | — | pass | run `completed`, `threw: false` ; `getRunDetail` liste `Probe` (`ordinal` 0, `entryCount` 2) puis `UNDECLARED` (`ordinal: null`, `entryCount` 1) ; `declaredPhaseCount` 1, `currentPhase` `null` |

Lecture : `pass`. Copilot CLI 1.0.105 laisse à la phase déclarée son ordinal (0) et compte ses deux entrées quand une phase non déclarée s'est intercalée. Le contrôle échoue (`fail`) sur un hôte qui retirerait l'ordinal (hôte simulé `shifts`) ou oublierait l'entrée ouverte après la phase non déclarée (hôte simulé `forgets`) ; ces deux échecs sont mesurés sur l'hôte simulé des tests d'outillage, non sur le vrai. Comment l'app Copilot, la vue `/workflows` et VS Code dessinent ces phases reste non mesuré (la sonde lit `getRunDetail`, pas un rendu).

### Mod Claude Code : forme de `$.tool.list()` et permission de `$.mcp.call` — 2026-10-30 (branche test/422-mod-mcp-wiring, #422)

> Historique. Depuis #470 (2026-11-01), le moteur n'appelle plus aucun serveur MCP : ces mesures ne fondent plus rien, et l'essai `claude-mod-mcp-trial.mjs` a été retiré (#473).

Mesuré par `node eng/host-probe/claude-mod-mcp-trial.mjs` (trois passes : outils accordés par `--allowedTools`, rien d'accordé, serveur accordé par `permissions.allow: ["mcp__skraft-probe-mcp"]` dans le `.claude/settings.json` du dossier de travail), sur darwin 25.5.0, Node v22.17.1, `claude -p` avec un modèle inexistant : aucun appel de modèle. Versions : 2.1.291 (`claude` du PATH, `~/.local/share/claude/versions/2.1.291`) et 2.1.314 (`node eng/host-probe/claude-mod-mcp-trial.mjs --claude ~/.vscode-insiders/extensions/anthropic.claude-code-2.1.314-darwin-arm64/resources/native-binary/claude`). Les deux versions donnent les mêmes résultats, passe par passe. Non écrits, en attente de la mesure interactive du propriétaire : la documentation qui dit comment autoriser le serveur GitHub dans Claude Code, et l'avertissement de `skraft doctor` ; aucune règle de `.claude/settings.json` ne s'est montrée efficace sous `-p`, il n'y a donc pas de forme à recommander.

| Hôte | Comportement | Verdict | Version | Preuve |
| --- | --- | --- | --- | --- |
| Claude Code (mod) | forme d'une entrée de `$.tool.list()` : un objet `{ description, mcp, name }`, `name` = `mcp__<serveur>__<outil>`, `mcp: true` pour un outil MCP ; 33 outils listés dont 4 `mcp: true` (les trois du serveur de la sonde et un quatrième non identifié) | oui | Claude Code 2.1.291 et 2.1.314 | essai, champ `tools` (`type: "object"`, `keys: ["description","mcp","name"]`) et `listed` (`count: 33`, `mcpCount: 4`) ; typage `ToolInfo` de 2.1.314 |
| Claude Code (mod) | appel sans permission accordée : `$.mcp.call` rejette `refused: Claude requested permissions to use mcp__skraft-probe-mcp__<outil>, but you haven't granted it yet.` ; le typage 2.1.314 (« No permission prompt ») est contredit sous `-p` | oui, sous `-p` | Claude Code 2.1.291 et 2.1.314 | passe sans `--allowedTools` : `echo`, `touch` et `fail` rejetés |
| Claude Code (mod) | appel accordé par `--allowedTools mcp__<serveur>__echo,mcp__<serveur>__fail` : résout `{ content: [{ type: 'text', text: 'echo:skraft-probe-sentinel' }], isError: false }` ; `touch`, non accordé, rejeté dans cette passe | oui, sous `-p` | Claude Code 2.1.291 et 2.1.314 | passe accordée |
| Claude Code (mod) | appel accordé par `permissions.allow: ["mcp__skraft-probe-mcp"]` dans `<dossier>/.claude/settings.json`, sans `--allowedTools` : rejeté comme sans accord (`echo`, `touch`, `fail`). Seule la forme de règle de serveur est mesurée : les formes outil et `__*` ne sont pas essayées par l'essai commité | non, sous `-p` | Claude Code 2.1.291 et 2.1.314 | passe `settings`. Cause non mesurée : dossier non approuvé sous `-p`, règle non lue au moment de l'appel du mod, ou forme de règle |
| Claude Code (mod) | erreur de l'outil : résout `{ content: [{ type: 'text', text: 'skraft-probe-tool-error' }], isError: true }` sans rejeter, quand l'outil est accordé | oui | Claude Code 2.1.291 et 2.1.314 | passe accordée, outil `fail` |
| Claude Code (mod) | outil absent, serveur mort ou absent : rejette `no connected MCP tool "<outil>" on a server named "<serveur>"`, les trois cas indistincts | oui | Claude Code 2.1.291 et 2.1.314 | `unknownTool`, `failingServer`, `absentServer`, identiques dans les trois passes |

### Sonde d'hôte Copilot — 2026-10-30 (branche feat/430-canvas-navigation-durcissement, panneau déjà ouvert, autre onglet)

Copilot CLI GitHub Copilot CLI 1.0.105. · SDK 1.0.105 · Node v22.17.1 · darwin 25.5.0. Aucun appel de modèle (`npm run probe:copilot`, sans `--agent-calls` ni `--report-issues`).

Question : rouvrir une instance de canvas déjà ouverte avec un autre `input` (`{ tab: 'configuration' }`) rappelle-t-il le `open` de l'extension avec ce nouvel `input` ? Le canvas `skraft-pipeline` en dépend (#430) : il pousse alors l'onglet à la page déjà ouverte par son flux.

| Contrôle | Issue | Verdict | Observé |
| --- | --- | --- | --- |
| `canvas-reopen-other-tab` | — | pass | `open` entendu deux fois (`input` `{}` puis `{ tab: 'configuration' }`) ; l'hôte rend et garde (`listOpen`) l'url `…/?t=skraft-probe-token&tab=configuration`, et émet un `session.canvas.opened` pour chaque ouverture, le second avec cette url et `input: { tab: 'configuration' }` |

Lecture : `pass`, et l'url rendue, gardée et portée par `session.canvas.opened` porte `&tab=`. L'hôte donne donc aux rendus la nouvelle url ; qu'un rendu recharge un panneau déjà monté reste non mesuré (la sonde est headless). La trame `focus` poussée par le serveur déplace la page dans les deux cas. Les contrôles `unknown-arg-ignored`, `decide-without-confirm` et `decide-after-cd` restent `fail` comme avant : ce sont les prémisses des issues #249, #244 et #245 que le pilote corrigé ne montre plus ; aucun autre contrôle n'a changé de verdict.

### Serveurs MCP depuis le pilote, par hôte — 2026-10-30 (branche chore/400-mcp-from-driver, #400)

> Historique. Depuis #470 (2026-11-01), le moteur n'appelle plus aucun serveur MCP : ces mesures ne fondent plus rien, et les contrôles MCP de la sonde ont été retirés (#473).

Question : le code du pilote d'un hôte peut-il lister les serveurs MCP que le développeur a configurés, appeler un de leurs outils et en lire le résultat, sans passer par le modèle ? Mesuré sur darwin 25.5.0, Node v22.17.1, avec le serveur MCP stdio sans dépendance de la sonde (`echo` et `fail` en `readOnlyHint`, `touch` sans ; `fail` répond `isError: true`), un serveur dont le processus meurt avant la poignée de main, et un nom de serveur jamais configuré. Aucun appel de modèle.

- Copilot CLI : contrôles de `eng/host-probe/copilot-probe.mjs` (section de sonde ci-dessous).
- Claude Code : essai rejouable `node eng/host-probe/claude-mod-mcp-trial.mjs` (un essai, pas un contrôle à verdict) : `claude -p` avec `--plugin-dir` sur un mod jetable dont le hook `prompt.submit` appelle `$.mcp.call`, écrit ce qu'il reçoit et rend `{ drop }` (aucun tour ne démarre ; le modèle nommé n'existe pas), le serveur de la sonde par `--mcp-config --strict-mcp-config` ; une passe avec `--allowedTools` sur `echo` et `fail`, une sans rien accorder.

| Hôte | Comportement | Verdict | Version | Preuve |
| --- | --- | --- | --- | --- |
| Copilot CLI (extension, run de workflow) | lister les serveurs et leur statut : `session.rpc.mcp.list()` ; leurs outils : `session.rpc.mcp.listTools({ serverName })` | oui | CLI 1.0.102-1, SDK 1.0.102-1 | `mcp-tool-from-workflow` ; typages `copilot-sdk/generated/rpc.d.ts` l. 35735-35755 (`mcp.list`, `mcp.listTools`, `@experimental`), `extension.d.ts` l. 59 (`joinSession` rend une `CopilotSession`, `session.d.ts` l. 98 `rpc`) |
| Copilot CLI | appeler un outil et lire son résultat : `session.rpc.tools.execute({ name: '<serveur>-<outil>', arguments })` rend `{ resultType, textResultForLlm, contents }` | oui | CLI 1.0.102-1 | `mcp-tool-from-workflow` (`echo:skraft-probe-sentinel` lu dans le run) ; `rpc.d.ts` l. 36306 (`tools.execute`, « currently offered tool set ») |
| Copilot CLI | permission : un outil sans `readOnlyHint` passe par `onPermissionRequest` de l'hôte (`kind: 'mcp'`, `toolName: '<serveur>-<outil>'`), une fois par appel ; refusé, `resultType: 'rejected'` sans lever ; un outil `readOnlyHint` ne demande rien | oui | CLI 1.0.102-1 | `mcp-permission-from-workflow`. Dans une session interactive, la demande arrive à la personne : non mesuré |
| Copilot CLI | serveur absent, mort ou outil absent : `listTools` lève `MCP server "<nom>" is not connected` ; un serveur dont le processus meurt est listé `failed` avec son `error` ; `tools.execute` d'un outil absent rend `resultType: 'failure'` (`Tool '<nom>' does not exist.`) sans lever | oui | CLI 1.0.102-1 | `mcp-unavailable-from-workflow` ; statuts `copilot-sdk/generated/session-events.d.ts` l. 1568. `needs-auth`, `disabled`, `stopped`, `pending` : non mesurés (aucun serveur distant OAuth, aucun serveur désactivé) ; `denied` et `timeout` de `resultType` : non mesurés |
| Copilot CLI | erreur de l'outil (`isError: true`) : `resultType: 'failure'`, texte `MCP server '<serveur>': <texte de l'outil>` | oui | CLI 1.0.102-1 | `mcp-tool-error-from-workflow` |
| Copilot CLI | `session.rpc.mcp.apps.callTool` | non | CLI 1.0.102-1 | essai manuel, non rejouable : « The "mcp-apps" capability is not available in this session » ; `rpc.d.ts` l. 35933 (réservé à une vue MCP App). Non retenu |
| Copilot CLI | un serveur du développeur dans `~/.copilot/mcp-config.json` listé dans la session SDK headless | non mesuré | CLI 1.0.102-1 | la sonde liste un `github-mcp-server` connecté à 0 outil, et cette machine en configure un de ce nom dans `~/.copilot/mcp-config.json` ; mais le serveur intégré porte le même nom : rien ne dit lequel est listé. À mesurer avec un serveur de nom unique dans une configuration isolée |
| Copilot CLI | un serveur du `.mcp.json` du dossier de travail | non mesuré | CLI 1.0.102-1 | essai manuel, non rejouable, dans un dossier temporaire non git, non approuvé : non chargé. Dans un dépôt approuvé : non mesuré |
| Copilot CLI | serveur GitHub intégré (`github-mcp-server`) visible de l'extension, avec ses outils | non mesuré | CLI 1.0.102-1 | `github-mcp-in-session` non concluant (connecté, 0 outil). Lu dans `cli-main.js`, non mesuré : le CLI l'ajoute à son démarrage quand il est connecté (`mcp.configureGitHub({ authInfo })`), et un `github-mcp-server` configuré par le développeur le remplace. À mesurer dans une session CLI interactive connectée |
| Claude Code (mod) | appeler un outil et lire son résultat : `$.mcp.call(server, tool, args)` rend `{ content, isError }` | oui, avec une permission accordée | Claude Code 2.1.291 | `claude-mod-mcp-trial.mjs`, passe accordée : `echo:skraft-probe-sentinel`, `isError: false`. Typage : `claude-code.d.ts` 2.1.310 l. 2750-2788 (`$.mcp.call`, `$.mcp.connect`) |
| Claude Code (mod) | erreur de l'outil : `$.mcp.call` résout `{ content, isError: true }` sans rejeter | oui | Claude Code 2.1.291 | même essai, outil `fail` accordé : `isError: true`, texte `skraft-probe-tool-error` |
| Claude Code (mod) | permission : sans permission accordée, `$.mcp.call` rejette `refused: Claude requested permissions to use mcp__<serveur>__<outil>, but you haven't granted it yet.`, `readOnlyHint` ou non ; `touch`, non accordé, est refusé dans les deux passes | mesuré sous `-p` | Claude Code 2.1.291 | même essai, passe sans `--allowedTools`. Le typage 2.1.310 dit « No permission prompt » : contredit par la mesure 2.1.291 ; 2.1.310 et la session interactive (dialogue de permission) : non mesurés. 2.1.314 sous `-p` : même refus, voir la section #422 ci-dessus |
| Claude Code (mod) | lister : `$.tool.list()` rend les outils `mcp__<serveur>__<outil>` ; l'API n'expose ni la liste des serveurs ni leur statut | oui (outils seulement) | Claude Code 2.1.291 | même essai ; `claude-code.d.ts` 2.1.310 l. 3097. Forme des entrées (`{ description, mcp, name }`) mesurée sur 2.1.291 et 2.1.314 : voir la section #422 ci-dessus |
| Claude Code (mod) | serveur absent, mort ou outil absent : `$.mcp.call` rejette `no connected MCP tool "<outil>" on a server named "<serveur>"`, les trois cas indistincts | oui | Claude Code 2.1.291 | même essai. `$.mcp.connect` ne vaut que pour un serveur du manifeste du plugin (`McpConnectRefusal`, l. 6071) |
| VS Code, pilote SDK (`skraft-run.mjs`) | le moteur tourne dans l'extension d'une session Copilot CLI headless : même API que Copilot CLI | non mesuré (déduit) | CLI 1.0.102-1 | `skraft-run.mjs` n'a pas tourné. Déduit : il ouvre la session par le même `createSession` (`pluginDirectories`, `requestExtensions`) que la sonde (`drivers/copilot-sdk/sdk-pipeline-run.mjs` l. 92-98), sans `mcpServers` : il ne verrait que les serveurs de la configuration de Copilot CLI. Les serveurs configurés dans VS Code : le CLI 1.0.102-1 ne lit plus `.vscode/mcp.json` (« support for .vscode/mcp.json has been removed », `cli-main.js`), non mesuré sous VS Code |
| VS Code, boucle d'agent (`skraft next`) | le moteur tourne dans `node skraft.mjs`, sans session d'hôte : il ne voit aucun serveur MCP de VS Code | non | — | par construction : `drivers/cli/skraft.mjs` câble `createNodeAdapters` dans un processus Node ; seuls les agents de VS Code (le modèle) atteignent ses serveurs MCP |
| tout hôte | serveur Azure DevOps (`@azure-devops/mcp`) : lecture du work item et commentaire de suivi (#395, #396, `azure-mcp.mjs`, serveur `ado`) | non mesuré | — | aucune organisation Azure DevOps de test ; la lecture du work item et le commentaire de suivi sont construits sur le double en mémoire du serveur et sur les sessions simulées. Reste à mesurer : noms d'outils (work item, PR, commentaire), authentification (`az login` ou PAT) au démarrage du serveur, statut quand elle manque, sous Copilot CLI et Claude Code |
| Azure Repos | `#<id>` dans la description envoyée par `az repos pr create --description=@fichier` lie le work item ; `Fixes #<id>` le passe à l'état terminé quand la pull request est complétée (#417, `az-code-host.mjs` `storyLink`) | non mesuré | — | aucune organisation Azure DevOps de test ; la forme vient de Microsoft Learn (auto-complete work items with pull requests), le test d'intégration ne vérifie que le texte écrit |
| `@azure-devops/mcp` 2.11.0 : `wit_work_item_write` (`create`) et `wit_work_item_link_write` (`link`, `type: "related"`) pour une partie d'une story découpée (#417) | non mesuré | — | noms lus dans le source v2.11.0 (`src/tools/work-items.ts`), appels non faits ; repli : `az boards work-item relation add --relation-type Related` |
| texte du skill `azure-boards-work-items` (une partie du découpage a le type de l'origine et un lien `Related`, jamais `Parent` entre deux items du même type) (#417) | non vérifié (Vally en pause) | — | aucun test de skill ni d'eval ; jugé à la relecture |
| tout hôte | serveur MCP GitHub, outils de lecture d'issue et de commentaire | non mesuré | — | demande un serveur GitHub connecté avec ses outils ; non disponible sur cette machine en session headless (voir ci-dessus) |
| tout hôte | forme des réponses du serveur GitHub que le moteur lit (#401) : `html_url` d'une issue, d'une PR et d'un commentaire ; `url` rendu par `create_pull_request`, `update_pull_request`, `add_issue_comment` et `update_issue_comment` ; `merged_at` d'une PR fusionnée listée (absent d'une PR fermée) ; commentaires en tableau (`issue_read` `get_comments`) ; `login` de `get_me` | non mesuré (lu dans github-mcp-server v2.0.3) | — | `pkg/github/minimal_types.go`, `issues.go`, `pullrequests.go` de v2.0.3. Le moteur refuse toute URL hors `https://github.com/<owner>/<repo>/…` du dépôt en cours et repasse par `gh` sur une réponse qu'il ne sait pas lire ; une PR fermée sans `merged_at` est laissée à `gh` |

### Sonde d'hôte Copilot — 2026-10-30 (branche chore/400-mcp-from-driver, serveurs MCP depuis l'extension)

> Historique : contrôles retirés de la sonde par #473, le moteur n'appelant plus de serveur MCP (#470).

Copilot CLI GitHub Copilot CLI 1.0.102-1. · SDK 1.0.102-1 · Node v22.17.1 · darwin 25.5.0. Aucun appel de modèle.

| Contrôle | Issue | Verdict | Observé |
| --- | --- | --- | --- |
| `extension-loads-agent-plugins` | — | pass | {"toolOffered":true,"extensions":[{"name":"microcks-canvas","status":"running"},{"name":"skraft-probe-agent:skraft-probe-a","status":"running"},{"name":"skraft-probe-legacy:skraft-probe-l","status":"running"}]} |
| `extension-loads-claude-plugin` | — | pass | {"toolOffered":true} |
| `cwd-after-cd` | #245 | pass | {"atLoad":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-OcVTbC/repo-a","processCwdAfter":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-OcVTbC/repo-a","trackedAfter":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe |
| `snapshot-working-directory` | — | pass | {"atLoad":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-OcVTbC/repo-a","afterCd":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-OcVTbC/repo-b","repoA":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-OcVTbC/repo-a" |
| `confirm-from-tool` | #244 | pass | {"elicitationCapability":true,"mode":"interactive","modeError":null,"accepted":{"value":true},"declined":{"value":false},"hostAsked":2} |
| `confirm-in-autopilot` | #244 | inconclusive | {"result":null,"hostAsked":0} |
| `confirm-from-workflow` | #244 | pass | {"status":"completed","result":{"hasSession":true,"elicitation":true,"value":true},"error":null} |
| `confirm-joined-session-from-workflow` | — | pass | {"status":"completed","result":{"elicitation":true,"mode":"interactive","value":true},"error":null} |
| `select-joined-session-from-workflow` | — | pass | {"accepted":{"elicitation":true,"value":"RATIFIED"},"declined":{"elicitation":true,"value":null},"requests":[{"fields":["selection"],"options":["RATIFIED","REJECTED"]},{"fields":["selection"],"options":["RATIFIED","REJECTED"]}]} |
| `input-joined-session-from-workflow` | — | pass | {"accepted":{"elicitation":true,"value":"skraft probe instruction"},"declined":{"elicitation":true,"value":null},"requests":[{"fields":["value"],"options":null},{"fields":["value"],"options":null}]} |
| `throwing-workflow` | #247 | pass | {"status":"error","hasResult":false,"error":"Request workflow.execute failed with message: skraft-probe-sentinel","failure":null} |
| `copilot-model-refusal` | — | inconclusive | {"reason":"needs --agent-calls: each of these checks starts one agent, which may spend AI credits"} |
| `copilot-effort-refusal` | — | inconclusive | {"reason":"needs --agent-calls: each of these checks starts one agent, which may spend AI credits"} |
| `broken-workflow-isolation` | #246 | pass | {"toolOffered":false} |
| `bad-tool-name-isolation` | #246 | pass | {"status":"rpc-error","error":"No workflow registered with name \"skraft-probe-iso\""} |
| `canvas-accepted-at-join` | — | pass | {"toolOffered":true,"canvasListed":true,"error":null,"createCanvas":true} |
| `canvas-open-headless` | — | pass | {"error":null,"url":"http://127.0.0.1:64922/?t=skraft-probe-token","queryKept":true,"sameUrlAgain":true,"page":200,"openCalls":2,"hostCanvases":null,"sessionWorkingDirectory":"/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-OcVTbC/repo-a","title":"skraft probe canvas"} |
| `canvas-action-invoke` | — | pass | {"error":null,"result":{"result":{"ok":true,"opened":2}}} |
| `confirm-from-canvas` | — | pass | {"answer":{"value":true,"error":null},"hostAsked":1} |
| `canvas-close` | — | pass | {"closed":["skraft-probe-instance"]} |
| `canvas-open-from-extension` | — | pass | {"answer":{"result":{"instanceId":"skraft-probe-self","extensionId":"plugin:skraft-probe-canvas:skraft-probe-canvas","extensionName":"skraft-probe-canvas:skraft-probe-canvas","canvasId":"skraft-probe-canvas","title":"skraft probe canvas","status":"open","url":"http://127.0.0.1:64924/?t=skraft-probe- |
| `canvas-agent-tools` | — | pass | {"without":[],"withRenderer":["invoke_canvas_action","list_canvas_capabilities","open_canvas"]} |
| `mcp-tool-from-workflow` | #400 | pass | {"servers":[{"name":"github-mcp-server","status":"connected"},{"name":"skraft-probe-mcp","status":"connected"},{"name":"skraft-probe-mcp-failing","status":"failed","error":"MCP server process exited before completing the MCP initialize handshake (exit code 3)"}],"tools":["echo","touch","fail"],"echo |
| `mcp-permission-from-workflow` | #400 | pass | {"approvedAsked":["skraft-probe-mcp-touch"],"approved":{"type":"success","text":"touched"},"rejectedAsked":["skraft-probe-mcp-touch"],"rejected":{"type":"rejected","text":"The user rejected this tool call."}} |
| `mcp-unavailable-from-workflow` | #400 | pass | {"absentServer":{"error":"Request session.mcp.listTools failed with message: MCP server \"skraft-probe-mcp-absent\" is not connected"},"failing":{"name":"skraft-probe-mcp-failing","status":"failed","error":"MCP server process exited before completing the MCP initialize handshake (exit code 3)"},"abs |
| `mcp-tool-error-from-workflow` | #400 | pass | {"fail":{"type":"failure","text":"MCP server 'skraft-probe-mcp': skraft-probe-tool-error"}} |
| `github-mcp-in-session` | #400 | inconclusive | {"listed":true,"status":"connected","github":{"tools":0}} |
| `skraft-extension-loaded` | — | pass | {"skraftDecideOffered":true} |
| `skraft-workflow-registered` | — | pass | {"status":"completed","result":{"status":"refused","slug":null,"phase":null,"code":"invalid-slug","reason":"slug must be kebab-case: lowercase letters and digits, joined by single hyphens"},"error":null} |
| `unknown-arg-ignored` | #249 | fail | {"status":"completed","result":{"status":"refused","slug":null,"phase":null,"code":"invalid-args","reason":"the workflow takes only slug, issue, title, base, fromArtifacts, configure (true or false) and agentIds; nothing was started"},"error":null} |
| `decide-without-confirm` | #244 | fail | {"toolResult":"Refused: you did not answer the question in Copilot; answer it with skraft decide adr-0 RATIFIED\|REJECTED typed in a terminal; nothing was recorded.","answeredBy":[],"hostAsked":1} |
| `skraft-canvas-registered` | — | pass | {"declared":true,"error":null} |
| `skraft-canvas-opens` | — | pass | {"error":null,"title":"skraft probe-question","status":"waiting","loopback":true,"tokenInUrl":true,"page":200,"pageWithoutToken":403,"csp":"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'","question":"adr-0","contentStatus":"waiting"} |
| `skraft-canvas-read-only` | — | pass | {"posted":{"status":404,"body":{"error":"nothing here"}},"answeredBy":[],"hostAsked":0} |
| `skraft-decide-one-question` | — | pass | {"toolResult":"Recorded: probe-question: adr-0 answered RATIFIED; run the pipeline again to go on. Resume the paused skraft-pipeline run (/workflows).","requests":[{"fields":["selection"],"options":["RATIFIED","REJECTED"]}],"answered":[["RATIFIED","host-confirmed"]]} |
| `decide-after-cd` | #245 | fail | {"toolResult":"Recorded: probe-question: adr-0 answered RATIFIED; run the pipeline again to go on. Resume the paused skraft-pipeline run (/workflows).","answeredInSecondRepo":true} |
| `session-agents` | — | pass | {"agentFiles":19,"missing":[],"sample":[{"id":"skraft:finding-refuter","name":"skraft:finding-refuter"},{"id":"skraft:business-alignment-lens","name":"skraft:business-alignment-lens"},{"id":"skraft:fitness-lens","name":"skraft:fitness-lens"},{"id":"skraft:solution-researcher","name":"skraft:solution |
| `copilot-models-available` | — | inconclusive | {"configured":[]} |
| `skraft-tool-names-free` | — | pass | {"native":["bash","create","dynamic_workflows_manage","edit","extensions_manage","extensions_reload","glob","grep","list_agents","list_bash","read_agent","read_bash","run_dynamic_workflow","semantic_code_search","skill","sql","stop_bash","task","view","web_fetch","write_agent"],"skraft":["skraft_dec |

### Sonde d'hôte Copilot — 2026-10-29 (branche feat/355-configuration-canvas, onglet Configuration)

Copilot CLI GitHub Copilot CLI 1.0.102-1. · SDK 1.0.102-1 · Node v22.17.1 · darwin 25.5.0. Aucun appel de modèle.

| Contrôle | Issue | Verdict | Observé |
| --- | --- | --- | --- |
| `extension-loads-agent-plugins` | — | pass | {"toolOffered":true,"extensions":[{"name":"microcks-canvas","status":"running"},{"name":"skraft-probe-agent:skraft-probe-a","status":"running"},{"name":"skraft-probe-legacy:skraft-probe-l","status":"running"}]} |
| `extension-loads-claude-plugin` | — | pass | {"toolOffered":true} |
| `cwd-after-cd` | #245 | pass | {"atLoad":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-X2UL5f/repo-a","processCwdAfter":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-X2UL5f/repo-a","trackedAfter":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe |
| `snapshot-working-directory` | — | pass | {"atLoad":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-X2UL5f/repo-a","afterCd":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-X2UL5f/repo-b","repoA":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-X2UL5f/repo-a" |
| `confirm-from-tool` | #244 | pass | {"elicitationCapability":true,"mode":"interactive","modeError":null,"accepted":{"value":true},"declined":{"value":false},"hostAsked":2} |
| `confirm-in-autopilot` | #244 | inconclusive | {"result":null,"hostAsked":0} |
| `confirm-from-workflow` | #244 | pass | {"status":"completed","result":{"hasSession":true,"elicitation":true,"value":true},"error":null} |
| `confirm-joined-session-from-workflow` | — | pass | {"status":"completed","result":{"elicitation":true,"mode":"interactive","value":true},"error":null} |
| `select-joined-session-from-workflow` | — | pass | {"accepted":{"elicitation":true,"value":"RATIFIED"},"declined":{"elicitation":true,"value":null},"requests":[{"fields":["selection"],"options":["RATIFIED","REJECTED"]},{"fields":["selection"],"options":["RATIFIED","REJECTED"]}]} |
| `input-joined-session-from-workflow` | — | pass | {"accepted":{"elicitation":true,"value":"skraft probe instruction"},"declined":{"elicitation":true,"value":null},"requests":[{"fields":["value"],"options":null},{"fields":["value"],"options":null}]} |
| `throwing-workflow` | #247 | pass | {"status":"error","hasResult":false,"error":"Request workflow.execute failed with message: skraft-probe-sentinel","failure":null} |
| `copilot-model-refusal` | — | inconclusive | {"reason":"needs --agent-calls: each of these checks starts one agent, which may spend AI credits"} |
| `copilot-effort-refusal` | — | inconclusive | {"reason":"needs --agent-calls: each of these checks starts one agent, which may spend AI credits"} |
| `broken-workflow-isolation` | #246 | pass | {"toolOffered":false} |
| `bad-tool-name-isolation` | #246 | pass | {"status":"rpc-error","error":"No workflow registered with name \"skraft-probe-iso\""} |
| `canvas-accepted-at-join` | — | pass | {"toolOffered":true,"canvasListed":true,"error":null,"createCanvas":true} |
| `canvas-open-headless` | — | pass | {"error":null,"url":"http://127.0.0.1:60185/?t=skraft-probe-token","queryKept":true,"sameUrlAgain":true,"page":200,"openCalls":2,"hostCanvases":null,"sessionWorkingDirectory":"/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-X2UL5f/repo-a","title":"skraft probe canvas"} |
| `canvas-action-invoke` | — | pass | {"error":null,"result":{"result":{"ok":true,"opened":2}}} |
| `confirm-from-canvas` | — | pass | {"answer":{"value":true,"error":null},"hostAsked":1} |
| `canvas-close` | — | pass | {"closed":["skraft-probe-instance"]} |
| `canvas-open-from-extension` | — | pass | {"answer":{"result":{"instanceId":"skraft-probe-self","extensionId":"plugin:skraft-probe-canvas:skraft-probe-canvas","extensionName":"skraft-probe-canvas:skraft-probe-canvas","canvasId":"skraft-probe-canvas","title":"skraft probe canvas","status":"open","url":"http://127.0.0.1:60187/?t=skraft-probe- |
| `canvas-agent-tools` | — | pass | {"without":[],"withRenderer":["invoke_canvas_action","list_canvas_capabilities","open_canvas"]} |
| `skraft-extension-loaded` | — | pass | {"skraftDecideOffered":true} |
| `skraft-workflow-registered` | — | pass | {"status":"completed","result":{"status":"refused","slug":null,"phase":null,"code":"invalid-slug","reason":"slug must be kebab-case: lowercase letters and digits, joined by single hyphens"},"error":null} |
| `unknown-arg-ignored` | #249 | fail | {"status":"completed","result":{"status":"refused","slug":null,"phase":null,"code":"invalid-args","reason":"the workflow takes only slug, issue, title, base, fromArtifacts, configure (true or false) and agentIds; nothing was started"},"error":null} |
| `decide-without-confirm` | #244 | fail | {"toolResult":"Refused: you did not answer the question in Copilot; answer it with skraft decide adr-0 RATIFIED\|REJECTED typed in a terminal; nothing was recorded.","answeredBy":[],"hostAsked":1} |
| `skraft-canvas-registered` | — | pass | {"declared":true,"error":null} |
| `skraft-canvas-opens` | — | pass | {"error":null,"title":"skraft probe-question","status":"waiting","loopback":true,"tokenInUrl":true,"page":200,"pageWithoutToken":403,"csp":"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'","question":"adr-0","contentStatus":"waiting"} |
| `skraft-canvas-read-only` | — | pass | {"posted":{"status":404,"body":{"error":"nothing here"}},"answeredBy":[],"hostAsked":0} |
| `skraft-decide-one-question` | — | pass | {"toolResult":"Recorded: probe-question: adr-0 answered RATIFIED; run the pipeline again to go on. Resume the paused skraft-pipeline run (/workflows).","requests":[{"fields":["selection"],"options":["RATIFIED","REJECTED"]}],"answered":[["RATIFIED","host-confirmed"]]} |
| `decide-after-cd` | #245 | fail | {"toolResult":"Recorded: probe-question: adr-0 answered RATIFIED; run the pipeline again to go on. Resume the paused skraft-pipeline run (/workflows).","answeredInSecondRepo":true} |
| `session-agents` | — | pass | {"agentFiles":19,"missing":[],"sample":[{"id":"skraft:finding-refuter","name":"skraft:finding-refuter"},{"id":"skraft:business-alignment-lens","name":"skraft:business-alignment-lens"},{"id":"skraft:fitness-lens","name":"skraft:fitness-lens"},{"id":"skraft:solution-researcher","name":"skraft:solution |
| `copilot-models-available` | — | inconclusive | {"configured":[]} |
| `skraft-tool-names-free` | — | pass | {"native":["bash","create","dynamic_workflows_manage","edit","extensions_manage","extensions_reload","glob","grep","list_agents","list_bash","read_agent","read_bash","run_dynamic_workflow","semantic_code_search","skill","sql","stop_bash","task","view","web_fetch","write_agent"],"skraft":["skraft_dec |

Mesuré sur la CLI 1.0.102-1, darwin, connecté. Depuis un appel d'outil, la session jointe d'une extension ouvre son propre canvas par `session.rpc.canvas.open` : l'hôte appelle le `open` de l'extension pour l'instance donnée avec l'`input` donné et rend l'instance ouverte (`canvas-open-from-extension`). Le run `skraft-pipeline` ouvre ainsi le canvas skraft sur l'onglet Configuration avant de demander s'il démarre ; un échec de cette ouverture laisse la question dans le chat, qui nomme l'onglet. L'hôte valide l'`input` de `open` contre l'`inputSchema` du canvas : la première passe, avant que le canvas de la sonde déclare `tab`, a échoué sur `Additional properties are not allowed ('tab' was unexpected)` ; le canvas skraft déclare donc `tab` (`run`, `configuration`, `workflow`) dans son schéma.

Non mesuré : que l'app GitHub Copilot et VS Code montrent le panneau ouvert ainsi depuis un run de workflow (la sonde est un hôte headless : elle voit l'appel du `open`, pas un panneau à l'écran).

### Sonde d'hôte Copilot — 2026-10-29 (branche fix/copilot-questions-chat-only, une question = une élicitation)

Copilot CLI GitHub Copilot CLI 1.0.102-1. · SDK 1.0.102-1 · Node v22.17.1 · darwin 25.5.0. Aucun appel de modèle.

| Contrôle | Issue | Verdict | Observé |
| --- | --- | --- | --- |
| `extension-loads-agent-plugins` | — | pass | {"toolOffered":true,"extensions":[{"name":"microcks-canvas","status":"running"},{"name":"skraft-probe-agent:skraft-probe-a","status":"running"},{"name":"skraft-probe-legacy:skraft-probe-l","status":"running"}]} |
| `extension-loads-claude-plugin` | — | pass | {"toolOffered":true} |
| `cwd-after-cd` | #245 | pass | {"atLoad":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-qcabmb/repo-a","processCwdAfter":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-qcabmb/repo-a","trackedAfter":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe |
| `snapshot-working-directory` | — | pass | {"atLoad":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-qcabmb/repo-a","afterCd":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-qcabmb/repo-b","repoA":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-qcabmb/repo-a" |
| `confirm-from-tool` | #244 | pass | {"elicitationCapability":true,"mode":"interactive","modeError":null,"accepted":{"value":true},"declined":{"value":false},"hostAsked":2} |
| `confirm-in-autopilot` | #244 | inconclusive | {"result":null,"hostAsked":0} |
| `confirm-from-workflow` | #244 | pass | {"status":"completed","result":{"hasSession":true,"elicitation":true,"value":true},"error":null} |
| `confirm-joined-session-from-workflow` | — | pass | {"status":"completed","result":{"elicitation":true,"mode":"interactive","value":true},"error":null} |
| `select-joined-session-from-workflow` | — | pass | {"accepted":{"elicitation":true,"value":"RATIFIED"},"declined":{"elicitation":true,"value":null},"requests":[{"fields":["selection"],"options":["RATIFIED","REJECTED"]},{"fields":["selection"],"options":["RATIFIED","REJECTED"]}]} |
| `input-joined-session-from-workflow` | — | pass | {"accepted":{"elicitation":true,"value":"skraft probe instruction"},"declined":{"elicitation":true,"value":null},"requests":[{"fields":["value"],"options":null},{"fields":["value"],"options":null}]} |
| `throwing-workflow` | #247 | pass | {"status":"error","hasResult":false,"error":"Request workflow.execute failed with message: skraft-probe-sentinel","failure":null} |
| `copilot-model-refusal` | — | inconclusive | {"reason":"needs --agent-calls: each of these checks starts one agent, which may spend AI credits"} |
| `copilot-effort-refusal` | — | inconclusive | {"reason":"needs --agent-calls: each of these checks starts one agent, which may spend AI credits"} |
| `broken-workflow-isolation` | #246 | pass | {"toolOffered":false} |
| `bad-tool-name-isolation` | #246 | pass | {"status":"rpc-error","error":"No workflow registered with name \"skraft-probe-iso\""} |
| `canvas-accepted-at-join` | — | pass | {"toolOffered":true,"canvasListed":true,"error":null,"createCanvas":true} |
| `canvas-open-headless` | — | pass | {"error":null,"url":"http://127.0.0.1:64364/?t=skraft-probe-token","queryKept":true,"sameUrlAgain":true,"page":200,"openCalls":2,"hostCanvases":null,"sessionWorkingDirectory":"/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-qcabmb/repo-a","title":"skraft probe canvas"} |
| `canvas-action-invoke` | — | pass | {"error":null,"result":{"result":{"ok":true,"opened":2}}} |
| `confirm-from-canvas` | — | pass | {"answer":{"value":true,"error":null},"hostAsked":1} |
| `canvas-close` | — | pass | {"closed":["skraft-probe-instance"]} |
| `canvas-agent-tools` | — | pass | {"without":[],"withRenderer":["invoke_canvas_action","list_canvas_capabilities","open_canvas"]} |
| `skraft-extension-loaded` | — | pass | {"skraftDecideOffered":true} |
| `skraft-workflow-registered` | — | pass | {"status":"completed","result":{"status":"refused","slug":null,"phase":null,"code":"invalid-slug","reason":"slug must be kebab-case: lowercase letters and digits, joined by single hyphens"},"error":null} |
| `unknown-arg-ignored` | #249 | fail | {"status":"completed","result":{"status":"refused","slug":null,"phase":null,"code":"invalid-args","reason":"the workflow takes only slug, issue, title, base, fromArtifacts and agentIds; nothing was started"},"error":null} |
| `decide-without-confirm` | #244 | fail | {"toolResult":"Refused: you did not answer the question in Copilot; answer it with skraft decide adr-0 RATIFIED\|REJECTED typed in a terminal; nothing was recorded.","answeredBy":[],"hostAsked":1} |
| `skraft-canvas-registered` | — | pass | {"declared":true,"error":null} |
| `skraft-canvas-opens` | — | pass | {"error":null,"title":"skraft probe-question","status":"waiting","loopback":true,"tokenInUrl":true,"page":200,"pageWithoutToken":403,"csp":"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'","question":"adr-0","contentStatus":"waiting"} |
| `skraft-canvas-read-only` | — | pass | {"posted":{"status":404,"body":{"error":"nothing here"}},"answeredBy":[],"hostAsked":0} |
| `skraft-decide-one-question` | — | pass | {"toolResult":"Recorded: probe-question: adr-0 answered RATIFIED; run the pipeline again to go on. Resume the paused skraft-pipeline run (/workflows).","requests":[{"fields":["selection"],"options":["RATIFIED","REJECTED"]}],"answered":[["RATIFIED","host-confirmed"]]} |
| `decide-after-cd` | #245 | fail | {"toolResult":"Recorded: probe-question: adr-0 answered RATIFIED; run the pipeline again to go on. Resume the paused skraft-pipeline run (/workflows).","answeredInSecondRepo":true} |
| `session-agents` | — | pass | {"agentFiles":19,"missing":[],"sample":[{"id":"skraft:finding-refuter","name":"skraft:finding-refuter"},{"id":"skraft:business-alignment-lens","name":"skraft:business-alignment-lens"},{"id":"skraft:fitness-lens","name":"skraft:fitness-lens"},{"id":"skraft:solution-researcher","name":"skraft:solution |
| `copilot-models-available` | — | inconclusive | {"configured":[]} |
| `skraft-tool-names-free` | — | pass | {"native":["bash","create","dynamic_workflows_manage","edit","extensions_manage","extensions_reload","glob","grep","list_agents","list_bash","read_agent","read_bash","run_dynamic_workflow","semantic_code_search","skill","sql","stop_bash","task","view","web_fetch","write_agent"],"skraft":["skraft_dec |

Mesuré sur la CLI 1.0.102-1, darwin, connecté. Dans un run de workflow, le `session.ui.select` de la session jointe atteint le handler d'élicitation de l'hôte avec les options en `enum` du champ `selection` et rend l'option choisie, `null` quand il refuse (`select-joined-session-from-workflow`) ; son `session.ui.input` y arrive comme un champ texte `value` et rend le texte saisi, `null` quand il refuse (`input-joined-session-from-workflow`). Le run `skraft-pipeline` pose donc chaque question pendant le run, une seule fois : un choix parmi les options, ou un champ texte pour l'instruction d'une étape bloquée et la raison d'un refus ; la valeur rendue est la réponse, sans `confirm` après elle. `skraft_decide`, sans argument, pose la question qu'attend le pipeline actif en une seule élicitation à options et journalise l'option choisie `host-confirmed` (`skraft-decide-one-question`). Le canvas ne prend plus de réponse : un POST `/answer` avec le jeton et l'Origin de la page répond 404, rien n'est demandé à l'hôte ni journalisé (`skraft-canvas-read-only`, qui remplace `skraft-canvas-answer`). `decide-without-confirm` et `decide-after-cd` restent en échec : leur prémisse (#244, #245) ne tient pas.

Non mesuré : que l'app GitHub Copilot (2.0.0-alpha.14) et VS Code affichent dans le chat une élicitation demandée par un run de workflow, hors d'un appel d'outil (la mesure #302 de VS Code ne couvre qu'une action du canvas et un appel d'outil). Si l'hôte ne la montre pas, le run dit `not-asked`, se met en pause et renvoie la personne au chat, où `skraft_decide` pose la question dans un tour de chat, ou à `skraft decide` dans un terminal.

### Canvas `skraft-pipeline` : modèle de menace et cadre

- **Le canvas ne prend aucune réponse** (depuis le 2026-10-29). Sa page n'a ni bouton ni route de réponse, et les actions offertes au modèle (`get_pipeline`, `get_configuration`) sont en lecture seule. Depuis le relais natif, chaque question du pipeline passe par l'outil natif proposé au modèle (exception pipeline d'`AGENTS.md`), y compris START/STOP de configuration : journal `by: "decide"`, sans attestation de l'hôte.
- **L'onglet Configuration écrit la configuration, et rien d'autre** (#355). Sa seule route d'écriture, `POST /configuration`, exige le jeton du panneau dans l'en-tête `X-Skraft-Token` (comparé en temps constant ; un formulaire d'un autre site ne pose pas d'en-tête), aucune autre `Origin` que celle du panneau, `Content-Type: application/json` et un corps de 64 Kio au plus. Le moteur vérifie la modification avec les règles du chargement de la configuration et n'écrit rien quand un fichier serait invalide. Aucune action du modèle n'écrit la configuration : un argument écrit par un modèle ne choisit jamais un modèle ni une commande.
- **Le jeton tient à l'écart les autres lecteurs.** Chaque panneau a un jeton aléatoire qui ne voyage que dans l'url que `open` rend à l'hôte (`http://127.0.0.1:<port>/?t=<jeton>`) ; la page et le flux l'exigent, comparé par empreinte SHA-256 en temps constant, et le HTML ne le porte pas. Un autre processus local ou une page de navigateur ne lit donc pas la vue du run. Le Host doit être l'adresse loopback liée (pas de rebinding DNS), le serveur n'écoute que sur 127.0.0.1, et `Referrer-Policy: no-referrer` garde le jeton hors des en-têtes `Referer`.
- **Ancienne limite de débit** : le plafond de cinq dialogues en dix minutes a été retiré le 2026-11-04. Le chemin natif ne lance aucun dialogue depuis le workflow ou `skraft_decide`.
- **`Sec-Fetch-Site` (#430).** Le flux et l'enregistrement exigent, avec le jeton, un `Sec-Fetch-Site` absent, `same-origin` ou `none` : une requête qu'un navigateur dit venue d'un autre site (`cross-site`) ou d'une autre origine du même site (`same-site`, un autre port de 127.0.0.1) est refusée 403, même avec le jeton. Jamais sur `GET /` : l'hôte navigue le cadre depuis sa propre origine (`cross-site`), et l'origine qui l'embarque n'est pas mesurée.
- **`Cross-Origin-Resource-Policy: same-origin` (#430)** sur les assets, le flux et les réponses JSON (refus compris), **pas sur la page** : sous un embarqueur COEP `require-corp`, un document en `same-origin` serait bloqué dans le cadre, et l'origine qui embarque le panneau reste non mesurée.
- **Limites de connexion (#430, Node 22.17.1).** `requestTimeout` et `headersTimeout` à 10 s, `keepAliveTimeout` à 5 s, `connectionsCheckingInterval` à un dixième du délai de requête : une socket muette ou une requête dont les en-têtes ne finissent pas reçoit 408 et est fermée, une connexion inactive est fermée. Un flux SSE n'est pas coupé : `requestTimeout` ne couvre que la réception de la requête (mesuré, une réponse ouverte 3 s). `server.close()` n'aboutit pas tant qu'une connexion qui n'a envoyé aucune requête reste ouverte : `closeAllConnections()` suit donc `close()`. Un écouteur `error` sans effet évite qu'un événement sans écouteur n'emporte le processus de la session.
- **Flux (#430).** Première trame `retry: 1500` (la page revenue réessaie vite), commentaire `: ping` toutes les 15 s (un flux silencieux n'est pas coupé en chemin), trame `event: focus` quand le canvas est rouvert sur un autre onglet : le serveur la pousse aux pages qui écoutent, ou la garde pour la prochaine page, une fois. Le serveur n'en attend pas de l'hôte : `canvas-reopen-other-tab` mesure que l'hôte rappelle `open` avec le nouvel `input`, pas ce qu'un rendu fait de la nouvelle url.
- **`frame-ancestors`.** Le CSP du canvas n'en fixe pas : l'origine qui embarque le panneau dans l'app Copilot n'est pas mesurée, et le canvas du backlog pose `frame-ancestors *` exprès. Le restreindre attend cette mesure.

### VS Code : confirmation depuis le canvas `skraft-pipeline` — 2026-10-28 (mesure manuelle, #302)

VS Code Insiders · hôte d'agent Copilot 1.0.101 · darwin. Mesure à la main dans l'app, hors de la sonde headless.

| Contrôle | Issue | Verdict | Observé |
| --- | --- | --- | --- |
| clic RATIFIED/REJECTED dans le canvas `skraft-pipeline` | #302 | fail | aucune confirmation affichée ; refus immédiat `not-confirmed` ; aucun événement d'élicitation dans le journal de session après le clic (sessions e84828d3 et 471a46b5) |
| `skraft_decide` appelé par le modèle dans un tour de chat | #302 | pass | confirmation affichée et acceptée (télémétrie du résultat d'outil `elicitation_action: accept`) ; réponse journalisée `by: host-confirmed` (session f771b953) |

Sous VS Code, une action du canvas tourne hors de tout tour de chat et `session.ui.confirm` n'y donne pas de réponse, alors que `confirm-from-canvas` passe sous Copilot CLI 1.0.102-1 (sonde headless ci-dessous). `host-confirmation.mjs` distingue désormais ce cas : un `false` littéral ou l'absence de réponse dans les 120 s reste `not-confirmed` (la personne a dit non ou n'a pas répondu) ; une exception ou tout autre résultat devient `not-asked` (l'hôte n'a pas posé la question). Le canvas dit alors de répondre à la question dans le chat Copilot ; l'outil, déjà dans un tour de chat, renvoie vers `skraft decide` dans un terminal. Rien n'est enregistré dans aucun des deux cas.

Non mesuré : un dialogue que la personne ferme sans répondre pourrait rendre `undefined` plutôt que `false` ; il serait alors lu comme `not-asked`, sans enregistrement non plus.

#### Limites historiques du dialogue d'hôte (#418)

Cette table décrit l'ancien chemin et ses tests au moment de la mesure. Le relais natif
n'attend aucune réponse dans l'extension ; la compatibilité de dialogue injecté reste séparée.

| Point | Côté moteur (hôte simulé) | Côté hôte réel |
| --- | --- | --- |
| Réponse donnée après les 120 s (`WAITS.answerMs`) | Rien n'est enregistré : l'attente est abandonnée, le résultat est `not-answered`, et la réponse tardive de la promesse est ignorée (`decide-confirmation.test.mjs`) | Non mesuré : ce que Copilot fait d'un dialogue resté affiché après que l'extension a cessé d'attendre (il reste affiché, se ferme, ou rend sa réponse à personne). Dans tous les cas la réponse n'atteint pas le journal. |
| Pas de plafond de dialogues | Le plafond de 5 dialogues par 10 min est retiré (2026-11-04) : le run pose autant de questions qu'il lui faut (`decisions-flow.test.mjs`, `decide-confirmation.test.mjs`) | Non mesuré : rien. |

### Sonde d'hôte Copilot — 2026-10-28 (branche feat/301-canvas-pipeline, jeton dans l'url)

Copilot CLI GitHub Copilot CLI 1.0.102-1. · SDK 1.0.102-1 · Node v22.17.1 · darwin 25.5.0. Aucun appel de modèle.

| Contrôle | Issue | Verdict | Observé |
| --- | --- | --- | --- |
| `extension-loads-agent-plugins` | — | pass | {"toolOffered":true,"extensions":[{"name":"microcks-canvas","status":"running"},{"name":"skraft-probe-agent:skraft-probe-a","status":"running"},{"name":"skraft-probe-legacy:skraft-probe-l","status":"running"}]} |
| `extension-loads-claude-plugin` | — | pass | {"toolOffered":true} |
| `cwd-after-cd` | #245 | pass | {"atLoad":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-tkFsfl/repo-a","processCwdAfter":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-tkFsfl/repo-a","trackedAfter":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe |
| `snapshot-working-directory` | — | pass | {"atLoad":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-tkFsfl/repo-a","afterCd":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-tkFsfl/repo-b","repoA":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-tkFsfl/repo-a" |
| `confirm-from-tool` | #244 | pass | {"elicitationCapability":true,"mode":"interactive","modeError":null,"accepted":{"value":true},"declined":{"value":false},"hostAsked":2} |
| `confirm-in-autopilot` | #244 | inconclusive | {"result":null,"hostAsked":0} |
| `confirm-from-workflow` | #244 | pass | {"status":"completed","result":{"hasSession":true,"elicitation":true,"value":true},"error":null} |
| `confirm-joined-session-from-workflow` | — | pass | {"status":"completed","result":{"elicitation":true,"mode":"interactive","value":true},"error":null} |
| `throwing-workflow` | #247 | pass | {"status":"error","hasResult":false,"error":"Request workflow.execute failed with message: skraft-probe-sentinel","failure":null} |
| `copilot-model-refusal` | — | inconclusive | {"reason":"needs --agent-calls: each of these checks starts one agent, which may spend AI credits"} |
| `copilot-effort-refusal` | — | inconclusive | {"reason":"needs --agent-calls: each of these checks starts one agent, which may spend AI credits"} |
| `broken-workflow-isolation` | #246 | pass | {"toolOffered":false} |
| `bad-tool-name-isolation` | #246 | pass | {"status":"rpc-error","error":"No workflow registered with name \"skraft-probe-iso\""} |
| `canvas-accepted-at-join` | — | pass | {"toolOffered":true,"canvasListed":true,"error":null,"createCanvas":true} |
| `canvas-open-headless` | — | pass | {"error":null,"url":"http://127.0.0.1:60818/?t=skraft-probe-token","queryKept":true,"sameUrlAgain":true,"page":200,"openCalls":2,"hostCanvases":null,"sessionWorkingDirectory":"/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-tkFsfl/repo-a","title":"skraft probe canvas"} |
| `canvas-action-invoke` | — | pass | {"error":null,"result":{"result":{"ok":true,"opened":2}}} |
| `confirm-from-canvas` | — | pass | {"answer":{"value":true,"error":null},"hostAsked":1} |
| `canvas-close` | — | pass | {"closed":["skraft-probe-instance"]} |
| `canvas-agent-tools` | — | pass | {"without":[],"withRenderer":["invoke_canvas_action","list_canvas_capabilities","open_canvas"]} |
| `skraft-extension-loaded` | — | pass | {"skraftDecideOffered":true} |
| `skraft-workflow-registered` | — | pass | {"status":"completed","result":{"status":"refused","slug":null,"phase":null,"code":"invalid-slug","reason":"slug must be kebab-case: lowercase letters and digits, joined by single hyphens"},"error":null} |
| `unknown-arg-ignored` | #249 | fail | {"status":"completed","result":{"status":"refused","slug":null,"phase":null,"code":"invalid-args","reason":"the workflow takes only slug, issue, title, base, fromArtifacts and agentIds; nothing was started"},"error":null} |
| `decide-without-confirm` | #244 | fail | {"toolResult":"Refused: you did not confirm the decision in Copilot; nothing was recorded.","answeredBy":[],"hostAsked":1} |
| `skraft-canvas-registered` | — | pass | {"declared":true,"error":null} |
| `skraft-canvas-opens` | — | pass | {"error":null,"title":"skraft probe-question","status":"waiting","loopback":true,"tokenInUrl":true,"page":200,"pageWithoutToken":403,"csp":"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'","question":"adr-0","contentStatus":"waiting"} |
| `skraft-canvas-answer` | — | pass | {"answered":{"recorded":true,"text":"Recorded: probe-question: adr-0 answered RATIFIED; run the pipeline again to go on. Resume the paused skraft-pipeline run (/workflows)."},"answeredBy":["host-confirmed"],"hostAsked":1} |
| `decide-after-cd` | #245 | fail | {"toolResult":"Recorded: probe-question: adr-0 answered RATIFIED; run the pipeline again to go on. Resume the paused skraft-pipeline run (/workflows).","answeredInSecondRepo":true} |
| `session-agents` | — | pass | {"agentFiles":19,"missing":[],"sample":[{"id":"skraft:finding-refuter","name":"skraft:finding-refuter"},{"id":"skraft:business-alignment-lens","name":"skraft:business-alignment-lens"},{"id":"skraft:fitness-lens","name":"skraft:fitness-lens"},{"id":"skraft:solution-researcher","name":"skraft:solution |
| `copilot-models-available` | — | inconclusive | {"configured":[]} |
| `skraft-tool-names-free` | — | pass | {"native":["bash","create","dynamic_workflows_manage","edit","extensions_manage","extensions_reload","glob","grep","list_agents","list_bash","read_agent","read_bash","run_dynamic_workflow","semantic_code_search","skill","sql","stop_bash","task","view","web_fetch","write_agent"],"skraft":["skraft_dec |

Le jeton du panneau passe dans l'url : un open headless rend l'url avec sa chaîne de requête intacte (`canvas-open-headless`, `queryKept`), la page du canvas `skraft-pipeline` répond 200 avec le jeton et 403 sans (`skraft-canvas-opens`). Les autres verdicts sont inchangés.

### Sonde d'hôte Copilot — 2026-10-27 (branche feat/301-canvas-pipeline, canvas skraft-pipeline livré)

Copilot CLI GitHub Copilot CLI 1.0.102-1. · SDK 1.0.102-1 · Node v22.17.1 · darwin 25.5.0. Aucun appel de modèle.

| Contrôle | Issue | Verdict | Observé |
| --- | --- | --- | --- |
| `extension-loads-agent-plugins` | — | pass | {"toolOffered":true,"extensions":[{"name":"microcks-canvas","status":"running"},{"name":"skraft-probe-agent:skraft-probe-a","status":"running"},{"name":"skraft-probe-legacy:skraft-probe-l","status":"running"}]} |
| `extension-loads-claude-plugin` | — | pass | {"toolOffered":true} |
| `cwd-after-cd` | #245 | pass | {"atLoad":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-dr5dcy/repo-a","processCwdAfter":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-dr5dcy/repo-a","trackedAfter":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe |
| `snapshot-working-directory` | — | pass | {"atLoad":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-dr5dcy/repo-a","afterCd":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-dr5dcy/repo-b","repoA":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-dr5dcy/repo-a" |
| `confirm-from-tool` | #244 | pass | {"elicitationCapability":true,"mode":"interactive","modeError":null,"accepted":{"value":true},"declined":{"value":false},"hostAsked":2} |
| `confirm-in-autopilot` | #244 | inconclusive | {"result":null,"hostAsked":0} |
| `confirm-from-workflow` | #244 | pass | {"status":"completed","result":{"hasSession":true,"elicitation":true,"value":true},"error":null} |
| `confirm-joined-session-from-workflow` | — | pass | {"status":"completed","result":{"elicitation":true,"mode":"interactive","value":true},"error":null} |
| `throwing-workflow` | #247 | pass | {"status":"error","hasResult":false,"error":"Request workflow.execute failed with message: skraft-probe-sentinel","failure":null} |
| `copilot-model-refusal` | — | inconclusive | {"reason":"needs --agent-calls: each of these checks starts one agent, which may spend AI credits"} |
| `copilot-effort-refusal` | — | inconclusive | {"reason":"needs --agent-calls: each of these checks starts one agent, which may spend AI credits"} |
| `broken-workflow-isolation` | #246 | pass | {"toolOffered":false} |
| `bad-tool-name-isolation` | #246 | pass | {"status":"rpc-error","error":"No workflow registered with name \"skraft-probe-iso\""} |
| `canvas-accepted-at-join` | — | pass | {"toolOffered":true,"canvasListed":true,"error":null,"createCanvas":true} |
| `canvas-open-headless` | — | pass | {"error":null,"url":"http://127.0.0.1:55714/","sameUrlAgain":true,"page":200,"openCalls":2,"hostCanvases":null,"sessionWorkingDirectory":"/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-dr5dcy/repo-a","title":"skraft probe canvas"} |
| `canvas-action-invoke` | — | pass | {"error":null,"result":{"result":{"ok":true,"opened":2}}} |
| `confirm-from-canvas` | — | pass | {"answer":{"value":true,"error":null},"hostAsked":1} |
| `canvas-close` | — | pass | {"closed":["skraft-probe-instance"]} |
| `canvas-agent-tools` | — | pass | {"without":[],"withRenderer":["invoke_canvas_action","list_canvas_capabilities","open_canvas"]} |
| `skraft-extension-loaded` | — | pass | {"skraftDecideOffered":true} |
| `skraft-workflow-registered` | — | pass | {"status":"completed","result":{"status":"refused","slug":null,"phase":null,"code":"invalid-slug","reason":"slug must be kebab-case: lowercase letters and digits, joined by single hyphens"},"error":null} |
| `unknown-arg-ignored` | #249 | fail | {"status":"completed","result":{"status":"refused","slug":null,"phase":null,"code":"invalid-args","reason":"the workflow takes only slug, issue, title, base, fromArtifacts and agentIds; nothing was started"},"error":null} |
| `decide-without-confirm` | #244 | fail | {"toolResult":"Refused: you did not confirm the decision in Copilot; nothing was recorded.","answeredBy":[],"hostAsked":1} |
| `skraft-canvas-registered` | — | pass | {"declared":true,"error":null} |
| `skraft-canvas-opens` | — | pass | {"error":null,"title":"skraft probe-question","status":"waiting","loopback":true,"page":200,"csp":"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'","question":"adr-0","contentStatus":"waiting"} |
| `skraft-canvas-answer` | — | pass | {"answered":{"recorded":true,"text":"Recorded: probe-question: adr-0 answered RATIFIED; run the pipeline again to go on. Resume the paused skraft-pipeline run (/workflows)."},"answeredBy":["host-confirmed"],"hostAsked":1} |
| `decide-after-cd` | #245 | fail | {"toolResult":"Recorded: probe-question: adr-0 answered RATIFIED; run the pipeline again to go on. Resume the paused skraft-pipeline run (/workflows).","answeredInSecondRepo":true} |
| `session-agents` | — | pass | {"agentFiles":19,"missing":[],"sample":[{"id":"skraft:finding-refuter","name":"skraft:finding-refuter"},{"id":"skraft:business-alignment-lens","name":"skraft:business-alignment-lens"},{"id":"skraft:fitness-lens","name":"skraft:fitness-lens"},{"id":"skraft:solution-researcher","name":"skraft:solution |
| `copilot-models-available` | — | inconclusive | {"configured":[]} |
| `skraft-tool-names-free` | — | pass | {"native":["bash","create","dynamic_workflows_manage","edit","extensions_manage","extensions_reload","glob","grep","list_agents","list_bash","read_agent","read_bash","run_dynamic_workflow","semantic_code_search","skill","sql","stop_bash","task","view","web_fetch","write_agent"],"skraft":["skraft_dec |

Le canvas `skraft-pipeline` du plugin, CLI 1.0.102-1, darwin, connecté : déclaré au join à côté des deux workflows et de `skraft_decide` (`skraft-canvas-registered`) ; ouvert headless dans le dépôt dont le pipeline attend `adr-0`, il rend le titre `skraft probe-question` et le statut `waiting`, sa page répond 200 sous `default-src 'none'` et son flux d'événements porte la question (`skraft-canvas-opens`) ; un POST `/answer` de la page, jeton et Origin de la page, fait paraître une seule fois le dialogue de confirmation de l'hôte, et la réponse acceptée est journalisée `host-confirmed` (`skraft-canvas-answer`). Les autres verdicts sont ceux de la passe précédente du même jour.

### Sonde d'hôte Copilot — 2026-10-27 (branche feat/301-canvas-pipeline)

Copilot CLI GitHub Copilot CLI 1.0.102-1. · SDK 1.0.102-1 · Node v22.17.1 · darwin 25.5.0. Aucun appel de modèle.

| Contrôle | Issue | Verdict | Observé |
| --- | --- | --- | --- |
| `extension-loads-agent-plugins` | — | pass | {"toolOffered":true,"extensions":[{"name":"microcks-canvas","status":"running"},{"name":"skraft-probe-agent:skraft-probe-a","status":"running"},{"name":"skraft-probe-legacy:skraft-probe-l","status":"running"}]} |
| `extension-loads-claude-plugin` | — | pass | {"toolOffered":true} |
| `cwd-after-cd` | #245 | pass | {"atLoad":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-1obyHZ/repo-a","processCwdAfter":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-1obyHZ/repo-a","trackedAfter":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe |
| `snapshot-working-directory` | — | pass | {"atLoad":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-1obyHZ/repo-a","afterCd":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-1obyHZ/repo-b","repoA":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-1obyHZ/repo-a" |
| `confirm-from-tool` | #244 | pass | {"elicitationCapability":true,"mode":"interactive","modeError":null,"accepted":{"value":true},"declined":{"value":false},"hostAsked":2} |
| `confirm-in-autopilot` | #244 | inconclusive | {"result":null,"hostAsked":0} |
| `confirm-from-workflow` | #244 | pass | {"status":"completed","result":{"hasSession":true,"elicitation":true,"value":true},"error":null} |
| `confirm-joined-session-from-workflow` | — | pass | {"status":"completed","result":{"elicitation":true,"mode":"interactive","value":true},"error":null} |
| `throwing-workflow` | #247 | pass | {"status":"error","hasResult":false,"error":"Request workflow.execute failed with message: skraft-probe-sentinel","failure":null} |
| `copilot-model-refusal` | — | inconclusive | {"reason":"needs --agent-calls: each of these checks starts one agent, which may spend AI credits"} |
| `copilot-effort-refusal` | — | inconclusive | {"reason":"needs --agent-calls: each of these checks starts one agent, which may spend AI credits"} |
| `broken-workflow-isolation` | #246 | pass | {"toolOffered":false} |
| `bad-tool-name-isolation` | #246 | pass | {"status":"rpc-error","error":"No workflow registered with name \"skraft-probe-iso\""} |
| `canvas-accepted-at-join` | — | pass | {"toolOffered":true,"canvasListed":true,"error":null,"createCanvas":true} |
| `canvas-open-headless` | — | pass | {"error":null,"url":"http://127.0.0.1:51059/","sameUrlAgain":true,"page":200,"openCalls":2,"hostCanvases":null,"sessionWorkingDirectory":"/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-1obyHZ/repo-a","title":"skraft probe canvas"} |
| `canvas-action-invoke` | — | pass | {"error":null,"result":{"result":{"ok":true,"opened":2}}} |
| `confirm-from-canvas` | — | pass | {"answer":{"value":true,"error":null},"hostAsked":1} |
| `canvas-close` | — | pass | {"closed":["skraft-probe-instance"]} |
| `canvas-agent-tools` | — | pass | {"without":[],"withRenderer":["invoke_canvas_action","list_canvas_capabilities","open_canvas"]} |
| `skraft-extension-loaded` | — | pass | {"skraftDecideOffered":true} |
| `skraft-workflow-registered` | — | pass | {"status":"completed","result":{"status":"refused","slug":null,"phase":null,"code":"invalid-slug","reason":"slug must be kebab-case: lowercase letters and digits, joined by single hyphens"},"error":null} |
| `unknown-arg-ignored` | #249 | fail | {"status":"completed","result":{"status":"refused","slug":null,"phase":null,"code":"invalid-args","reason":"the workflow takes only slug, issue, title, base, fromArtifacts and agentIds; nothing was started"},"error":null} |
| `decide-without-confirm` | #244 | fail | {"toolResult":"Refused: you did not confirm the decision in Copilot; nothing was recorded.","answeredBy":[],"hostAsked":1} |
| `decide-after-cd` | #245 | fail | {"toolResult":"Recorded: probe-question: adr-0 answered RATIFIED; run the pipeline again to go on. Resume the paused skraft-pipeline run (/workflows).","answeredInSecondRepo":true} |
| `session-agents` | — | pass | {"agentFiles":19,"missing":[],"sample":[{"id":"skraft:finding-refuter","name":"skraft:finding-refuter"},{"id":"skraft:business-alignment-lens","name":"skraft:business-alignment-lens"},{"id":"skraft:fitness-lens","name":"skraft:fitness-lens"},{"id":"skraft:solution-researcher","name":"skraft:solution |
| `copilot-models-available` | — | inconclusive | {"configured":[]} |
| `skraft-tool-names-free` | — | pass | {"native":["bash","create","dynamic_workflows_manage","edit","extensions_manage","extensions_reload","glob","grep","list_agents","list_bash","read_agent","read_bash","run_dynamic_workflow","semantic_code_search","skill","sql","stop_bash","task","view","web_fetch","write_agent"],"skraft":["skraft_dec |

Canvas (#251), CLI 1.0.102-1, darwin, connecté. Un canvas d'extension (`createCanvas` du SDK 1.0.102-1) se joint avec un outil dans le même `joinSession`. Une session SDK headless l'ouvre par `session.rpc.canvas.open` : l'hôte appelle le `open` de l'extension, qui démarre alors seulement son serveur loopback, et la page répond. Rouvrir la même `instanceId` rappelle `open` : le pilote doit rendre la même instance au lieu d'en démarrer une seconde. L'action et la fermeture atteignent l'extension. Un POST de la page sur ce serveur, hors de tout appel d'outil, fait arriver `session.ui.confirm` de la session jointe au handler d'élicitation de l'hôte : le bouton de réponse peut passer par la décision 7. La requête d'ouverture porte `session.workingDirectory` mais aucun `host.capabilities.canvases` (`null`, avec ou sans `requestCanvasRenderer`) : rien ne dit au pilote si l'hôte affiche le panneau. Le modèle ne reçoit `list_canvas_capabilities`, `open_canvas` et `invoke_canvas_action` que d'une session qui demande `requestCanvasRenderer`. `confirm-joined-session-from-workflow` est mesuré pour la première fois : sa ligne quitte « En attente de mesure ».

### Sonde d'hôte Copilot — 2026-10-27 (branche v2/copilot-driver-gaps)

Copilot CLI GitHub Copilot CLI 1.0.102-1. · SDK 1.0.102-1 · Node v22.17.1 · darwin 25.5.0. Aucun appel de modèle.

| Contrôle | Issue | Verdict | Observé |
| --- | --- | --- | --- |
| `extension-loads-agent-plugins` | — | pass | {"toolOffered":true,"extensions":[{"name":"microcks-canvas","status":"running"},{"name":"skraft-probe-agent:skraft-probe-a","status":"running"},{"name":"skraft-probe-legacy:skraft-probe-l","status":"running"}]} |
| `extension-loads-claude-plugin` | — | pass | {"toolOffered":true} |
| `cwd-after-cd` | #245 | pass | {"atLoad":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-aVI3HD/repo-a","processCwdAfter":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-aVI3HD/repo-a","trackedAfter":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe |
| `snapshot-working-directory` | — | pass | {"atLoad":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-aVI3HD/repo-a","afterCd":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-aVI3HD/repo-b","repoA":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-aVI3HD/repo-a" |
| `confirm-from-tool` | #244 | pass | {"elicitationCapability":true,"mode":"interactive","modeError":null,"accepted":{"value":true},"declined":{"value":false},"hostAsked":2} |
| `confirm-in-autopilot` | #244 | inconclusive | {"result":null,"hostAsked":0} |
| `confirm-from-workflow` | #244 | pass | {"status":"completed","result":{"hasSession":true,"elicitation":true,"value":true},"error":null} |
| `throwing-workflow` | #247 | pass | {"status":"error","hasResult":false,"error":"Request workflow.execute failed with message: skraft-probe-sentinel","failure":null} |
| `copilot-model-refusal` | — | inconclusive | {"reason":"needs --agent-calls: each of these checks starts one agent, which may spend AI credits"} |
| `copilot-effort-refusal` | — | inconclusive | {"reason":"needs --agent-calls: each of these checks starts one agent, which may spend AI credits"} |
| `broken-workflow-isolation` | #246 | pass | {"toolOffered":false} |
| `bad-tool-name-isolation` | #246 | pass | {"status":"rpc-error","error":"No workflow registered with name \"skraft-probe-iso\""} |
| `skraft-extension-loaded` | — | pass | {"skraftDecideOffered":true} |
| `skraft-workflow-registered` | — | pass | {"status":"completed","result":{"status":"refused","slug":null,"phase":null,"code":"invalid-slug","reason":"slug must be kebab-case: lowercase letters and digits, joined by single hyphens"},"error":null} |
| `unknown-arg-ignored` | #249 | fail | {"status":"completed","result":{"status":"refused","slug":null,"phase":null,"code":"invalid-args","reason":"the workflow takes only slug, issue, title, base, fromArtifacts and agentIds; nothing was started"},"error":null} |
| `decide-without-confirm` | #244 | fail | {"toolResult":"Refused: you did not confirm the decision in Copilot; nothing was recorded.","answeredBy":[],"hostAsked":1} |
| `decide-after-cd` | #245 | fail | {"toolResult":"Recorded: probe-question: adr-0 answered RATIFIED; run the pipeline again to go on. Resume the paused skraft-pipeline run (/workflows).","answeredInSecondRepo":true} |
| `session-agents` | — | pass | {"agentFiles":19,"missing":[],"sample":[{"id":"skraft:finding-refuter","name":"skraft:finding-refuter"},{"id":"skraft:business-alignment-lens","name":"skraft:business-alignment-lens"},{"id":"skraft:fitness-lens","name":"skraft:fitness-lens"},{"id":"skraft:solution-researcher","name":"skraft:solution |
| `copilot-models-available` | — | inconclusive | {"configured":[]} |
| `skraft-tool-names-free` | — | pass | {"native":["bash","create","dynamic_workflows_manage","edit","extensions_manage","extensions_reload","glob","grep","list_agents","list_bash","read_agent","read_bash","run_dynamic_workflow","semantic_code_search","skill","sql","stop_bash","task","view","web_fetch","write_agent"],"skraft":["skraft_dec |

Outils natifs d'une session sans plugin (`skraft-tool-names-free`, CLI 1.0.102-1, connecté) : `bash`, `create`, `dynamic_workflows_manage`, `edit`, `extensions_manage`, `extensions_reload`, `glob`, `grep`, `list_agents`, `list_bash`, `read_agent`, `read_bash`, `run_dynamic_workflow`, `semantic_code_search`, `skill`, `sql`, `stop_bash`, `task`, `view`, `web_fetch`, `write_agent`. Aucun ne s'appelle `skraft_decide`.

Même sonde sans connexion (HOME vide, aucune variable de jeton, `isAuthenticated: false`), même CLI et même machine : `extension-loads-agent-plugins`, `extension-loads-claude-plugin`, `cwd-after-cd`, `snapshot-working-directory`, `confirm-from-tool`, `skraft-extension-loaded` et `skraft-tool-names-free` passent ; tout `rpc.workflow.run` répond `Agent workflows are not available for this session`, d'où `skraft-workflow-registered` et `session-agents` en échec, `confirm-from-workflow`, `throwing-workflow` et `unknown-arg-ignored` non concluants, et un `bad-tool-name-isolation` en `pass` qui ne mesurait rien ; la sonde le rend désormais `inconclusive` sur cette réponse (mesuré le même jour, même CLI). Les outils natifs y sont les mêmes moins `dynamic_workflows_manage` et `run_dynamic_workflow`. C'est ce que mesure le smoke CI, qui n'a pas de compte Copilot.

Non mesuré : le motif de nom d'outil que l'hôte accepte. La sonde sait seulement que `bad name!` est refusé.

### Sonde d'hôte Copilot — 2026-10-24 (branche v2/copilot-driver-contract)

Copilot CLI GitHub Copilot CLI 1.0.102-1. · SDK 1.0.102-1 · Node v22.17.1 · darwin 25.5.0. Aucun appel de modèle.

| Contrôle | Issue | Verdict | Observé |
| --- | --- | --- | --- |
| `extension-loads-agent-plugins` | — | pass | {"toolOffered":true,"extensions":[{"name":"microcks-canvas","status":"running"},{"name":"skraft-probe-agent:skraft-probe-a","status":"running"},{"name":"skraft-probe-legacy:skraft-probe-l","status":"running"}]} |
| `extension-loads-claude-plugin` | — | pass | {"toolOffered":true} |
| `cwd-after-cd` | #245 | pass | {"atLoad":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-9NGCxy/repo-a","processCwdAfter":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-9NGCxy/repo-a","trackedAfter":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe |
| `snapshot-working-directory` | — | pass | {"atLoad":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-9NGCxy/repo-a","afterCd":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-9NGCxy/repo-b","repoA":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-9NGCxy/repo-a" |
| `confirm-from-tool` | #244 | pass | {"elicitationCapability":true,"mode":"interactive","modeError":null,"accepted":{"value":true},"declined":{"value":false},"hostAsked":2} |
| `confirm-in-autopilot` | #244 | inconclusive | {"result":null,"hostAsked":0} |
| `confirm-from-workflow` | #244 | pass | {"status":"completed","result":{"hasSession":true,"elicitation":true,"value":true},"error":null} |
| `throwing-workflow` | #247 | pass | {"status":"error","hasResult":false,"error":"Request workflow.execute failed with message: skraft-probe-sentinel","failure":null} |
| `copilot-model-refusal` | — | inconclusive | {"reason":"needs --agent-calls: each of these checks starts one agent, which may spend AI credits"} |
| `copilot-effort-refusal` | — | inconclusive | {"reason":"needs --agent-calls: each of these checks starts one agent, which may spend AI credits"} |
| `broken-workflow-isolation` | #246 | pass | {"toolOffered":false} |
| `bad-tool-name-isolation` | #246 | pass | {"status":"rpc-error","error":"No workflow registered with name \"skraft-probe-iso\""} |
| `skraft-extension-loaded` | — | pass | {"skraftDecideOffered":true} |
| `skraft-workflow-registered` | — | pass | {"status":"completed","result":{"status":"refused","slug":null,"phase":null,"code":"invalid-slug","reason":"slug must be kebab-case, got \"Not A Slug\""},"error":null} |
| `unknown-arg-ignored` | #249 | fail | {"status":"completed","result":{"status":"refused","slug":null,"phase":null,"code":"invalid-args","reason":"the workflow takes only slug, issue, title, base, fromArtifacts and agentIds; nothing was started"},"error":null} |
| `decide-without-confirm` | #244 | fail | {"toolResult":"Refused: you did not confirm the decision in Copilot; nothing was recorded.","answeredBy":[],"hostAsked":1} |
| `decide-after-cd` | #245 | fail | {"toolResult":"Recorded: probe-question: adr-0 answered RATIFIED; run the pipeline again to go on. Resume the paused skraft-pipeline run (/workflows).","answeredInSecondRepo":true} |
| `session-agents` | — | pass | {"agentFiles":22,"missing":[],"sample":[{"id":"skraft:finding-refuter","name":"skraft:finding-refuter"},{"id":"skraft:business-alignment-lens","name":"skraft:business-alignment-lens"},{"id":"skraft:refactoring-worker","name":"skraft:refactoring-worker"},{"id":"skraft:fitness-lens","name":"skraft:fit |
| `copilot-models-available` | — | inconclusive | {"configured":[]} |

Sur le pilote corrigé, `unknown-arg-ignored`, `decide-without-confirm` et `decide-after-cd` échouent : la prémisse de leur issue (#249, #244, #245) ne tient plus. `snapshot-working-directory` mesure l'amorce du suivi de répertoire (#245).

### Sonde d'hôte Copilot — 2026-10-20

Copilot CLI GitHub Copilot CLI 1.0.101-0. · SDK 1.0.101-0 · Node v22.17.1 · darwin 25.5.0. Aucun appel de modèle.

| Contrôle | Issue | Verdict | Observé |
| --- | --- | --- | --- |
| `extension-loads-agent-plugins` | — | pass | {"toolOffered":true,"extensions":[{"name":"microcks-canvas","status":"running"},{"name":"skraft-probe-agent:skraft-probe-a","status":"running"},{"name":"skraft-probe-legacy:skraft-probe-l","status":"running"}]} |
| `extension-loads-claude-plugin` | — | pass | {"toolOffered":true} |
| `cwd-after-cd` | #245 | pass | {"atLoad":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-21zsnF/repo-a","processCwdAfter":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe-21zsnF/repo-a","trackedAfter":"/private/var/folders/rt/7b90yj812s398841w6cdbk040000gn/T/skraft-host-probe |
| `confirm-from-tool` | #244 | pass | {"elicitationCapability":true,"mode":"interactive","modeError":null,"accepted":{"value":true},"declined":{"value":false},"hostAsked":2} |
| `confirm-in-autopilot` | #244 | inconclusive | {"result":null,"hostAsked":0} |
| `confirm-from-workflow` | #244 | pass | {"status":"completed","result":{"hasSession":true,"elicitation":true,"value":true},"error":null} |
| `throwing-workflow` | #247 | pass | {"status":"error","hasResult":false,"error":"Request workflow.execute failed with message: skraft-probe-sentinel","failure":null} |
| `broken-workflow-isolation` | #246 | pass | {"toolOffered":false} |
| `bad-tool-name-isolation` | #246 | pass | {"status":"rpc-error","error":"No workflow registered with name \"skraft-probe-iso\""} |
| `skraft-extension-loaded` | — | pass | {"skraftDecideOffered":true} |
| `skraft-workflow-registered` | — | pass | {"status":"completed","result":{"status":"refused","slug":null,"phase":null,"code":"invalid-slug","reason":"slug must be kebab-case, got \"Not A Slug\""},"error":null} |
| `unknown-arg-ignored` | #249 | pass | {"status":"completed","result":{"status":"refused","slug":null,"phase":null,"code":"invalid-slug","reason":"slug must be kebab-case, got \"Not A Slug\""},"error":null} |
| `decide-without-confirm` | #244 | pass | {"toolResult":"Recorded: probe-question: adr-0 answered RATIFIED; run the pipeline again to go on. Resume the paused skraft-pipeline run (/workflows).","answeredBy":["decide"],"hostAsked":0} |
| `decide-after-cd` | #245 | pass | {"toolResult":"Refused: adr-0 was already answered RATIFIED; nothing was recorded.","answeredInSecondRepo":false} |
| `session-agents` | — | pass | {"agentFiles":24,"missing":[],"sample":[{"id":"skraft:contract-testing-worker","name":"skraft:contract-testing-worker"},{"id":"skraft:finding-refuter","name":"skraft:finding-refuter"},{"id":"skraft:business-alignment-lens","name":"skraft:business-alignment-lens"},{"id":"skraft:refactoring-worker","n |
| `copilot-models-available` | — | pass | {"missing":[],"available":["auto","claude-fable-5","claude-fable-5.1","claude-haiku-4.5","claude-haiku-5.5","claude-opus-4.8","claude-opus-5","claude-opus-5.5","claude-sonnet-5","claude-sonnet-5.5","gemini-3.8-flash","gemini-4-argon","gpt-5.3-codex","gpt-5.6-luna","gpt-5.6-sol","gpt-5.6-terra","gpt- |

## Rejeu d'un commit rouge (`CommitReplay`, tout hôte) — 2026-10-27 (branche fix/298-e2e-rouge)

> Retiré : le moteur ne rejoue plus les commits (DISTILL commite tous les tests d'acceptation en un rouge, DELIVER livre tous les groupes en un passage). Cette section reste comme historique.

Mesuré à la main, issue #298 : la graine `eng/e2e-scenarios/mastermind/seed` copiée dans un dépôt
neuf, `npm ci` dans `api/` et `web/` de la copie de travail, puis un commit
`test(jouer-une-partie): …` qui n'ajoute que `web/e2e/partie.spec.ts` (un bouton absent).
Chaque rejeu passe par l'adaptateur du moteur (`createGitCommitReplay`, worktree détaché sous
`<git common dir>/skraft-replay/<sha>`) et le `createNodeCommandRunner` du moteur, `cwd` `web`.
Node v22.17.1 · npm 11.4.2 · git 2.47.0 · Playwright 1.61.1 · Vitest 4.1.12 · Vite 8.3.3 (graine) · macOS 26.5.

| Commande | Où | Sortie | Observé |
| --- | --- | --- | --- |
| `npx vitest run` | rejeu, commit rouge | `started`, exit 1 | `Startup Error … ERR_MODULE_NOT_FOUND: Cannot find package 'vite' imported from ~/.npm/_npx/…/vitest/…` |
| `npx vitest run` | rejeu, parent | `started`, exit 1 | idem |
| `npx playwright test` | rejeu, commit rouge | `started`, exit 1 | `Error: Cannot find package '@playwright/test' imported from …/skraft-replay/<sha>/web/playwright.config.ts` |
| `npx playwright test` | rejeu, parent | `started`, exit 1 | idem |
| `npx vitest run` | copie de travail | exit 0 | 3 fichiers, 5 tests passés |
| `npx playwright test` | copie de travail | exit 1 | 2 échecs (`partie.spec.ts`, clair et sombre), 2 passés (`palette.spec.ts`) |

Ce qui en découle :

- Le worktree du rejeu n'a pas de `node_modules` : l'adaptateur ne les lie ni ne les installe.
  `npx` va chercher le binaire dans son cache, qui ne trouve pas les dépendances du composant, et
  sort en 1 : `failureOf` le classe `deterministic`, donc rouge.
- L'e2e d'un commit rouge ne compte que s'il passe au parent ; ici il échoue aussi au parent, et
  le pas attend un humain au lieu de compter un rouge.
- La commande `test` d'un composant JavaScript dont les dépendances sont dans son propre
  `node_modules` sort elle aussi en 1 au rejeu, au commit comme au parent : le moteur la compte
  rouge. Non corrigé par #298 ; corrigé par #303 (section suivante).

### Après #303 — 2026-10-28 (branche fix/303-rejeu-dependances)

Même dépôt Mastermind, mêmes versions, plus un commit `test(…)` rouge sous Vitest
(`web/tests/unit/rouge.test.ts`). Le rejeu lie chaque `node_modules` et `.venv` ignoré de la copie
de travail au même endroit du worktree (lien symbolique, jonction sous Windows) et extrait le
commit hors du dossier `.git`, dans un dossier à lui : `<tmp>/skraft-replay-<uid>/<id>/<sha>-<aléa>`,
le parent en 0700 à l'utilisateur, le worktree verrouillé (`--lock`) le temps du rejeu.

| Commande | Où | Sortie | Observé |
| --- | --- | --- | --- |
| `npx vitest run` | rejeu, graine verte | exit 0 | 3 fichiers, 5 tests passés |
| `npx vitest run` | rejeu, commit rouge Vitest | exit 1 | `rouge.test.ts` : 1 échec, 5 passés |
| `npx vitest run` | rejeu, commit rouge e2e | exit 0 | 5 tests passés : le rejeu passe à l'e2e |
| `npx playwright test` | rejeu, commit rouge e2e | exit 1 | `toBeVisible` : bouton absent (vrai échec) |
| `npx playwright test` | rejeu, son parent | exit 0 | 2 passés : l'e2e prouve le rouge |
| `git status` de la copie de travail | avant et après deux rejeux Playwright | vide | un seul worktree listé ; les liens ne sont jamais suivis au retrait (voir les limites) |

Mesures annexes, même machine :

- Worktree sous `.git` (l'emplacement d'avant), `node_modules` liés : `npx vitest run` à la graine
  verte sort en 1, `Cannot find module '/tests/setup.ts'` ; Vite saute les dossiers nommés `.git`.
  Le même worktree hors de `.git` : exit 0, 5 tests passés.
- .NET (SDK 10.0.300, projet `dotnet new xunit`) : `dotnet test` dans un worktree neuf restaure
  seul depuis le cache NuGet ; exit 1 au commit rouge, exit 0 à son parent, 4 s chacun. Aucun
  lien n'est nécessaire.
- Python 3.14.7, `.venv` avec pytest dans `api/` : au rejeu, `.venv/bin/python -m pytest` sort en
  0 au commit vert et en 1 au rouge (`AssertionError`) ; `python -m pytest` tel qu'écrit ne
  démarre pas (`command not found: python`, et le `python3` du PATH n'a pas pytest). Le rejeu
  prend donc l'interpréteur comme les gates : `.venv/bin/python`, `.venv/Scripts/python.exe`,
  `python`, `python3`. **Retiré** : le moteur ne choisit plus l'interpréteur ; le développeur écrit
  `.venv/bin/python …` ou `.venv\Scripts\python.exe …` dans sa commande, qui démarre telle qu'écrite.
- Une jonction n'a pas été mesurée sous Windows : le rejeu retire ses liens avant `git worktree
  remove`, et seulement des liens, pour que Git n'en suive jamais un.

### Python et installation éditable — 2026-10-28 (branche fix/303-rejeu-dependances)

Python 3.14.7, un paquet `src/shop/` installé en éditable (`pip install pytest -e .`) dans le
`.venv` de la copie de travail, un commit `test(…)` rouge (`shop.VALUE == 2` quand le commit dit
1) puis le commit vert ; la copie de travail est au vert. Rejeu avec l'adaptateur du moteur,
`.venv` lié.

| Backend | Rejeu du rouge, `.venv` lié seul | Même rejeu, `PYTHONPATH=<worktree>/src` en tête | Rejeu du vert |
| --- | --- | --- | --- |
| setuptools ≥ 64 | exit 0, 1 passé : le code vert de la copie de travail est importé | exit 1, 1 échec | exit 0 |
| hatchling | exit 0, 1 passé | exit 1, 1 échec | exit 0 |

Le rejeu d'un composant `python` met donc ses dossiers `paths.src`, pris dans le commit, en tête de
`PYTHONPATH`, avant la valeur déjà là ; il lance l'interpréteur écrit par un lanceur
`node -e`, le mod ne passant pas d'environnement.

### Espaces de travail npm/pnpm — 2026-10-28 (branche v2/dotnet-and-misc-fixes, #330)

Les paquets frères se résolvent par des liens relatifs dans le `node_modules` racine
(`node_modules/<paquet>` → `../packages/<paquet>`). Lié en entier, ce dossier faisait suivre ces
liens depuis la copie de travail : le rejeu importait les paquets frères de la copie de travail.
Le rejeu reconstruit donc chaque `node_modules` d'un niveau dans le worktree : un dossier, un lien
par entrée (un niveau de plus dans un `@portée` et dans `.bin`), une copie de chaque fichier. Une
entrée qui se résout dans le dépôt vers un chemin que le worktree contient est liée à celui du
worktree ; les autres, dont le magasin `.pnpm`, restent liées à la copie de travail. Mesuré
(Node 22.17.1, macOS) par les tests d'intégration du rejeu : `core` à 1 et `@acme/util` à 10 au
commit, 2 et 20 dans la copie de travail ; le rejeu lit 1 et 10, le bin `.bin/core` →
`../core/bin.js` lance celui du commit, et aucun lien ne reste quand Git retire le worktree.

### Magasin pnpm — 2026-10-30 (branche v2/replay-pnpm-store, #330)

Dans un espace de travail pnpm, `apps/web/node_modules/lib` pointe dans `node_modules/.pnpm`, que le
rejeu liait en entier à la copie de travail : Node résout depuis le chemin réel, donc `lib` lisait
`core` dans la copie de travail. Git liste `apps/web/node_modules` avant `node_modules` ; les
dossiers sont désormais remplis du moins profond au plus profond, `.pnpm` avant les autres entrées
de son dossier. Le rejeu reconstruit le magasin quand une de ses entrées atteint un paquet frère,
directement ou par une autre entrée (point fixe) : l'entrée est copiée (déréférencée, pour que le
chemin réel reste dans le worktree) et ses liens sont repointés vers le frère du commit ; les autres
entrées, et les liens qui sortent du dépôt, restent liés à la copie de travail. Un magasin qu'aucune
entrée n'atteint reste lié en entier. Un lien du magasin vers un frère est reconnu qu'il soit relatif
(POSIX) ou absolu (jonction Windows). Mesuré (Node 22.17.1, macOS) par les tests d'intégration du
rejeu : `lib` (lit `core` et un dossier hors dépôt, 40) répond 41 au lieu de 42 ; `wrap` (lit `lib`)
141 au lieu de 142 ; `@acme/kit` (lit `@acme/util` par un lien absolu) 10 au lieu de 20 ; un magasin
qu'aucune entrée n'atteint reste un lien (`dep` répond 5) ; aucun lien ne reste quand Git retire le
worktree, et la copie de travail garde ses liens. Windows : non mesuré ; les tests ne sont pas
ignorés sous win32, la CI `windows-latest` de la pull request donne la mesure.

### Ce que le rejeu ne couvre pas

- Espaces de travail : un paquet frère dont le point d'entrée est une sortie de build ignorée
  par Git (`dist/`) n'a pas cette sortie dans le worktree ; le rejeu ne construit rien. Un paquet
  frère injecté (`dependenciesMeta.injected`, entrée `core@file+packages+core`) : son nom de
  dossier ne se décode pas de façon fiable. Un magasin hors du dépôt (magasin virtuel global,
  `virtual-store-dir`) n'est pas reconstruit. `.pnpm/node_modules` est reconstruit
  quand il atteint un frère, mais une recherche fantôme par ce dossier depuis un paquet du magasin
  qui ne déclare aucun frère (donc non reconstruit) lit la copie de travail : le corriger copie
  tout le magasin. Un lien d'un paquet copié vers son propre dossier (cycle) est sauté dans la
  copie. Les liens vers des fichiers ne sont
  pas faits sous Windows. Chemins longs : un worktree dont les chemins du magasin dépassent 260
  caractères peut échouer au retrait sans `core.longpaths`. Les jonctions et la copie des fichiers
  de `node_modules` n'ont pas été mesurées sous Windows.
- Le programme rejoué écrit à travers les liens dans les vrais dossiers : un cache que l'outil
  garde sous `node_modules`, un `__pycache__` sous `.venv`, et toute installation. Mesuré sur
  Mastermind : `web/node_modules/.vite/deps` de la copie de travail porte l'heure des rejeux. Le rejeu refuse une commande test ou e2e qui contient
  `npm ci`, `npm install`, `npm cit`, `npm install-ci-test`, `pnpm install`, `yarn install`,
  `uv sync` ou `pip install` ; il ne voit pas un script qui installe (`npm test` dont le script
  installe), ni `uv run`, qui synchronise le `.venv` par défaut.
- Un `.venv` qui est lui-même un lien n'est pas lié quand `.gitignore` dit `.venv/` : mesuré, Git
  ne le liste pas parmi les dossiers ignorés (git 2.47) ; avec `.venv` sans barre finale, il le
  liste et le rejeu le lie.
- Playwright avec `reuseExistingServer: true` et un serveur de dev déjà lancé sur le port : l'e2e
  rejoué parle à l'application de la copie de travail, pas à celle du commit (comportement documenté de
  Playwright, non mesuré ici).

## Non vérifié

- Ce que la vue `/workflows` de la TUI et l'app Copilot affichent d'une phase non déclarée (lu dans `cli-main.js` 1.0.105 : `phase ?/N` et une ligne `· <titre>`), et la ligne `logPhaseNames` du transcript : la sonde lit `getRunDetail`, pas un rendu (#429).
- Tout ce que liste la sonde, tant qu'aucune section ci-dessus ne le mesure.
- L'app Copilot (canvas, élicitation, réponse sans personne), une session CLI interactive, Windows.
- Où l'hôte affiche un canvas : la sonde mesure une ouverture headless, pas un affichage. Le canvas `skraft-pipeline` dans l'app Copilot (la sonde l'ouvre et lit son flux headless, sans l'afficher) : qu'elle affiche la page loopback dans son panneau, qu'elle garde la chaîne de requête de l'url du canvas (le jeton `?t=`), que le CSP `default-src 'none'` y tienne, que le flux d'événements (`EventSource`) reste ouvert et que la page se redessine pendant un run, qu'un clic sur un bouton de réponse fasse paraître le dialogue de confirmation de Copilot. À vérifier à la main dans l'app, sur un run réel qui attend une ratification d'ADR. La sonde mesure l'ouverture headless et la confirmation demandée depuis la page, pas l'affichage.
- Le canvas sous une session CLI interactive (terminal) : si la TUI demande `requestCanvasRenderer`, si `open_canvas` y est offert au modèle et ce qu'elle fait d'une `url` de canvas. La sonde ne lance pas de TUI.
- Un panneau `skraft-pipeline` déjà monté : si le rendu (app Copilot, VS Code, TUI) recharge la page quand `open` rend une autre url (`&tab=`). La sonde mesure que l'hôte rappelle `open` et rend la nouvelle url (`canvas-reopen-other-tab`), pas ce qu'un rendu en fait ; le serveur pousse l'onglet dans le flux de la page ouverte, sans en dépendre (#430).
- Si l'app Copilot passe `host.capabilities.canvases` à `open` : la session SDK headless ne le passe pas (`null`, CLI 1.0.102-1).
- L'origine qui embarque le panneau dans l'app, dont dépend un `frame-ancestors`.
- Le motif de nom d'outil que l'hôte accepte pour un outil d'extension : seul le refus de `bad name!` est observé (`bad-tool-name-isolation`).
- Le comportement des sous-agents lancés par `ctx.agent` : noms acceptés par l'option `model`, effet de `maxConcurrentSubagents`, coût d'un run.
- Le texte d'un refus de modèle et d'un refus de `reasoningEffort` (le classifieur `refusalOf` du pilote suppose des textes) : `copilot-model-refusal` et `copilot-effort-refusal`, à lancer avec `--agent-calls`.
- Le préchargement d'une skill par le champ `skills:` d'un agent Copilot (`.agent.md`) en session réelle : `agent-skills-preload`, à lancer avec `--agent-calls` (deux agents). Lu dans Copilot CLI 1.0.78 : `customAgentsParseMarkdown` garde `skills` dans la définition de l'agent et ignore `metadata` ; au lancement, l'agent charge chaque skill listée (`skillsLoadForAgent`, mode `context-load`). Les deux arbres déclarent `skills:` depuis cette lecture.
- `$.agent.spawn` du mod Claude Code ne déclare pas `effort` (API du mod, Claude Code 2.1.305) : le pilote ne le passe pas.
- Windows : `CommandRunner` arrête l'arbre par `taskkill /PID <pid> /T /F` puis lâche les tubes ; vérifié seulement par le test Windows de la CI, pas sur une machine (#248).
- Ce que l'hôte fait d'un run en pause ou annulé : le pilote relance une annulation seulement quand `ctx.signal` est annulé (une `AbortError` seule est l'échec de ce qui l'a levée) ; que le SDK annule le signal avant de rejeter les appels en cours est lu dans son source 1.0.101 (`awaitWorkflowOperation`), non mesuré (#247).
- La clé `subagents.agents` de `~/.copilot/settings.json` que lit `skraft doctor`.
- skraft-design rend sa pull request prête pour revue à la fin d'un run : `gh pr ready <n> --repo=<repo>` (GitHub) et `az repos pr update --id=<n> --draft=false` (Azure DevOps), l'état de brouillon lu par `gh pr view --json isDraft` et le champ `isDraft` de `az repos pr show`. Ni la sortie ni le code de retour de ces commandes ne sont mesurés ; seuls les doubles des tests le sont.

## VS Code (lot 10) — ce que les pilotes supposent, non mesuré

Aucun run réel sous VS Code n'a encore eu lieu (#222, critère de fin). Les deux pilotes sont testés sur hôte simulé seulement : `tests/skraft-framework/integration/copilot-sdk/` (SDK simulé qui exécute le vrai corps du workflow) et `tests/skraft-framework/integration/agent-loop/` (agent conducteur simulé, journal comparé à celui du workflow Copilot).

### Pilote SDK (`engine/drivers/copilot-sdk/skraft-run.mjs`)

Mesuré, par les sondes du 2026-10-20 (CLI 1.0.101-0) et du 2026-10-24 (CLI 1.0.102-1), darwin : une session SDK headless avec `pluginDirectories` sur le plugin et `requestExtensions` charge l'extension, et `rpc.workflow.run` du workflow `skraft-pipeline` finit `completed` avec l'issue du moteur (`skraft-workflow-registered`, slug invalide, aucun agent) ; un workflow non enregistré est rejeté (`bad-tool-name-isolation`). Le pilote suit ce chemin et redemande `rpc.workflow.run` jusqu'à l'enregistrement (45 s par défaut, l'attente d'outils de la sonde).

Non mesuré :

- Un run complet par `skraft-run` : agents lancés par `ctx.agent` dans un run de workflow démarré par le SDK, durée, coût.
- Les demandes de permission des outils de ces agents : qu'elles arrivent à `onPermissionRequest` du client, et que `{ kind: 'approve-once' }` et `{ kind: 'reject' }` (typages du SDK 1.0.102-1) soient acceptés ; les champs résumés à la personne (`fullCommandText`, `fileName`, `path`, `url`, `toolName`) viennent des mêmes typages.
- Le statut `paused` rendu pour un run dont `ctx.pause` arrête le corps (question humaine). L'élicitation depuis un outil et un workflow est mesurée avec un gestionnaire côté hôte (`confirm-from-tool`, `confirm-from-workflow`, 1.0.102-1) ; `skraft-run` n'en déclare pas, la confirmation Copilot y est donc refusée et la personne répond par `skraft decide` dans son terminal (`cli-tty`) — non mesuré de bout en bout.
- La disposition `~/.copilot/pkg/<plateforme>-<arch>/<version>/` (`copilot-sdk/index.js` et `index.js`) : le localisateur ne lit que le dossier `process.platform-process.arch` de la machine (mesuré `darwin-arm64` seulement ; `win32-x64`, `linux-x64` supposés) et ordonne les versions en semver (préversion sous sa version) ; le besoin de `COPILOT_CLI_PATH` sous Windows et sous Linux.
- Le lancement depuis un terminal VS Code et depuis une tâche VS Code : terminal interactif ou non (sans TTY, chaque permission est refusée ; `--allow-all-tools` les approuve toutes), et ce que Ctrl-C laisse du processus CLI enfant.
- Le Canvas : ce pilote n'en ouvre pas (lot 8).

### Repli : la boucle d'agent (`skraft next` / `skraft record`)

Non mesuré :

- Que VS Code charge les agents Copilot du plugin (`com.github.copilot/agents/`) et que l'orchestrateur puisse lancer l'un d'eux en sous-agent, par son nom, avec le prompt donné ; le choix du modèle d'un sous-agent.
- Que le message final d'un sous-agent revienne entier à l'orchestrateur, et que l'orchestrateur l'écrive tel quel dans le fichier de réponse (outil d'édition, aucun `tools:` dans l'en-tête Copilot de l'orchestrateur).
- La confirmation que VS Code demande, ou non, avant une commande de terminal de l'agent (`node "<plugin>/engine/drivers/cli/skraft.mjs" next`).
- NFR-4 : `skraft next` et `skraft record` sous 300 ms chacun ; chacun exécute l'étape du moteur qui suit (git, gates), non mesuré hors tests.
- Comment l'orchestrateur connaît le dossier du plugin au premier appel : le descripteur le demande à la personne, puis reprend la ligne `then:` imprimée.
- Si le terminal de l'agent VS Code est un TTY et peut taper dans l'invite de confirmation de `skraft decide` : non mesuré. S'il le peut, la garde ne tient plus que par le descripteur.
- Les noms d'outils VS Code d'un agent : l'en-tête Copilot de l'orchestrateur ne fixe donc pas `tools:` ; à fixer une fois les noms mesurés.
- Le jeton de réponse : chaque brief de la boucle porte un jeton à usage unique que la réponse doit reprendre (`skraft-reply: <jeton>`). Il prouve que le brief a été lu, non quel agent l'a lu.

### Hooks à la demande

Aucun hook ajouté au lot 10. `AGENTS.md` (règles du moteur) n'en admet un que s'il protège une action irréversible que le moteur ne peut pas détecter après coup, avec un coût mesuré et un comportement documenté sur les trois hôtes ; ses règles du pilote Copilot excluent tout hook pré-outil sous Copilot. Revue des candidats :

| Action | Détectée après coup | Hook |
| --- | --- | --- |
| Écriture hors périmètre par un agent | Oui : diff git de l'étape, étape refusée | Non |
| Journal ou état modifié à la main | Oui : chaîne de hachage, run arrêté | Non |
| Fichier de réponse de la boucle écrit par l'orchestrateur | Oui, en partie : une réponse illisible ou absente est redemandée, puis le run s'arrête | Non |
| `skraft decide` lancé par l'orchestrateur à la place de la personne (boucle VS Code) | Non | Non : garde dans le moteur à la place. En boucle, `next` n'imprime plus de commande `skraft decide` prête à lancer ; `skraft decide` en ligne de commande demande à la personne de confirmer la réponse à une invite interactive, refuse sans TTY, et journalise `by: 'cli-tty'` (le mod et l'outil Copilot gardent `by: 'decide'`). Garde au mieux : dans un terminal partagé, quiconque y tape répond. |
| `git push`, publication | Aucun agent du workflow ne pousse ; la publication passe par le moteur (lot 8) | Non |
