# Scénario : commander et voir sa facture

Une story sur un front React (`shop-web`) et deux back ASP.NET Core (`orders`, `billing`), dont le
design est déjà fusionné : un contrat OpenAPI par back, un Arazzo qui les relie, tous dans
`docs/contracts/`. Elle montre ce que la conception par composant doit tenir : chacun chez soi, une
seule story, des back qui répondent pour de vrai.

```
orders  : walking skeleton + contract test ─ son Microcks ┐
                                                          ├─ docs/contracts/
billing : walking skeleton + contract test ─ son Microcks ┘
```

Rien ne sort de la machine : `origin` est un dossier, `gh` et `ssh` des doublures, la publication
est coupée. Tous les agents tournent sur le modèle économique (Haiku sous Claude Code).

## Jouer

Il faut Node 22.18+, le SDK .NET 10, et Docker ou Podman pour Microcks.

```bash
node eng/e2e-scenarios/commande-facturee/play-local.mjs ~/skraft-commande    # affiche la copie de travail
cd ~/skraft-commande/shop && npm ci --prefix shop-web
PATH=~/skraft-commande/bin:$PATH claude                                      # puis : /skraft-deliver 42
```

## Vérifier

Les deux scripts lisent des faits, aucun modèle ne juge. Sortie 0 : tout tient.

| Script | Quand | Ce qu'il contrôle |
| --- | --- | --- |
| `check-run.mjs <copie>` | après DISTILL | le journal et les commits : un designer par composant, chaque rouge chez lui, une numérotation, un scénario par critère, un walking skeleton par back, une relecture commune |
| `check-run.mjs <copie> --parallel` | quand le parallèle sera livré | en plus, les premiers designers se chevauchent ; échoue aujourd'hui, ils se suivent |
| `check-shop.mjs <copie>` | après DELIVER | chaque back a son contract test Microcks, et les deux, démarrés pour de vrai, jouent l'Arazzo |

## Journal des passes

| Date | Hôte et modèle | Commit du plugin | Phase atteinte | Résultat |
| --- | --- | --- | --- | --- |
| 2027-01-02 | agents lancés à la main, Haiku | `dc13258b` | DISTILL | découpage tenu ; arrêt sur un « second test commit » |
| 2027-01-02 | agents lancés à la main, Haiku | `dc13258b` | DELIVER | découpage tenu ; `check-shop.mjs` échoue : `POST /invoices` répond 404, `POST /orders` ne rend pas `orderId`, tous les tests verts |

Ces deux passes ont joué une première version de la graine, avec des back JavaScript, sans contract
testing et avec un seul walking skeleton pour la story. Le scénario a changé à cause d'elles.
