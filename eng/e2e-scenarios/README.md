# Scénarios de bout en bout

Un scénario rejoue un workflow complet sous un vrai hôte Copilot, sur un petit dépôt de bac à
sable : une story de RESEARCH à la pull request de fin de run (`skraft-pipeline`), ou un PRD
jusqu'au backlog publié sur GitHub (`skraft-prd-backlog`). On le rejoue à l'identique après un
échec ou une grosse modification du moteur.

Chaque scénario est un dossier :

| Fichier | Rôle |
| --- | --- |
| `seed/` | le dépôt de départ ; `skraft-config.template.json` devient `skraft-config.json` |
| `files/` | facultatif : des fichiers posés par-dessus la graine (le PRD d'un scénario backlog, l'API .NET de `mastermind-dotnet`) ; ils remplacent ceux de la graine, `skraft-config.template.json` compris |
| `issue.md` | scénario `skraft-pipeline` : l'issue ouverte à chaque remise à zéro (`# <titre>` puis le corps) |
| `scenario.json` | le dépôt de bac à sable (`repo`), le slug du run ; `seed` pour rejouer la graine d'un autre scénario, `without` pour en retirer des chemins (relatifs à la graine, séparés par `/`), `workflow` et `prd` pour un scénario backlog |
| `play-local.mjs` | scénario local (`"local": true` dans `scenario.json`, sans `repo`) : plante le dépôt et un `origin` sur le disque ; `reset.mjs` le refuse |
| `scenario.md` | les points de contrôle de chaque phase et le journal des passes |

| Scénario | Workflow | Ce qu'il joue |
| --- | --- | --- |
| `mastermind` | `skraft-pipeline` | la story « Jouer une partie » dans une API et un front |
| `mastermind-backlog` | `skraft-prd-backlog` | le PRD du jeu complet, jusqu'aux épics et stories sur GitHub |
| `mastermind-dotnet` | `skraft-pipeline` | la même story dans une API ASP.NET Core (.NET 10) et le même front |
| `commande-facturee` | `skraft-pipeline` | une story dont le design est fusionné, sur un front et deux back liés par leurs contrats ; joué sur la machine seule, sans GitHub |

Un scénario compose son dépôt : la graine nommée par `seed`, moins les chemins de `without`,
puis ses `files/` par-dessus. `mastermind-dotnet` rejoue ainsi la graine de `mastermind` sans son
`api/` Fastify (`"without": ["api"]`) et apporte l'API .NET, sa configuration, son README et la
configuration Playwright qui démarre l'API par `dotnet run` ; le front React n'est écrit qu'une
fois.

`tests/tooling/e2e-scenarios/` plante le dépôt de chaque scénario comme `reset.mjs` le fait, puis
vérifie que sa configuration reste acceptée par le moteur, que chaque script de gate qu'elle
nomme existe dans le plugin, que chaque composant tient son projet (`package.json`, ou la
solution .NET et les projets qu'elle liste), que ses verrous (`package-lock.json`, le
`packages.lock.json` de chaque projet .NET) ne sont ignorés par git ni ici ni dans le bac à
sable, et que chaque FR d'un PRD de scénario est sous un épic.

## Prérequis

Node 22.18+, `gh` connecté à github.com, et git capable de pousser en HTTPS sans invite :
`gh auth setup-git` si git passe d'ordinaire par SSH (le moteur pousse la branche du run avec
`credential.interactive=never`).

## 1. Installer le plugin sous test

Installer depuis un worktree figé de `integration/v2-next`, jamais depuis le dépôt de travail,
avec un chemin absolu. Une marketplace locale ne copie rien : Copilot (CLI 1.0.102-1) charge le
plugin en direct depuis `~/skraft-v2-sous-test/plugins/skraft-framework`, donc le worktree ne
bouge pas pendant une passe.

