---
title: "Pour les Product Owners"
description: "Ce que skraft-backlog fait d'un PRD, les questions qu'il vous pose, leurs conséquences, et pourquoi ses stories sont fiables : quatre relecteurs indépendants."
persona: product-owner
---

# Pour les Product Owners

> skraft découpe votre PRD en épics puis en stories prêtes à développer ; il ne décide jamais à
> votre place : chaque choix de découpage vous est posé, avec une recommandation et ses
> conséquences.

## Qui pilote le découpage

**Profil recommandé : le Product Owner, accompagné du Scrum Master.**

| Rôle | Ce qu'il apporte au découpage |
|---|---|
| **Product Owner** (décide) | Il porte la valeur et l'ordre : il répond aux questions de cadrage, valide les épics, puis les stories, et seul il publie. |
| **Scrum Master** (facilite) | Il tient le rythme (une épic par séance), fait remonter les dépendances que l'équipe connaît et vérifie que les stories tiennent dans un sprint. |
| Tech Lead (consulté) | Il confirme les contraintes d'architecture que skraft a lues dans le contexte donné à côté du PRD. |

Le PO peut mener le découpage seul : toutes les questions ont une réponse recommandée. Le Scrum
Master devient précieux dès que le PRD dépasse une épic, quand l'ordre et les dépendances entre
équipes comptent.

## Ce que vous obtenez

À partir d'un PRD (écrit par skraft, Microsoft HVE, BMad ou à la main), et sans jamais le
réécrire :

