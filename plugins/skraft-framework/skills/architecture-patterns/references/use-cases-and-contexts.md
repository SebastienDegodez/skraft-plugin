# Use cases, domain services, contexts, CQS

Read before writing or reviewing a use case, a domain service, a repository or gateway interface, or a call between bounded contexts. Constraints, not suggestions: when in doubt, ask.

## Use cases

- A use case is the application service of one intention, one command or one query: it loads, calls the domain, saves and coordinates side effects. It holds no business rule.
- A use case never depends on another use case: not injected, not instantiated, not reached through another class, interface or its implementation. Only entry points (API, CLI) call use cases.
- Logic two use cases share is a business decision: put it in an entity or value object first, in a domain service last; never in another use case.
- Chain steps in the entry point, or in an orchestrating use case that depends only on Application interfaces, entities and domain services.
- A domain service makes a decision no single entity owns: it lives in Domain, loads and saves nothing, and depends on no Application interface. Judge a `Manager`, `Helper` or `Processor` by its dependencies, not its name.

## Repository or gateway

- A repository takes and returns a whole aggregate with collection vocabulary (`Add`, `Find`, `Remove`); its interface sits in Domain, beside the aggregate.
- Every other data access (projection, counter, file, external API, AI) is a gateway interface in Application, never named `Repository`.
- An interface to another feature or context is declared by its consumer, in its language, with only the methods it calls.
- A log that only bounds its size is not an aggregate: its Infrastructure implementation checks the bound.

## Between contexts

- An upstream context publishes an API (Open Host Service, Published Language), as its own contracts module or a `Published` namespace: queries, DTOs and published events only; no domain entity, no use case, no dependency but its domain.
- The downstream Infrastructure implementation calls that published API and translates into the downstream model (Anti-Corruption Layer); never an upstream use case, gateway, repository, table or private type.
- A command receives its id from the caller and returns nothing; a query changes nothing. An entry point that answers with the new state calls the command, then the query.
- A command changes one aggregate of its own context per transaction and references others by identity.
- Another context reacts only through a domain event and its own handler, eventually consistent.
- Infrastructure implementations and helpers are module-private; use cases, commands, queries, view models, Application interfaces, repository interfaces and the published API are public. One module per layer does not isolate contexts: namespace-based architecture tests do.

## Guardrails

Each rule is an architecture test with a counter-example; its known-gaps list only shrinks.

- No use case depends on another, even through an intermediate class.
- No infrastructure type but the dependency-injection wiring depends on a use case.
- Domain depends only on itself; Application only on Domain; domain services on no Application interface.
- A feature or context uses another only through its published API or `Shared`; a domain context uses only itself and the shared kernel.
- The published API depends only on the domain and itself, and holds no use case and no domain entity.
