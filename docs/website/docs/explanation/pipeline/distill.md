---
title: "DISTILL"
description: "Why DISTILL writes the contract before the code: business scenarios, and the acceptance test of every one failing for the right reason, read by a human."
persona: software-engineer
phase: distill
---

# DISTILL

Write the contract before the code: DISTILL turns DESIGN's decisions into scenarios the
business can read and, for every one of them, an acceptance test that fails.

## Why this phase exists

An acceptance criterion in prose gets interpreted; an executable scenario does not. DISTILL turns
the expected behaviour into a **contract** between the business and the code: *Given / When /
Then* scenarios written in the story's vocabulary, and a test plan that places each behaviour at
the right level of the architecture. This is specification by example
([Adzic, 2011](../../reference/citations.mdx#cite-adzic-specification-2011)) carried all the way to the test.

The `acceptance-designer` that writes this contract does not write the implementation. By
separating the two, SKRAFT keeps one agent from fitting the test to its own code.

:::info[☕ Running example — Starbucks *(illustrative)*]

The ADR and the event model enter. DISTILL writes every scenario of the story, in the order
DELIVER will build them. S1, the one the walking skeleton walks: "Given a cart with a latte / When
payment is approved / Then a receipt is issued and loyalty points are credited". S2: "an
unavailable drink cannot be added to the cart". In one commit it writes the failing walking
skeleton, from the ordering endpoint to the real database, and the failing acceptance test of S1
and of S2 through the use case; its implementation plan puts them in two groups, one per rule.
:::

## A red that proves something

In one pass DISTILL writes the scenarios, the test plan, the implementation plan, the
[walking skeleton](../deep-dive/walking-skeleton.md) and the acceptance test of every scenario,
and commits those tests **failing**, in one `test` commit whose message the brief gives
(`test(<story>): acceptance tests S1–S<n>`). An acceptance test written in code has a name
starting with its scenario's number (`S2_…`, `test_s2_…`); a title of the `.feature` never holds it.
Where the runner names its tests after the titles, as Cucumber does, the scenario's `@AC-2` tag
finds it. The designer runs the tests once with the component's test
command, reads that each fails on an **assertion**, and sends that run's output to the log the
brief names. The engine runs no test: it checks the commit's place and content in the history, and
the DISTILL review reads the tests, the skeleton and that log. This is the outer loop of
outside-in TDD: start with a test that describes what the system must do, seen from the outside
([Freeman & Pryce, 2009](../../reference/citations.mdx#cite-freeman-goos-2009)).

The failure still has to mean something. A test that fails because a module does not exist
proves nothing: it would fail for a wrong story too, before any assertion runs, so the review
sends it back. DISTILL therefore also writes the **skeleton** the test calls — the use cases the
event model names, each returning the empty value of its type, with no behaviour; for the walking
skeleton, every class of the chain it crosses (entry point, use case, ports, adapters, wiring),
reusing what exists — so the test fails on an **assertion**. Replacing the missing module with a test double is refused:
the skeleton is the real module, which DELIVER will fill in. A test that errors, is skipped,
passes without being a proven guard or never finishes is refused the same way.

### Guards: a test that already passes <!-- #guards -->

Some scenarios say that nothing happens: "the team turned nothing off, so the proposal mentions no
technique". Today's code already does that, so their test passes before any line is written. It is
still needed: without it, code that always shows the message would pass. Such a test is a **guard**,
and it is seen failing another way:

| When | What the agent does | What must happen |
| --- | --- | --- |
| before the code (DISTILL) | names the red scenario whose code could break the guard, breaks the production code by hand, runs the guard, restores the code | the guard fails on its assertion |
| after the code (DELIVER) | takes out the condition the guard protects, runs the guard, puts the condition back | the guard fails again; if every test stays green, the condition is deleted |

The test plan lists each guard under `## Guards`, with the log of its run. The DISTILL review (T3)
reads that log, and the DELIVER review (G7) the one made after the code. The change that breaks the
code is never committed. The engine runs none of this: it hands the reviews the traced runs. S1 and
the walking skeleton are never guards, and a story made only of guards stops, blocked.

The machine can also be the one at fault. When no container runtime answers, the tests that need
Docker or Podman cannot run: the designer stops, blocked, asking for one to be started. The step is
neither skipped nor run against a double instead.

## Every scenario at once, worked by group

The test plan lists the scenarios in a `## Scenarios` table, S1 to SN, in the order DELIVER builds
them, each in the one component where its test lives. The engine only reads that table: it refuses it when it cannot (no table, rows not numbered S1, S2… in order, a row with no title or no component of the configuration), and leaves the rest to the lenses. S1, tagged `@walking-skeleton`, is the
scenario the walking skeleton walks: a plain test, with no Gherkin, that crosses a back-end
component from its real entry point to a real database and asserts the wiring only. S1 keeps its
own acceptance test, the binding of its Gherkin, through the use case like every scenario. A story
with no new entry point — a library, a refactoring, documents only — declares that exemption under
the table instead; it loses the walking skeleton, never an acceptance test.

The implementation plan groups the scenarios by the rule they pin down, in a
`| Group | Scenarios | … |` table: consecutive scenarios that enter through the same use case and
state one rule or its edge cases form one group, S1 in the first. The table gives DELIVER its order of work: it makes every group pass in
one pass and commits one green for the whole story. A plan with no such table works one scenario per group.

Writing every test first costs one run of the suite instead of one per scenario, and the review
and the human read the whole contract at once. A test of a group not delivered yet stays red
until the green: the engineer commits nothing before every acceptance test passes. The DISTILL review and the human read that red once; DELIVER's
review reads the greens.

The brief also tells DISTILL what each component's tests run their dependencies on, in every
scenario's acceptance test (targeted, S1's included) and in the walking skeleton: the entry point in process or for real, internal
gateways in memory or in Testcontainers, external gateways on Microcks, the clock faked. That
[infrastructure policy](../../reference/skraft-config.md#infrastructure) comes from the plugin's
defaults per stack, which a team overrides per component in `skraft-config.json`. Why Microcks:
[Mocking with Microcks](../deep-dive/mocking-microcks.md).

## Several components, several designers

A story that touches a front end and two back ends has three places to specify, and one agent
holding all three mixes them up. When the architecture brief gives the criteria to several
components, DISTILL starts one acceptance designer per component, one after the other. Each reads
the same merged contract, writes in its own component only and commits its own red; for the others
it has their contract, never their code.

```mermaid
flowchart LR
  B[Merged brief and contracts] --> O[orders: red] --> I[billing: red] --> W[shop-web: red] --> R[one review] --> H[a human reads once]
```

A criterion two components share gets one scenario in each, limited to what that component shows.
The story keeps one numbering. Each back end has its own walking skeleton, through its real entry
point, and, when it sets `"contractTesting": true`, the
[contract test](../deep-dive/contract-testing.md) DELIVER writes: two back ends, two walking
skeletons, each with its own Microcks, on the same shared contracts. The review and the human still read the
story once, whole. Details:
[One designer per component](../../reference/phases.md#distill-by-component).

## A human reads the scenarios

Before DELIVER builds anything, the run asks a human the `scenario-review` question: here are the
scenarios in order, S1 marked as the one the walking skeleton walks, the groups DELIVER builds them
in, the exemption the story declares if any, and the commit of the failing tests.
`APPROVED` lets DELIVER build them, working the groups in that order; `REVISE` sends DISTILL back with the
corrections, which the human may also make in the `.feature` or the tests first. Under Copilot,
as for the ratification of an ADR, only the host's dialog records the answer.

This is the cheapest point to correct the contract: every test that follows is written from it,
and a scenario missing now is a slice DELIVER cannot build later.

## Scenarios kept in the repository

DISTILL writes its scenarios beside their acceptance tests, in the feature's folder of the
component's unit-test place, where its stack's runner reads them, on the story's branch: the pull
request shows them, and the next runs read them. Each scenario's acceptance test is the binding of
these files; it carries their values verbatim, and the `testability` lens checks it (T2).

Every component describes its behaviour that way: no key in `skraft-config.json` names the
folders or turns the scenarios off. They are never written under `docs/`.

## What is not a scenario

A purely technical input case — a value of the wrong type, `NaN`, `null`, a number written as
text — has no unambiguous business wording. It never becomes a scenario: the test plan files it
as an inner-loop unit test, citing the DESIGN decision that refuses it. The scenarios stay
readable by the business, and the technical cases stay tested.

## Four views on the contract

Four lenses review the pass, once: **coverage** (each criterion has its own scenario, none merged, none orphan, with its edge
cases: G1), **business alignment** (no implementation detail in a step), **testability** (each step
can be implemented, the reds are the right ones, the tests hold the walking skeleton and the
acceptance test of every scenario, and the Gherkin is well formed: T4), and **boundaries** (the walking skeleton walks S1 from the real entry
point, each acceptance test drives only the use case). The lenses judge the criteria, the form of the Gherkin, the walking-skeleton tag and any exemption; the engine computes the verdict; a
`NEEDS_REWORK` sends the acceptance-designer back with the findings that stand. Each lens loads the skill of its
own gates (`acceptance-review-coverage`, `-business-alignment`, `-testability`,
`-boundary-enforcement`). The acceptance-designer's brief gives the paths of all four: it checks
its outputs against every gate before it writes its result.

## Sources

- [Adzic, G. *Specification by Example*, 2011.](../../reference/citations.mdx#cite-adzic-specification-2011)
- [Freeman, S. & Pryce, N. *Growing Object-Oriented Software, Guided by Tests*, 2009.](../../reference/citations.mdx#cite-freeman-goos-2009)

## See also <!-- #see-also -->

- [Reference: DISTILL](../../reference/phases.md#distill) — outputs, write scope, commits.
- [Reference: DISTILL review criteria](../../reference/gates.md#distill).
- [Reference: durable documentation](../../reference/run-journal.md#durable-docs).
- [Walking Skeleton](../deep-dive/walking-skeleton.md) and
  [Outside-In TDD](../deep-dive/outside-in-tdd.md).
- [DELIVER](./deliver.mdx) — the next phase.
