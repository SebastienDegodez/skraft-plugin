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
| Exceptions under `Exceptions/` | A Domain file `*Exception.cs` is at `<Context>/Exceptions/` |
| Use case in its own folder | A file `*UseCase.cs` is at `<Feature>/<UseCase>/<UseCase>UseCase.cs` |
| `Gateway` suffix | An Application interface implemented by an adapter that depends on `System.Net.Http`, `System.IO.File`, `System.IO.Directory`, `System.IO.FileStream` or `Grpc` ends with `Gateway` |
| A use case takes no use case | No `*UseCase` constructor takes a `*UseCase`, nor a type whose constructor graph reaches one |
| Infrastructure calls no use case | Only `DependencyInjection*` / `Add<Context>Module` in Infrastructure depend on a `*UseCase` |
| Contexts meet through the published API | A feature or context uses another only through its `*.Contracts` / `.Published` or `Shared` |
| The published API stands alone | `*.Contracts` / `.Published` depend only on the domain and themselves, and hold no `*UseCase` and no domain entity |
| A constructor takes at most six parameters | No public constructor in Domain or Application has more than six parameters |

Each assertion reports `result.FailingTypeNames` in its message. Add a rule when a constraint of
SKILL.md can be expressed as a type dependency; never weaken an existing one to make a change pass.
Every rule has a counter-example; its known-gaps list only shrinks, a stale entry fails the build.

## Layout rules

The first two read the source tree, so they take the project's source folder; the third scans the
assemblies.

```csharp
static IEnumerable<string> SourceFiles(string root, string pattern) =>
    Directory.EnumerateFiles(root, pattern, SearchOption.AllDirectories)
        .Select(file => Path.GetRelativePath(root, file).Replace('\\', '/'))
        .Where(file => !file.StartsWith("obj/") && !file.StartsWith("bin/"))
        .Order(StringComparer.Ordinal);

// Domain: <Context>/Exceptions/X.cs
static string[] DomainExceptionsOutsideExceptionsFolder(string domainRoot) =>
    [.. SourceFiles(domainRoot, "*Exception.cs").Where(file => file.Split('/') is not [_, "Exceptions", _])];

// Application: <Feature>/<UseCase>/<UseCase>UseCase.cs
static string[] UseCasesOutsideTheirFolder(string applicationRoot) =>
    [.. SourceFiles(applicationRoot, "*UseCase.cs").Where(file =>
    {
        var parts = file.Split('/');
        return parts.Length < 3 || parts[^2] + "UseCase.cs" != parts[^1];
    })];

static readonly string[] Outside =
    ["System.Net.Http", "System.IO.File", "System.IO.Directory", "System.IO.FileStream", "Grpc"];

// The Application interfaces an adapter that reaches the outside implements, without the suffix.
static string[] OutsidePortsWithoutGatewaySuffix(Assembly adapters, string applicationNamespace) =>
[
    .. Types.InAssembly(adapters).That().AreClasses().And().HaveDependencyOnAny(Outside).GetTypes()
        .SelectMany(adapter => adapter.GetInterfaces())
        .Where(port => port.Namespace?.StartsWith(applicationNamespace, StringComparison.Ordinal) == true
            && !port.Name.EndsWith("Gateway", StringComparison.Ordinal))
        .Select(port => port.FullName!)
        .Distinct()
        .Order(StringComparer.Ordinal),
];

[Fact] public void DomainExceptions_AreInTheExceptionsFolder()
    => Assert.Empty(DomainExceptionsOutsideExceptionsFolder(SourceDirectory("MyApp.Domain")));

[Fact] public void UseCases_AreInAFolderNamedAfterThem()
    => Assert.Empty(UseCasesOutsideTheirFolder(SourceDirectory("MyApp.Application")));

[Fact] public void PortsReachingTheOutside_EndWithGateway()
    => Assert.Empty(OutsidePortsWithoutGatewaySuffix(InfrastructureAssembly, "MyApp.Application"));
```

Run the third on every adapter assembly (Infrastructure, Api). Prove each rule with a counter-example
over fixture files or types that break it.
