---
title: "For product owners"
description: "What skraft-backlog does with a PRD, the decisions it leaves to you, the questions it asks and why its stories hold up: four independent reviewers and scripts."
persona: product-owner
---

# For product owners

> skraft cuts your PRD into epics, then into stories ready to build; it never decides for you:
> every slicing choice is put to you, with a recommendation and its consequences.

## Who leads the slicing

**Recommended profile: the product owner, with the Scrum Master.**

| Role | What they bring to the slicing |
|---|---|
| **Product owner** (decides) | Owns value and order: answers the framing questions, approves the epics, then the stories, and alone publishes. |
| **Scrum Master** (facilitates) | Keeps the pace (one epic per session), brings up the dependencies the team knows and checks that the stories fit in a sprint. |
| Tech lead (consulted) | Confirms the architecture constraints skraft read in the context given beside the PRD. |

The product owner can slice alone: every question has a recommended answer. The Scrum Master
becomes valuable as soon as the PRD spans more than one epic, when order and cross-team
dependencies matter.

## What you get

From a PRD (written by skraft, Microsoft HVE, BMad or by hand), and without ever rewriting it:

- **epics**, each with an outcome ("for whom, what changes"), 2 to 5 done checks including
  production delivery, and the list of requirements it covers;
- **stories** in the order they are built, each with a specific persona, at least three concrete
  domain examples, 3 to 5 acceptance criteria, a size, a MoSCoW priority and its real
  dependencies;
- **milestones** taken from the PRD's lots or MVP;
- GitHub **issues** (sub-issues, blocked-by links, milestones) or Azure Boards cards, created
  with no duplicate when you run again.

Every functional requirement (FR) of the PRD ends up in a story or in the "deferred" list with
the PRD's reason: a script checks it, nothing gets lost.

## Your path, in four decisions

```mermaid
flowchart LR
  PRD["PRD<br/>+ context"] --> Q["1. Framing<br/>questions"]
  Q --> E["2. Epics<br/>to approve"]
  E --> S["3. Stories<br/>of one epic"]
  S --> R{"4 independent<br/>reviewers"}
  R -- "held" --> C["fix or<br/>answer"]
  C --> S
  R -- "ready" --> P["4. Publish<br/>(you alone)"]
  P -- "next epic" --> S
```

*Figure 1 — The four moments where the slicing waits for a person. Between them, agents and
scripts work alone.*

The path runs in the terminal (Copilot CLI and the *skraft backlog* canvas) or straight from a
GitHub issue: you answer in a comment, then `/skraft accept`. Step by step:
[Turn a PRD into a backlog](../how-to/prd-to-backlog.md).

## The questions you will be asked

Before the first cut, skraft reads the PRD and asks you the questions it raises. Each has options
and a recommendation ★; an unanswered question takes its recommendation, and the slicing says so.

