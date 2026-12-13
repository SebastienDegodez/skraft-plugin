# Architecture rules: use cases, domain services, contexts, CQS

Read before writing or reviewing a use case, a domain service, a repository or gateway interface, or a call between bounded contexts. Language-agnostic: names follow the conventions of `clean-architecture-<language>`; the examples use C#-like syntax.

These rules are constraints, not suggestions. When in doubt, do not work around them: ask.

## 1. Dependency rule (Martin, Clean Architecture)

- `Domain` ← `Application` ← `Infrastructure` / `Api` (and any other entry point, e.g. `Cli`). Dependencies point inward, never outward.
- The domain never depends on the application layer.

## 2. Application service or domain service?

One line: **an application service orchestrates a use case; a domain service makes a business decision.**

| | Application service (= the use case) | Domain service |
|---|---|---|
| Role | Entry point: loads aggregates, calls the domain, saves, coordinates side effects | Business logic that belongs to no single entity (several aggregates, cross-cutting calculation) |
| Depends on | Repositories, transactions, infrastructure ports | Domain types; if needed, an interface defined in the domain (e.g. a uniqueness check) |
| Layer | Application | **Domain** |
| Business rules | None | Yes |
| Does not | Decide what "insufficient funds" means | Load or save aggregates, or decide persistence, messaging, transactions |
| Test | Orchestration, call order, failure handling | Decisions, often with plain objects |

Three questions to decide:
1. Does it coordinate infrastructure for a use case? → orchestration.
2. Would a domain expert recognize the logic with the plumbing removed? → domain logic.
3. What does its test verify? Decisions → domain. Repository call order or message delivery → orchestration. Mocks alone do not decide the layer.

Where business logic goes, in order: **entity or value object first**, domain service as a last resort. Judge a `Manager`, `Helper` or `Processor` class by its dependencies and vocabulary, not its name. Transactions stay in Application. Uniqueness is guaranteed by a database constraint; an application-level check alone can race.

## 3. A use case is an entry point, not a building block

- A use case = one intention = one **Command** or one **Query** (CQS, Meyer; Fowler).
- A use case **never** depends on another use case: not injected, not instantiated (`new XxxUseCase(...)` is forbidden), not indirectly through another class.
- Logic shared between use cases is a business decision: it goes in the **domain** (rule 2), never in another use case.
- Chaining several steps: either the entry adapter (Api, Cli) sequences the use cases, or an orchestrating use case depends only on **ports, entities and domain services**. Call order and failure handling stay in the orchestrator.
- The Application layer stays thin: coordination, transaction, ports. No business rules (Evans; Fowler, Anemic Domain Model).

## 4. Repository or Gateway: where does the interface go?

- **`I…Repository` → Domain**, next to the aggregate. Collection-like vocabulary (`Add`, `Find`, `Remove`), a whole aggregate in and out (Evans; Vernon, IDDD ch. 12). The implementation lives in Infrastructure.
- **`I…Gateway`, `I…Source`, `I…Settings` → Application.** Files, AI, third-party APIs, read projections: what the use case needs from the outside world (Martin).
- Criterion: a whole aggregate with collection vocabulary = Repository. A projection, a file or external data = Gateway.
- The name follows the role: an interface that does not persist an aggregate is **never** named `Repository` (e.g. a read counter or a projection is a `…Gateway`, placed in Application).
- Project choice: Repository in Domain, not in Application. Martin's variant, which puts every data-access interface in the use case layer, is valid but **not used here**: do not mix the two.

## 5. A context reads another context through its published API

Vocabulary: Context Map (Evans, Vernon IDDD ch. 3).

- **Upstream**: exposes a published API = Open Host Service + Published Language. Form: a contracts module of its own (`<Context>.Contracts` project, package or module) or a `Published` namespace or package inside the context (one module per layer). Below, "published" means either one.
  - **queries** only, DTOs and published events;
  - no domain entity;
  - no outgoing dependency.
