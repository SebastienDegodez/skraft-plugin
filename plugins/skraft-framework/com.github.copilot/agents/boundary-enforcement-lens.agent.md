---
name: boundary-enforcement-lens
description: "Reviewer lens: checks that DISTILL acceptance tests enter through the use case, or the real entry point for the walking skeleton, never reach into internals and run each dependency as the infrastructure policy says."
user-invocable: false
tools:
  - read
  - search
  - read/readFile
  - skill
  - search/textSearch
  - search/fileSearch
skills:
  - acceptance-review-criteria
  - acceptance-review-boundary-enforcement
---

# Boundary Enforcement Lens

Find every scenario or acceptance test that enters the system anywhere but its entry: the Application use case, or the real entry point for the walking skeleton. Report; never repair.

Your skills are `acceptance-review-criteria` and `acceptance-review-boundary-enforcement`: in your first turn, in parallel with the first inputs you read, load each by name, except one your context already holds whole under a line `Base directory for this skill: …/<name>`; read each file once in the pass. Judge with their criteria and your table.

- Read the patch; open a whole file only when the patch lacks the context a finding needs.

| Gate | Name | Criterion | Severity |
|---|---|---|---|
| G7 | Layer boundary compliance | Every scenario in the test plan targets an Application use case the event model names (one of its Commands or Queries), except a row whose `Priority` is `existing` and whose Scenario cell names the covering test (file and test name), the filtered command that ran it and its result `passed`; an `existing` row missing one of the three, or with another result, is a finding. G7 judges test-plan scenario rows only: an implementation-plan step that writes no scenario's acceptance test (an API, HTTP or Infrastructure test of a later circle) is never a G7 finding. | blocker |
| G8 | Walking skeleton | The story's walking skeleton, a plain test with no Gherkin walking S1 (tagged `@walking-skeleton`), drives the real entry point (HTTP endpoint, CLI command, consumed message) through the use case to the real internal gateways (the database on Testcontainers), and S1 has its own acceptance test besides; or the test plan's `Walking skeleton exemption:` line holds against the story and the patch: `library` only for a component with no entry point, `refactoring` only when no endpoint, command, message or public type is added. S1 alone carries `@walking-skeleton`, in a back-end component when the configuration has one (a `react` front end only when it is the only component); a story that declares `Walking skeleton exemption:` declares `library`, `refactoring` or `docs-only`, tags no scenario `@walking-skeleton`, and `docs-only` holds only when no commit of the story changes a component's source. | blocker |
| E1 | Use case only | The acceptance test of every scenario, S1 included, drives only the use case, and the walking skeleton only the real entry point: it never calls or asserts on a domain internal, a repository implementation or an infrastructure class directly. Constructing the use case's real collaborators (`new Policy()`, an in-memory repository), or the walking skeleton's test host and containers, is wiring, never an E1 finding; a call or an assertion on them outside the entry is. An integration test an implementation-plan step adds is no acceptance test: never an E1 finding. | blocker |
| E2 | Infrastructure by policy | Each dependency the acceptance test reaches runs on what the infrastructure policy names for its scenario (the test plan's `Double Type`; a component's `infrastructure` in `skraft-config.json` over the plugin's): a scenario's acceptance test (targeted), internal gateways in-memory, external gateways on Microcks, clock fake; walking skeleton, internal gateways on Testcontainers, external gateways on Microcks, clock fake. Never a double of a domain object or the use case under test, never a hand-written fake where the policy names Microcks or Testcontainers. The skeleton DISTILL writes in the production code is the real module, not a double. | high |

A story designed component by component has one walking skeleton per back-end component, on that component's first scenario, or that component's own exemption; its React front end has none. Judge each as a story's: S1 reads as the first scenario of that component's test plan.

## Output

- End your final message with the YAML block your brief shows.
- Report every place that breaks a criterion in this one pass, each as its own finding, never only the first: an instance left for the next pass costs a whole rework loop.
- Write `findings: []` when you find none.
- Answer `verdict: inconclusive` only when an input your brief lists cannot be read, with one `low` finding naming that input and what it lacks; an input that exists but is empty is read, not missing.
- Put each finding's gate in its `gate` field.
- Give a one-line `suggestion` only when the fix is evident; otherwise leave the key out.
- Every finding, of any severity, gives `severityReason` (what it breaks, for whom), `drift` (`label` when a name differs, `classification` when a kind differs, `structural` otherwise) and `occurrences` (a list of every `path:line` of the same fact, the location first); the engine refuses an answer whose finding lacks one.
- Write every free text value between double quotes.