| Question | When | Options (★ recommended) | What it changes |
|---|---|---|---|
| **Where do the epics come from?** | The PRD proposes none | ★ The epics of the HVE plan when there is one · ★ a single epic (small PRD, 12 FRs or fewer) · ★ one epic per capability delivered and deployed together (large PRD) · one epic per bounded context | + each epic is demonstrated and deployed alone. − an epic may touch several bounded contexts, hence ordered stories on the same code. |
| **The PRD's epics or recomputed ones?** | The PRD proposes epics (`EP-…`, `FEAT-…`) | No question: the PRD's epics are kept | Each merge, split or moved FR is one **Decisions** line saying why. You challenge it when you approve the epics. |
| **Where do the non-functional requirements go?** | The PRD has NFRs | ★ In the stories they constrain · a dedicated story at the end of the epic · deferred after the MVP | An NFR no story carries is never checked. In the story, it becomes a tested acceptance criterion; at the end of the epic, it risks being found late. |
| **How to cut into milestones?** | Always | ★ One milestone per lot or phase of the PRD (or the PRD's MVP, then the rest) · a single MVP milestone · one milestone per demonstrable journey | Sets what goes into the first release. |
| **How to slice these channels?** | An epic names two external systems or more (e-mail, SMS, Slack, SSO…) | ★ One story per channel, the first is the tracer · one channel in the MVP, the others later · all in one story | A story integrating several systems soon exceeds one day. |
| **Keep a dense epic whole?** | An epic carries more than 12 requirements | ★ One epic, the smallest stories that keep a value · two epics by journey | Past 12 stories an epic is hard to follow. |
| **Slice a draft PRD?** | The PRD's status is `draft` | ★ Slice, every story notes that the PRD is not approved · wait · slice without reservation | Risk: requirements change or are renumbered, the slicing must be redone. |
| **An id named but never defined?** | The PRD names an `FR-…` it never defines | ★ Ignore it (reference or typo) · stop, the PRD is completed at its source | skraft never rewrites the PRD. |
| **Does the context impose a cut?** | You gave a document, an architecture image or notes | ★ Follow it, the document has the last word · depart from it | An imposed cut is followed even when skraft judges it worse; it then shows you its risks, and offers to make it the team's rule for the next PRDs. |

The slicer adds up to 5 questions only a reader of the PRD sees: the MVP scope, the tracer of an
epic, an ambiguous order, one capability or several.

## How the slicing is done

**Epics first, then stories, one epic at a time.** You approve the epic map once, then each epic
is cut into stories by an agent that starts with a fresh context. A large PRD therefore never
saturates an agent's memory, and you can re-slice an epic when the team has learned something,
without touching the epics already published.

**The first story of each epic is its *tracer bullet***: the thinnest path through every layer the
epic touches, demonstrable when done
([Hunt & Thomas, 2019](../reference/citations.mdx#cite-hunt-pragmatic-2019)). You see early that
the epic holds; the most uncertain story comes next.

**Size aims at one day.** Effort counts the time of one developer assisted by AI: 1 ≈ 2 h
(reserved for the tracer or a human setup step), 2 ≈ ½ day, 3 ≈ 1 day. Beyond that, skraft warns
and proposes a split. Never below half a day: no story per business rule, no technical task.

**Dependencies are real.** A story waits on another only when it needs its data, a decision or
its code; never "to be safe", never on a later milestone. A script refuses a cycle.

## Why it holds up

A story is not ready because its author says so. Three lines of defence, none of which depends
on the model that wrote it:

```mermaid
flowchart LR
  W["story-writer<br/>(one per story)"] --> D["Script:<br/>Definition of Ready"]
  D --> L1["INVEST"]
  D --> L2["Criteria quality"]
  D --> L3["Coherence"]
  D --> L4["Definition of Ready"]
  L1 & L2 & L3 & L4 --> V["Script:<br/>verdict per story"]
```

*Figure 2 — A story passes a mechanical check, then four reviewers in parallel; a script, not a
model, computes the verdict.*

1. **Scripts check what can be measured.** Coverage of every FR, a graph with no cycle, the
   story's structure (persona, statement, at least 3 examples, 3 to 5 criteria), visible
   anti-patterns ("As a developer…", "implement X", generic data).
2. **Four independent reviewers** judge each story, each from one angle only, read-only, in its
   own context, without seeing the others' opinion. None wrote the story.

   | Reviewer | What it refuses |
   |---|---|
   | **INVEST** | A story that silently depends on another, too big, untestable or with no value for a user ([Wake, 2003](../reference/citations.mdx#cite-wake-invest-2003)). |
   | **Criteria quality** | A criterion a domain expert could read two ways, or that dictates the implementation (an HTTP code, a class name). Concrete examples remove those ambiguities ([Adzic, 2011](../reference/citations.mdx#cite-adzic-specification-2011)). |
   | **Coherence** | A story that does not serve its milestone's theme, an ambiguous delivery order. |
   | **Definition of Ready** | One of the 8 checklist items missing; two missing and the story is rejected: it is to be rewritten, not touched up. |

3. **A script decides, story by story.** A missing or unreadable reviewer never counts as
   approval. A weak story does not hold back the other stories of its epic. After 3 attempts,
   control comes back to you.

**Nothing is published without you.** Agents never publish: you tick the review, then you create
the issues, from the canvas or with `/skraft accept`.

## When a story is held back

A held story is held for a written reason, and skraft offers corrections to accept: split it (by
business rule, by workflow, by interface, happy path first), merge it, declare or remove a
dependency, clarify a criterion, add examples, reframe the value, defer an NFR, or plan a spike.
It may also wait on your answers to its open questions. Only the stories touched are rewritten
and reviewed.

![Review of story EP-001-S05 "Attribuer un rôle applicatif", retenue: statement, tick bar, button Répondre 2, three reasons for the hold, Indépendante waiting on EP-001-S01 and EP-001-S02, Négociable passing](/img/screenshots/fr/backlog-canvas-review-reasons.png)

*Figure 3 — A held story of a real run: the reasons, then INVEST letter by letter, each with
what was found; the demo PRD is written in French, so the canvas reads in French
([demo repository](https://github.com/SebastienDegodez/skraft-demo-event-storming)).*

## Trade-offs to know

- **The PRD is never rewritten.** When it is unclear, skraft tells you through a question; the
  fix happens at the source.
- **Two mandatory stops** (epics, then stories): a backlog published by mistake costs more to
  clean up than a pause.
- **At most 25 stories published per epic.** Past that, skraft asks you how to split the epic.
- **A story a new slicing renames is created again**: re-slice only the epics not yet published.

## Sources

- [Adzic, G. *Specification by Example*, 2011.](../reference/citations.mdx#cite-adzic-specification-2011)
- [Hunt, A. & Thomas, D. *The Pragmatic Programmer*, 20th anniversary ed., 2019.](../reference/citations.mdx#cite-hunt-pragmatic-2019)
- [Wake, B. *INVEST in Good Stories, and SMART Tasks*, 2003.](../reference/citations.mdx#cite-wake-invest-2003)

## See also <!-- #see-also -->

- [Turn a PRD into a backlog](../how-to/prd-to-backlog.md) — step by step, in the terminal or from an issue.
- [The backlog: from idea to ready story](./backlog.md) — where `skraft-backlog` sits in SKRAFT.
- [Backlog canvas](../reference/backlog-canvas.md) — every tab, counter and status.
- [Gates: DISCUSS](../reference/gates.md#discuss) — the four reviewers' exact criteria.
