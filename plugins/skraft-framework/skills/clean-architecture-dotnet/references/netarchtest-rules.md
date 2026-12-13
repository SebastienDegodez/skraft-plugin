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
| Adapters call no use case | No Infrastructure type but the DI registration (`DependencyInjection*`) depends on a `*UseCase` type |
| Contexts meet only through `Contracts` | A context's types depend on another context only through its `*.Contracts` |
| `Contracts` stand alone | A `*.Contracts` assembly references no other project |
| A constructor takes at most six parameters | No public constructor in Domain or Application has more than six parameters |
| A use case sits in its own folder | The namespace or file path of `XxxUseCase` ends with `Xxx` |
| Outward interfaces end with `Gateway` | An Application interface implemented by an Infrastructure adapter that does I/O ends with `Gateway` |

Each assertion reports `result.FailingTypeNames` in its message. Add a rule when a constraint of
SKILL.md can be expressed as a type dependency; never weaken an existing one to make a change pass.
An exclusion list of a rule (known gaps) only shrinks: never add a type to it, fix the code; a stale
entry fails the build.