- des **épics**, chacune avec un résultat (« pour qui, qu'est-ce qui change »), 2 à 5 critères de
  fin dont la mise en production, et la liste des exigences qu'elle couvre ;
- des **stories** dans l'ordre où elles se construisent, chacune avec un persona précis, au
  moins trois exemples concrets du domaine, 3 à 5 critères d'acceptation, une taille, une
  priorité MoSCoW et ses vraies dépendances ;
- des **jalons** tirés des lots ou du MVP du PRD ;
- des **issues** GitHub (sous-issues, liens « bloquée par », milestones) ou des cartes Azure
  Boards, créées sans doublon quand vous relancez.

Chaque exigence fonctionnelle (FR) du PRD finit dans une story ou dans la liste « différée »
avec la raison du PRD : un script le vérifie, rien ne se perd.

## Votre parcours, en quatre décisions

```mermaid
flowchart LR
  PRD["PRD<br/>+ contexte"] --> Q["1. Cadrage<br/>questions"]
  Q --> E["2. Épics<br/>à valider"]
  E --> S["3. Stories<br/>d'une épic"]
  S --> R{"4 relecteurs<br/>indépendants"}
  R -- "retenue" --> C["corriger ou<br/>répondre"]
  C --> S
  R -- "prête" --> P["4. Publier<br/>(vous seul)"]
  P -- "épic suivante" --> S
```

*Figure 1 — Les quatre moments où le découpage attend une personne. Entre eux, agents et scripts
travaillent seuls.*

Le parcours se fait au terminal (Copilot CLI et le canvas *skraft backlog*) ou directement depuis
une issue GitHub : vous répondez en commentaire, puis `/skraft accept`. Le pas à pas :
[Transformer un PRD en backlog](../how-to/prd-to-backlog.md).

## Les questions qui vous seront posées

Avant le premier découpage, skraft lit le PRD et vous pose les questions qu'il soulève. Chacune a
des options et une recommandation ★ ; une question sans réponse prend sa recommandation, et le
découpage le dit.

| Question | Quand | Options (★ recommandée) | Ce que ça change |
|---|---|---|---|
| **D'où viennent les épics ?** | Le PRD n'en propose pas | ★ Les épics du plan HVE s'il en existe un · ★ une seule épic (petit PRD, 12 FR au plus) · ★ une épic par capacité livrée et déployée ensemble (grand PRD) · une épic par bounded context | + chaque épic se démontre et se déploie seule. − une épic peut toucher plusieurs bounded contexts, d'où des stories ordonnées sur le même code. |
| **Épics du PRD ou épics recalculées ?** | Le PRD propose des épics (`EP-…`, `FEAT-…`) | Pas de question : les épics du PRD sont gardées | Chaque fusion, découpe ou FR déplacé est une ligne **Décisions** qui dit pourquoi. Vous la contestez à la validation des épics. |
| **Où placer les exigences non fonctionnelles ?** | Le PRD a des NFR | ★ Dans les stories qu'elles contraignent · une story dédiée en fin d'épic · différées après le MVP | Une NFR que porte aucune story n'est jamais vérifiée. Dans la story, elle devient un critère d'acceptation testé ; en fin d'épic, elle risque d'être découverte tard. |
| **Comment découper en jalons ?** | Toujours | ★ Un jalon par lot ou phase du PRD (ou le MVP du PRD, puis le reste) · un seul jalon MVP · un jalon par parcours démontrable | Fixe ce qui part dans la première version. |
| **Comment découper ces canaux ?** | Une épic nomme deux systèmes externes ou plus (e-mail, SMS, Slack, SSO…) | ★ Une story par canal, le premier sert de tracer · un canal au MVP, les autres plus tard · tous dans une story | Une story qui intègre plusieurs systèmes dépasse vite une journée. |
| **Garder entière une épic dense ?** | Une épic porte plus de 12 exigences | ★ Une épic, les plus petites stories qui gardent une valeur · deux épics par parcours | Au-delà de 12 stories, une épic se suit mal. |
| **Découper un PRD en brouillon ?** | Le PRD est au statut `draft` | ★ Découper, chaque story signale que le PRD n'est pas validé · attendre · découper sans réserve | Risque : des exigences changent ou sont renumérotées, la découpe est à refaire. |
| **Un id cité mais jamais défini ?** | Le PRD nomme un `FR-…` qu'il ne définit pas | ★ L'ignorer (référence ou coquille) · arrêter, le PRD se complète à la source | skraft ne modifie jamais le PRD. |
| **Le contexte impose-t-il un découpage ?** | Vous avez donné un document, une image d'architecture ou des notes | ★ Le suivre, le document fait autorité · s'en écarter | Un découpage imposé est suivi même si skraft le juge moins bon ; il vous en montre alors les risques, et propose d'en faire la règle de l'équipe pour les prochains PRD. |

Le découpeur ajoute jusqu'à 5 questions qu'il est seul à voir en lisant le PRD : le périmètre du
MVP, le tracer d'une épic, un ordre ambigu, une capacité ou plusieurs.

## Comment le découpage est fait

**D'abord les épics, puis les stories, une épic à la fois.** Vous validez la carte des épics
une fois, puis chaque épic est découpée en stories par un agent qui démarre avec un contexte
neuf. Un grand PRD ne sature donc jamais la mémoire d'un agent, et vous pouvez redécouper une
épic quand l'équipe a appris quelque chose, sans toucher aux épics déjà publiées.

**La première story de chaque épic est son *tracer bullet*** : le chemin le plus fin à travers
toutes les couches que l'épic touche, démontrable une fois fini
([Hunt & Thomas, 2019](../reference/citations.mdx#cite-hunt-pragmatic-2019)). Vous voyez tôt que
l'épic tient debout ; vient ensuite la story la plus incertaine.

**La taille vise une journée.** L'effort compte le temps d'un développeur assisté par l'IA :
1 ≈ 2 h (réservé au tracer ou à une mise en place humaine), 2 ≈ ½ journée, 3 ≈ 1 journée. Au-delà,
skraft avertit et propose de découper. Jamais en dessous d'une demi-journée : pas de story par
règle métier ni de tâche technique.

**Les dépendances sont réelles.** Une story n'attend une autre que si elle a besoin de ses
données, d'une décision ou de son code ; jamais « par prudence », jamais sur un jalon plus tard.
Un script refuse un cycle.

## Pourquoi c'est de qualité

Une story n'est pas prête parce que son auteur le dit. Trois lignes de défense, dont aucune ne
dépend du modèle qui l'a écrite :

```mermaid
flowchart LR
  W["story-writer<br/>(un par story)"] --> D["Script :<br/>Definition of Ready"]
  D --> L1["INVEST"]
  D --> L2["Qualité des critères"]
  D --> L3["Cohérence"]
  D --> L4["Definition of Ready"]
  L1 & L2 & L3 & L4 --> V["Script :<br/>verdict par story"]
```

*Figure 2 — Une story passe un contrôle mécanique, puis quatre relecteurs en parallèle ; un
script, pas un modèle, calcule le verdict.*

1. **Des scripts contrôlent ce qui se mesure.** Couverture de chaque FR, graphe sans cycle,
   structure de la story (persona, énoncé, au moins 3 exemples, 3 à 5 critères), anti-patterns
   visibles (« En tant que développeur… », « implémenter X », données génériques).
2. **Quatre relecteurs indépendants** jugent chaque story, chacun sous un seul angle, en lecture
   seule, dans son propre contexte, sans voir l'avis des autres. Aucun n'a écrit la story.

   | Relecteur | Ce qu'il refuse |
   |---|---|
   | **INVEST** | Une story qui dépend en silence d'une autre, trop grosse, non testable ou sans valeur pour un utilisateur ([Wake, 2003](../reference/citations.mdx#cite-wake-invest-2003)). |
   | **Qualité des critères** | Un critère qu'un expert métier peut lire de deux façons, ou qui dicte l'implémentation (un code HTTP, un nom de classe). Les exemples concrets lèvent ces ambiguïtés ([Adzic, 2011](../reference/citations.mdx#cite-adzic-specification-2011)). |
   | **Cohérence** | Une story qui ne sert pas le thème de son jalon, un ordre de livraison ambigu. |
   | **Definition of Ready** | Un des 8 points de la checklist qui manque ; deux manquants et la story est rejetée : elle est à réécrire, pas à retoucher. |

3. **Un script décide, story par story.** Un relecteur absent ou illisible ne vaut jamais
   approbation. Une story faible ne retient pas les autres stories de son épic. Après 3
   tentatives, la main revient à vous.

**Rien n'est publié sans vous.** Les agents ne publient jamais : vous cochez la relecture, puis
vous créez les issues, depuis le canvas ou par `/skraft accept`.

## Quand une story est retenue

Une story retenue l'est pour une raison écrite, et skraft vous propose des corrections à
accepter : découper (par règle métier, par parcours, par interface, chemin nominal d'abord),
fusionner, déclarer ou retirer une dépendance, préciser un critère, ajouter des exemples,
reformuler la valeur, différer une NFR, ou prévoir un spike. Elle peut aussi attendre vos
réponses à ses questions ouvertes. Seules les stories touchées sont réécrites et relues.

![Revue de la story EP-001-S05 « Attribuer un rôle applicatif », retenue : énoncé, barre de repères, bouton Répondre 2, trois raisons de la retenue, Indépendante qui attend EP-001-S01 et EP-001-S02, Négociable conforme](/img/screenshots/fr/backlog-canvas-review-reasons.png)

*Figure 3 — Une story retenue d'un vrai run : les raisons, puis INVEST lettre par lettre, chacune
avec ce qui a été trouvé ([dépôt de démonstration](https://github.com/SebastienDegodez/skraft-demo-event-storming)).*

## Les compromis à connaître

- **Le PRD n'est jamais réécrit.** S'il est flou, skraft vous le signale par une question ; la
  correction se fait à la source.
- **Deux arrêts obligatoires** (épics, puis stories) : un backlog publié par erreur coûte plus à
  nettoyer qu'une pause.
- **Au plus 25 stories publiées par épic.** Au-delà, skraft vous demande comment découper
  l'épic.
- **Une story renommée par un nouveau découpage est recréée** : ne redécoupez que les épics pas
  encore publiées.

## Sources

- [Adzic, G. *Specification by Example*, 2011.](../reference/citations.mdx#cite-adzic-specification-2011)
- [Hunt, A. & Thomas, D. *The Pragmatic Programmer*, 20th anniversary ed., 2019.](../reference/citations.mdx#cite-hunt-pragmatic-2019)
- [Wake, B. *INVEST in Good Stories, and SMART Tasks*, 2003.](../reference/citations.mdx#cite-wake-invest-2003)

## Voir aussi <!-- #see-also -->

- [Transformer un PRD en backlog](../how-to/prd-to-backlog.md) — le pas à pas, au terminal ou depuis une issue.
- [Le backlog : de l'idée à la story prête](./backlog.md) — la place de `skraft-backlog` dans SKRAFT.
- [Canvas skraft backlog](../reference/backlog-canvas.md) — chaque onglet, compteur et statut.
- [Gates : DISCUSS](../reference/gates.md#discuss) — les critères exacts des quatre relecteurs.
