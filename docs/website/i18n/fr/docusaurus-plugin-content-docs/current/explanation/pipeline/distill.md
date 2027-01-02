---
title: "DISTILL"
description: "Pourquoi DISTILL écrit le contrat avant le code : scénarios métier, et le test d'acceptation de chacun qui échoue pour la bonne raison, lus par un humain."
persona: software-engineer
phase: distill
---

# DISTILL

Écrire le contrat avant le code : DISTILL transforme les décisions de DESIGN en scénarios que
le métier peut lire et, pour chacun d'eux, en un test d'acceptation qui échoue.

## Pourquoi cette phase existe

Un critère d'acceptation en prose s'interprète ; un scénario exécutable, non. DISTILL fait du
comportement attendu un **contrat** entre le métier et le code : des scénarios
*Given / When / Then* écrits avec le vocabulaire de la story, et un plan de test qui place
chaque comportement au bon niveau de l'architecture. C'est la spécification par l'exemple
([Adzic, 2011](../../reference/citations.mdx#cite-adzic-specification-2011)) portée jusqu'au test.

L'`acceptance-designer` qui écrit ce contrat n'écrit pas l'implémentation. En séparant les deux,
SKRAFT évite qu'un même agent ajuste le test à son code.

:::info[☕ Fil rouge — Starbucks *(exemple illustratif)*]

L'ADR et le modèle d'événements entrent. DISTILL écrit chaque scénario de la story, dans l'ordre
où DELIVER les construira. S1, celui que parcourt le walking skeleton : « Étant donné un panier
avec un latte / Quand le paiement est validé / Alors un reçu est émis et des points fidélité sont
crédités ». S2 : « une boisson indisponible ne peut pas être ajoutée au panier ». En un seul
commit, il écrit le walking skeleton en échec, du point d'entrée de commande jusqu'à la vraie
base, et les tests d'acceptation en échec de S1 et de S2 par le cas d'usage ; son plan
d'implémentation les range en deux groupes, un par règle.
:::

## Un rouge qui prouve quelque chose

En un seul passage, DISTILL écrit les scénarios, le plan de test, le plan d'implémentation, le
[walking skeleton](../deep-dive/walking-skeleton.md) et le test d'acceptation de chaque scénario,
et commite ces tests **en échec**, en un seul commit `test` dont le brief donne le message
(`test(<story>): acceptance tests S1–S<n>`). Le nom d'un test d'acceptation écrit en code commence par
le numéro de son scénario (`S2_…`, `test_s2_…`) ; un titre du `.feature` ne le porte jamais. Quand le
runner nomme ses tests d'après les titres, comme Cucumber, le tag `@AC-2` du scénario le retrouve.
Le designer lance les tests une fois avec la commande de test
du composant, lit que chacun échoue sur une **assertion**, et envoie la sortie de ce lancement dans
le log que nomme le brief. Le moteur ne lance aucun test : il vérifie la place et le contenu du
commit dans l'historique, et la revue DISTILL lit les tests, le squelette et ce log. C'est la boucle
externe du TDD outside-in : commencer par un test qui décrit ce que le système doit faire, vu
de l'extérieur ([Freeman & Pryce, 2009](../../reference/citations.mdx#cite-freeman-goos-2009)).

Encore faut-il que l'échec ait du sens. Un test qui échoue parce qu'un module n'existe pas ne
prouve rien : il échouerait aussi pour une story fausse, avant qu'aucune assertion ne tourne,
donc la revue le renvoie. DISTILL écrit donc aussi le **squelette** que le test appelle — les cas
d'usage que nomme le modèle d'événements, chacun rendant la valeur vide de son type, sans
comportement ; pour le walking skeleton, chaque classe de la chaîne qu'il traverse (point
d'entrée, cas d'usage, ports, adaptateurs, câblage), en réutilisant l'existant — pour que le test
échoue sur une **assertion**. Remplacer le module manquant
par une doublure dans les tests est refusé : le squelette est le vrai module, que DELIVER
remplira. Un test qui finit en erreur, est sauté, passe sans être une garde prouvée ou ne finit
jamais est refusé de même.

### Les gardes : un test qui passe déjà <!-- #guards -->

Certains scénarios disent que rien ne se passe : « l'équipe n'a rien désactivé, donc la proposition
ne parle d'aucune technique ». Le code d'aujourd'hui le fait déjà : leur test passe avant la première
ligne écrite. Il reste nécessaire : sans lui, un code qui affiche toujours le message passerait. Un
tel test est une **garde**, et on le voit échouer autrement :

| Quand | Ce que fait l'agent | Ce qui doit arriver |
| --- | --- | --- |
| avant le code (DISTILL) | nomme le scénario rouge dont le code pourrait casser la garde, casse à la main le code de production, lance la garde, remet le code | la garde échoue sur son assertion |
| après le code (DELIVER) | retire la condition que la garde protège, lance la garde, remet la condition | la garde échoue de nouveau ; si tous les tests restent verts, la condition est supprimée |

Le plan de test liste chaque garde sous `## Guards`, avec le log de son run. La revue DISTILL (T3) lit
ce log, et la revue DELIVER (G7) celui d'après le code. Le changement qui casse le code n'est jamais
commité. Le moteur ne lance rien de tout cela : il remet aux revues les runs tracés. S1 et le walking
skeleton ne sont jamais des gardes, et une story faite seulement de gardes s'arrête, bloquée.

La machine peut aussi être en cause. Quand aucun runtime de conteneurs ne répond, les tests qui
ont besoin de Docker ou de Podman ne peuvent pas tourner : le designer s'arrête, bloqué, et demande
qu'on en démarre un. L'étape n'est ni sautée ni jouée contre une doublure à la place.

## Tous les scénarios d'un coup, travaillés par groupe

Le plan de test liste les scénarios dans un tableau `## Scenarios`, de S1 à SN, dans l'ordre où
DELIVER les construit, chacun dans le seul composant où vit son test. Le moteur ne fait que lire ce tableau : il le refuse quand il ne peut pas (pas de tableau, lignes non numérotées S1, S2… dans l'ordre, une ligne sans titre ou sans composant de la configuration) et laisse le reste aux lentilles. S1, tagué
`@walking-skeleton`, est le scénario que parcourt le walking skeleton : un test simple, sans
Gherkin, qui traverse un composant back de son vrai point d'entrée jusqu'à une vraie base et
n'affirme que le câblage. S1 garde son propre test d'acceptation, le binding de son Gherkin, par
le cas d'usage comme tout scénario. Une story sans nouveau point d'entrée — une librairie, un
refactoring, des documents seulement — déclare plutôt cette exemption sous le tableau ; elle perd
le walking skeleton, jamais un test d'acceptation.

Le plan d'implémentation regroupe les scénarios par la règle qu'ils fixent, dans un tableau
`| Group | Scenarios | … |` : des scénarios consécutifs qui entrent par le même cas d'usage et
énoncent une règle ou ses cas limites forment un groupe, S1 dans le premier. Le tableau donne à DELIVER son ordre de travail : il fait passer
tous les groupes en un passage et commite un seul vert pour l'histoire. Un plan sans ce tableau travaille un scénario par groupe.

Écrire tous les tests d'abord coûte un seul lancement de la suite au lieu d'un par scénario, et la
revue comme l'humain lisent le contrat entier d'un coup. Le test d'un groupe pas encore livré
reste rouge jusqu'au vert : l'ingénieur ne commite rien avant que tous les tests d'acceptation passent. La revue de DISTILL et l'humain lisent ce rouge une
fois ; la revue de DELIVER lit les verts.

Le brief dit aussi à DISTILL sur quoi les tests de chaque composant font tourner leurs
dépendances, dans le test d'acceptation de chaque scénario (ciblé, S1 compris) et dans le walking
skeleton : le point d'entrée en process ou
réel, les gateways internes en mémoire ou dans Testcontainers, les gateways externes sur
Microcks, l'horloge simulée. Cette [politique d'infrastructure](../../reference/skraft-config.md#infrastructure)
vient des défauts du plugin par stack, qu'une équipe surcharge par composant dans
`skraft-config.json`. Pourquoi Microcks : [Mocking avec Microcks](../deep-dive/mocking-microcks.md).

## Plusieurs composants, plusieurs designers

Une story qui touche un front et deux back a trois endroits à spécifier, et un agent qui tient les
trois les mélange. Quand le brief d'architecture donne les critères à plusieurs composants, DISTILL
lance un acceptance designer par composant, l'un après l'autre. Chacun lit le même contrat
fusionné, n'écrit que dans son composant et commite son propre rouge ; des autres il a le contrat,
jamais le code.

```mermaid
flowchart LR
  B[Brief et contrats fusionnés] --> O[orders : rouge] --> I[billing : rouge] --> W[shop-web : rouge] --> R[une revue] --> H[un humain lit une fois]
```

Un critère que deux composants partagent reçoit un scénario dans chacun, limité à ce que ce
composant montre. La story garde une seule numérotation. Chaque back a son walking skeleton, par sa
vraie entrée, et, s'il a `"contractTesting": true`, le
[test de contrat](../deep-dive/contract-testing.md) que DELIVER écrit : deux back, deux walking
skeletons, chacun avec son Microcks, sur les mêmes contrats communs. La revue et l'humain lisent toujours la story une fois, entière. Détails :
[Un designer par composant](../../reference/phases.md#distill-by-component).

## Un humain lit les scénarios

Avant que DELIVER ne construise quoi que ce soit, le run pose à un humain la question
`scenario-review` : voici les scénarios dans l'ordre, S1 marqué comme celui que parcourt le
walking skeleton, les groupes dans lesquels DELIVER les construit, l'exemption que déclare la
story s'il y en a une, et le commit des tests en échec. `APPROVED` laisse DELIVER les construire,
en travaillant les groupes dans cet ordre ; `REVISE` renvoie DISTILL
avec les corrections, que l'humain peut aussi faire d'abord dans le `.feature` ou les tests. Sous
Copilot, comme pour la ratification d'un ADR, seule la boîte de dialogue de l'hôte enregistre la
réponse.

C'est le moment le moins coûteux pour corriger le contrat : chaque test qui suit est écrit
d'après lui, et un scénario qui manque maintenant est une tranche que DELIVER ne pourra pas
construire plus tard.

## Des scénarios gardés dans le dépôt

DISTILL écrit ses scénarios à côté de leurs tests d'acceptation, dans le dossier de la feature
de l'emplacement des tests unitaires du composant, là où le lanceur de sa stack les lit, sur la
branche de la story : la pull request les montre, et les runs suivants les relisent. Le test
d'acceptation de chaque scénario est le binding de ces fichiers ; il en reprend les valeurs mot
pour mot, et la lentille `testability` le vérifie (T2).

Chaque composant décrit son comportement ainsi : aucune clé de `skraft-config.json` n'en nomme
les dossiers ni ne désactive les scénarios. Ils ne s'écrivent jamais sous `docs/`.

## Ce qui n'est pas un scénario

Un cas d'entrée purement technique — une valeur du mauvais type, `NaN`, `null`, un nombre écrit
en texte — n'a pas de formulation métier sans ambiguïté. Il ne devient jamais un scénario : le
plan de test le range comme test unitaire de la boucle interne, en citant la décision de DESIGN
qui le refuse. Les scénarios restent ainsi lisibles par le métier, et les cas techniques
restent testés.

## Quatre regards sur le contrat

Quatre lentilles relisent le passage, une fois : la **couverture** (chaque critère a son
propre scénario, aucun fusionné, aucun orphelin, avec ses cas limites : G1), l'**alignement métier** (aucun détail d'implémentation dans une
étape), la **testabilité** (chaque étape est implémentable, les rouges sont les bons, les tests
portent le walking skeleton et le test d'acceptation de chaque scénario, et le Gherkin est bien formé : T4), et les **frontières**
(le walking skeleton parcourt S1 depuis le vrai point d'entrée, chaque test d'acceptation ne
pilote que le cas d'usage).
Les lentilles jugent les critères, la forme du Gherkin, le tag walking skeleton et l'éventuelle exemption ; le moteur calcule le verdict ; un `NEEDS_REWORK` renvoie l'acceptance-designer avec les findings
retenus. Chaque lentille charge la skill de ses propres gates
(`acceptance-review-coverage`, `-business-alignment`, `-testability`, `-boundary-enforcement`).
Le brief de l'acceptance-designer donne le chemin des quatre : il vérifie ses sorties contre
chaque gate avant d'écrire son résultat.

## Sources

- [Adzic, G. *Specification by Example*, 2011.](../../reference/citations.mdx#cite-adzic-specification-2011)
- [Freeman, S. & Pryce, N. *Growing Object-Oriented Software, Guided by Tests*, 2009.](../../reference/citations.mdx#cite-freeman-goos-2009)

## Voir aussi <!-- #see-also -->

- [Référence : DISTILL](../../reference/phases.md#distill) — sorties, écriture permise, commits.
- [Référence : critères de revue de DISTILL](../../reference/gates.md#distill).
- [Référence : documentation durable](../../reference/run-journal.md#durable-docs).
- [Walking Skeleton](../deep-dive/walking-skeleton.md) et
  [Outside-In TDD](../deep-dive/outside-in-tdd.md).
- [DELIVER](./deliver.mdx) — la phase suivante.
