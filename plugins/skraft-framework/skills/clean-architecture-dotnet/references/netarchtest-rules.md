# NetArchTest rules

`templates/IntegrationTest/ArchitectureTests.cs` is the starting class; it lives in the
integration test project `clean-architecture-testing` defines. Load assemblies through the marker
interfaces (`typeof(IDomainMarker).Assembly`, `IApplicationMarker`, `IInfrastructureMarker`,
`IApiMarker`), never through a business type.

| Rule | Assertion |
|---|---|
| Domain is framework-free | Domain types have no dependency on the Application, Infrastructure or Api namespaces, nor on `Microsoft.EntityFrameworkCore`, `Microsoft.AspNetCore`, `System.Net.Http` |
| Application stays inside | No dependency on the Infrastructure or Api namespaces, nor on EF Core or ASP.NET Core |
| Infrastructure ignores Api | No dependency on the Api namespace |
| Domain classes are sealed | Non-abstract Domain classes are `sealed` |
| A use case takes no use case | No `*UseCase` constructor takes a `*UseCase`, nor a type whose constructor graph reaches one |
| Infrastructure calls no use case | Only `DependencyInjection*` / `Add<Context>Module` in Infrastructure depend on a `*UseCase` |
| Contexts meet through the published API | A feature or context uses another only through its `*.Contracts` / `.Published` or `Shared` |
| The published API stands alone | `*.Contracts` / `.Published` depend only on the domain and themselves, and hold no `*UseCase` and no domain entity |
| A constructor takes at most six parameters | No public constructor in Domain or Application has more than six parameters |

Each assertion reports `result.FailingTypeNames` in its message. Add a rule when a constraint of
SKILL.md can be expressed as a type dependency; never weaken an existing one to make a change pass.
Every rule has a counter-example; its known-gaps list only shrinks, a stale entry fails the build.