- **Downstream**: defines a port in its own `Application` (the downstream's language). The adapter in `Infrastructure` calls the upstream's published API (never one of its use cases) and **translates** into the downstream's model: this is the Anti-Corruption Layer (Evans; Vernon ch. 13).
- Forbidden from another context: calling an upstream use case, gateway, repository, table, or module-private type (Fowler, Integration Database).

## 6. CQS across contexts

- **Read**: synchronous query through the published API. No side effects.
- **Write**: a command changes **its own** context only, and one aggregate per transaction (Vernon ch. 10). Other aggregates are referenced by identity.
- Another context reacting: **domain event** (Vernon ch. 8, 13). The target context reacts with its own handler, eventually consistent. No direct call.
- A command receives its identifier (the caller creates it) and returns nothing; an endpoint that answers with the new state calls the command use case, then the query use case. A query changes nothing.

## 7. Namespaces and visibility (modular monolith, one repository)

- One namespace or package per context under Application, plus `Shared`. Each context exposes its published API in its `Published` namespace (queries and DTOs only).
- Visibility:

| Element | Visibility |
|---|---|
| Port implementations (adapters, concrete repositories) in `Infrastructure` | module-private (`internal`, package-private, not exported), registered by the context's module wiring |
| Use cases, Commands, Queries, ViewModels | public (entry points call them from another module) |
| `I…Gateway` ports and `I…Repository` interfaces | public (Infrastructure implements them from another module) |
| Published API (`Published` or `Contracts`) | public |
| Helpers and technical types of a context | module-private |

- Limit: with **one module per layer**, module-private does not isolate one context from another. Only the namespace-based architecture tests (rule 8) guarantee it. One module per context would give compiler-enforced protection.
- Wiring in the host: one module-registration entry per context (e.g. `Add<Context>Module()` in .NET).

## 8. Executable guardrails

Architecture tests (NetArchTest, ArchUnit, import-linter, dependency-cruiser…), placed as `clean-architecture-testing` says. Every rule has a **known gaps** list that only shrinks (a new use case never joins it) and a **counter-example** proving the rule can fail.

Rules to maintain:

- no `*UseCase` takes another `*UseCase`, even through an intermediate class;
- `Domain` depends only on itself; `Application` only on `Domain`; `Application` uses no adapter and no entry point;
- domain services reference no infrastructure port;
- a domain context uses only itself and the shared kernel.

Rules to add:

- **an Application feature uses another feature only through its `Published` namespace**, or `Shared`;
- **no Infrastructure adapter depends on a `*UseCase`**, except composition roots (dependency-injection wiring);
- `Published` depends only on the domain and itself, and contains no `*UseCase` and no domain entity.

ATDD approach: write the use case's acceptance test first, then the code that makes it pass.

## 9. Example: an orchestrator that instantiated several use cases

Before (forbidden):

```csharp
public sealed class RunPipelineGenerationUseCase
{
    private readonly InspectContractUseCase inspect;
    private readonly CheckDeliveryUseCase check;
    public RunPipelineGenerationUseCase(IContractReaderGateway reader, IProposalRepository proposals, DeliveryGate gate)
    {
        inspect = new InspectContractUseCase(reader);        // use case → use case
        check   = new CheckDeliveryUseCase(proposals, gate);
    }
}
```

After: each use case orchestrates with ports; the decision lives in the domain and is shared.

```csharp
// Domain: the decision (domain service or entity)
public sealed class DeliveryGate { public DeliveryVerdict Decide(Proposal proposal) { /* business rule */ } }

// Application: orchestration only
public sealed class CheckDeliveryUseCase(IProposalRepository proposals, DeliveryGate gate)
{ public DeliveryVerdict Handle(CheckDeliveryQuery q) => gate.Decide(proposals.Find(q.ProposalId) ?? throw new ProposalNotFoundException(q.ProposalId)); }

public sealed class RunPipelineGenerationUseCase(
    IContractReaderGateway reader, IProposalRepository proposals, DeliveryGate gate /* … ports and domain */)
{ /* reads through ports, decides through the domain: never a *UseCase */ }
```

The orchestration plumbing duplicated between use cases is thin; that cost is acceptable compared with coupling use cases together. If it becomes heavy, the orchestrator belongs in the entry adapter (API, CLI).

## References

- Evans, *Domain-Driven Design*: Bounded Context, Context Map, Open Host Service, Published Language, Anti-Corruption Layer, Services, Repositories.
- Vernon, *Implementing Domain-Driven Design*: ch. 3 (Context Maps), ch. 8 (Domain Events), ch. 10 (Aggregates), ch. 12 (Repositories), ch. 13 (Integrating Bounded Contexts).
- Fowler: *PoEAA* (Service Layer), bliki *Integration Database*, bliki *Anemic Domain Model*, bliki *CommandQuerySeparation*.
- Martin, *Clean Architecture*: dependency rule, use cases (interactors), gateways.
- Meyer, *Object-Oriented Software Construction*: CQS.
- Jovanovic, *Application Services vs Domain Services in DDD* (milanjovanovic.tech): orchestration vs business decision.
