---
name: clean-architecture-dotnet
description: Use when laying out or extending a .NET / ASP.NET Core solution — which project a class belongs in, which project may reference which, and how an endpoint reaches a use case.
---

# Clean Architecture — .NET / ASP.NET Core

The layer rules are those of `architecture-patterns`. This skill maps them onto .NET projects.

## One project per layer

| Project | Holds | Only `<ProjectReference>` to |
|---|---|---|
| `<Context>.Domain` | aggregates, value objects, domain events | nothing |
| `<Context>.Application` | use cases and the interfaces they call | `<Context>.Domain` |
| `<Context>.Infrastructure` | implementations of those interfaces, DI registration (`AddInfrastructure()`) | `<Context>.Application` |
| `<Context>.Api` | endpoints, `Program.cs` | `<Context>.Infrastructure` |

- Inside each project, one folder per feature (`Application/Loans/BorrowBook/BorrowBookUseCase.cs`, `Infrastructure/Loans/SqlLoanRepository.cs`), never a technical one (`Persistence`, `Repositories`, `Services`). The `DbContext` and `DependencyInjection.cs` stay at the project root. A feature uses no other feature's Application namespace; records two features use move to a `Shared` folder, never a use case.
- Move a type to another folder with `git mv`.
- Use types reached transitively; never add a `<ProjectReference>` to reach them.
- EF Core, ASP.NET Core and `HttpClient` appear only in Infrastructure and Api. Domain uses nothing beyond the BCL.
- Tests live in the test projects `clean-architecture-testing` defines, never in a layer project.
- `node "<skill>/scripts/init-project.mjs" <Context>`, run from the repository root, creates this layout (`<skill>` is this skill's folder).

## Use cases

- A use case is a `sealed` class in Application named `*UseCase`, never `*Service`, in its own folder `Application/<Feature>/<UseCase>/` with its command or query and the view models only it returns. The endpoint injects it directly. Name `*UseCase` only a class an endpoint calls.
- Each use case is independent of every other: it never depends on another use case, directly or indirectly (through a service, a port or an adapter that calls one). Only endpoints call use cases; Infrastructure only registers them. Logic two use cases share goes to the Domain or to an application service that is not a use case. Steps are chained by the endpoint, or by an orchestrating use case that depends only on ports and application services.
- A constructor takes at most six parameters; past that, extract a domain service or a consumer port.
- A command method returns `Task`; the caller creates the new id and passes it in. An endpoint that answers with the new state calls the command use case, then the query use case. A query returns a `*ViewModel` record built in Application (never a `*Dto`, never a domain object), or comes from a read-service interface in Application that Infrastructure implements.
- Application declares an interface only where it calls out (repository, read service, gateway, `ICurrentUser`). A repository interface sits in Domain when it persists an aggregate, in Application otherwise.
- An interface whose adapter reaches the outside (HTTP API, broker, files, AI provider) ends with `Gateway`. An interface to another feature or bounded context is declared by its consumer, in the consumer's feature folder, holds only the methods it calls, and takes no `Gateway` suffix.
- A log that only bounds its size is not an aggregate: its adapter checks the bound under the log's lock.
- Who may *read* a resource is checked in the use case. Who may *change* it is an aggregate rule: the mutation method takes the caller's id and throws.
- A use case orchestrates. Every other `if`/`throw` that protects state belongs in a Domain method.
- No `ICommandBus` / `IQueryBus` unless all three hold: a pipeline every command or query needs (validation, logging), more than three use cases, and read and write models that differ. With a bus, endpoints go through it and never inject a handler.
- A command changes one aggregate of its own context per transaction and references other aggregates by identity.
- A domain event is raised by the aggregate and dispatched by the use case after the save, never from Domain or a repository. Use it for an effect in another aggregate or context that may fail without refusing the command: dispatch in process, register each handler explicitly (no reflection), log a failing handler and never undo the command. Never add MediatR.

## Bounded contexts in one solution

- An upstream context publishes a `<Context>.Contracts` project: queries, DTOs and published events only, no domain entity, no project reference.
- A downstream context declares its own port in its Application, in its own language; its Infrastructure adapter calls the upstream `Contracts` and translates (Anti-Corruption Layer). It never reaches an upstream use case, gateway, repository, table or `internal` type.
- Another context reacts to a command only through a domain event and its own handler.
- Every type of a context is `internal`, except its `Contracts`. The host wires each context through one `Add<Context>Module()` method.

## Domain

- An aggregate is a `sealed` class created through a static factory over a `private` constructor, and identified by a typed id record (`OrderId`), never a raw `Guid`.
- Name an aggregate after the business term (`Order`), never `OrderAggregate`.
- Data with no rule to protect stays a plain record: no aggregate base class, no domain events.
- Apply Object Calisthenics in Domain: at most two instance fields, no `else`, one level of indentation, first-class collections, wrapped primitives, no abbreviation.
- Never rebuild a domain value by reading a view model.

## Guard

The project graph and a framework-free core are enforced by NetArchTest, placed as `clean-architecture-testing` says: read `references/netarchtest-rules.md` when adding or changing an architecture test.

## References

- `references/examples.md`: read before writing a use case, an aggregate or an ownership rule — command and query use case, typed id and factory, read policy vs cancel invariant, event dispatch after the save.
- `references/bus.md`: read only once the three bus conditions hold — handler and bus interfaces, explicit handler registration, endpoints through the bus.