```bash
git fetch origin
git worktree add --detach ~/skraft-v2-sous-test origin/integration/v2-next   # ensuite : git -C ~/skraft-v2-sous-test checkout --detach origin/integration/v2-next
copilot plugin uninstall skraft@skraft                                      # échoue sans dommage s'il n'est pas installé
copilot plugin marketplace remove skraft
copilot plugin marketplace add ~/skraft-v2-sous-test
copilot plugin install skraft@skraft
git -C ~/skraft-v2-sous-test rev-parse --short HEAD                          # le commit à noter dans le journal des passes
```

Retirer la marketplace `skraft` désinstalle aussi `skraft-backlog@skraft` ; un scénario backlog
la demande : `copilot plugin install skraft-backlog@skraft`. Revenir à la version publiée : `copilot plugin marketplace remove skraft`,
puis `copilot plugin marketplace add sebastiendegodez/skraft-plugin`.

## 2. Remettre le bac à sable à zéro

```bash
node eng/e2e-scenarios/reset.mjs mastermind --workdir ~/skraft-sandbox/mastermind --plugin ~/skraft-v2-sous-test/plugins/skraft-framework
```

Le script **réécrit `main` du dépôt nommé dans `scenario.json`** (push forcé), ferme ses pull
requests ouvertes et ses issues `skraft-scenario` et `skraft-backlog`, supprime le label
`skraft-backlog` (la publication retrouve sinon les issues fermées et ne crée rien), ses
milestones et ses autres branches. Un scénario `skraft-pipeline` rouvre son issue et laisse un clone neuf
sur la branche du run (`feat/<issue>-<slug>`) ; un scénario backlog laisse le clone sur `main`. Le dépôt ne
se passe pas en argument. Le script ne supprime un `--workdir` existant que s'il l'a créé
lui-même. `--plugin` est le dossier `plugins/skraft-framework` que Copilot charge : celui du
worktree de l'étape 1.

Les commandes de gates de `skraft-config.json` nomment les scripts du plugin par leur chemin
absolu sur la machine, comme la skill `quality-gates-typescript` le demande : ce chemin apparaît
dans le `skraft-config.json` commité et dans la description de la PR. C'est attendu.

Il affiche le workflow et ses arguments, par exemple
`{"slug":"jouer-une-partie","issue":3,"title":"Jouer une partie de Mastermind"}` ou
`{"prd":"docs/prd/mastermind.md","slug":"mastermind"}` ; ils sont aussi dans
`.git/skraft-scenario.json` du clone.

## 3. Jouer le run

Dans le clone : installer comme son `README.md` l'indique (les dépendances de chaque composant,
les outils .NET pour `mastermind-dotnet`, et le navigateur des tests de bout en bout), puis ouvrir l'hôte **en mode interactif** (jamais
en autopilot : les décisions humaines y sont refusées).

- **Copilot CLI** : `copilot` dans le clone, puis demander de lancer le workflow dynamique
  affiché (`skraft-pipeline` ou `skraft-prd-backlog`) avec ses arguments.
- **App Copilot** : ouvrir le dossier du clone, puis la même demande.

Quand le run pose une question (consentement à la PR et aux captures, ratification d'ADR),
Copilot la pose une seule fois dans le chat : y répondre suffit, le run continue. Si la question
n'y paraît pas, ou a été fermée, le run se met en pause : le reprendre depuis `/workflows` pour
qu'elle soit reposée, ou demander à Copilot de la poser (outil `skraft_decide`). Le workflow backlog s'arrête sur ses questions de cadrage
(`framing.json`, ou le canvas « skraft backlog »), sur `story-map.md`, puis sur la case « Human
Review » de `handoff.md` ; reprendre le run depuis `/workflows` après chacune.

## 4. Relever le résultat

Noter la passe dans le journal de `scenario.md` (date, hôte et version, commit du plugin,
phase atteinte, résultat), avec un lien vers une issue par écart. Les preuves restent dans le
clone : `.copilot-tracking/skraft-plans/<slug>/events.jsonl` et `run-report.md`, plus la pull
request et le commentaire de l'issue sur GitHub ; pour un backlog,
`.copilot-tracking/skraft-plans/<slug>/backlog/` (`progress.json`, revues),
`.copilot-tracking/github-issues/prds/<slug>/` (`handoff.md`, plan de publication) et les issues
publiées.
