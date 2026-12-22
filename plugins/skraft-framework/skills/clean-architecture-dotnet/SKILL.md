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

- Use cases, domain services, repositories vs gateways and calls between contexts follow `architecture-patterns` (`references/use-cases-and-contexts.md`); read it before writing one.
- A use case is a `sealed` class in Application named `*UseCase`, never `*Service`, in its own folder `Application/<Feature>/<UseCase>/` with its command or query and the view models only it returns. The endpoint injects it directly.
- A port shared by the feature's use cases stays at the feature root. A policy interface an aggregate method receives stays in Domain.
- A constructor takes at most six parameters.
- A command method returns `Task`; the caller creates the new id and passes it in. A query returns a `*ViewModel` record built in Application (never a `*Dto`, never a domain object).
- An interface whose implementation reaches the outside (HTTP API, broker, files, AI provider) ends with `Gateway`; an interface to another context takes no suffix.
- Who may *read* a resource is checked in the use case. Who may *change* it is an aggregate rule: the mutation method takes the caller's id and throws.
- No `ICommandBus` / `IQueryBus` unless all three hold: a pipeline every command or query needs (validation, logging), more than three use cases, and read and write models that differ. With a bus, endpoints go through it and never inject a handler. Never MediatR.
- Every I/O is async end to end (`Task`/`ValueTask`, awaited); never `.Result`, `.Wait()`, `.GetAwaiter().GetResult()` or `async void`. The endpoint passes its `CancellationToken` through the use case to every async call, as the last parameter. In Domain only `I…Repository` interfaces return a `Task` and take a `CancellationToken`; entities, value objects and domain services stay synchronous.
- A domain event is raised by the aggregate and dispatched in process by the use case after the save, never from Domain or a repository; each handler is registered explicitly (no reflection); a failing handler is logged and never undoes the command.
- Infrastructure implementations are `internal`, registered by one `Add<Context>Module()` per context; a published API is a `<Context>.Contracts` project or a `<Root>.<Context>.Published` namespace.

## Domain

- `Domain/<Context>/` keeps at its root the aggregates, their typed ids, `I<Aggregate>Repository` and the policy interfaces an aggregate method receives (each with a remark saying why it stays in Domain). The rest goes to `Entities/`, `ValueObjects/` (records, enums), `Exceptions/` and `Services/`; no folder per aggregate.
- One namespace per context: folders add no namespace segment.
- An aggregate is a `sealed` class created through a static factory over a `private` constructor, and identified by a typed id record (`OrderId`), never a raw `Guid`.
- Name an aggregate after the business term (`Order`), never `OrderAggregate`.
- Data with no rule to protect stays a plain record: no aggregate base class, no domain events.
- Apply Object Calisthenics in Domain: at most two instance fields, no `else`, one level of indentation, first-class collections, wrapped primitives, no abbreviation.

## Guard

The project graph, a framework-free core, exceptions under `Exceptions/`, a use case in its own folder and the `Gateway` suffix are enforced by NetArchTest, placed as `clean-architecture-testing` says: read `references/netarchtest-rules.md` when adding or changing an architecture test. Move files with `git mv` only.

## References

- `references/examples.md`: read before writing a use case, an aggregate or an ownership rule — command and query use case, typed id and factory, read policy vs cancel invariant, event dispatch after the save.
- `references/bus.md`: read only once the three bus conditions hold — handler and bus interfaces, explicit handler registration, endpoints through the bus.
