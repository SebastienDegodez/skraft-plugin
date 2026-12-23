# Shared Microcks ensemble — .NET

One ensemble per test assembly, for mocks and contract tests alike: starting Microcks per class costs seconds each time. Always the ensemble, even without Kafka, so adding events later changes no test. Fixture already there: add the artifacts to it, and turn a `MicrocksContainer` into the ensemble.

## Versions

None is written here. Look up the latest stable one when you write the test, then pin it.

- `{microcks}`: latest stable Microcks, 1.16.0 minimum, a release every three months. `git ls-remote --tags --sort=-v:refname https://github.com/microcks/microcks` lists them, newest first: skip `-rc`. Native image only, by number: `latest-native` can be older.
- `{kafka}`, `{postgres}`: the version of production, else the latest.
- Packages: latest Microcks, then the other Testcontainers modules at the version it brings. Their own latest can break it: `MissingMethodException`.

```bash
dotnet add package Microcks.Testcontainers
dotnet list package --include-transitive   # version of Testcontainers
dotnet add package Testcontainers.PostgreSql --version {that version}   # same for Testcontainers.Kafka
```

## Fixture

```csharp
// tests/{Sut}.IntegrationTest/MicrocksFixture.cs
using DotNet.Testcontainers.Configurations;   // TestcontainersSettings
using Microcks.Testcontainers;
using Xunit;

[assembly: AssemblyFixture(typeof(MicrocksFixture))]

public sealed class MicrocksFixture : IAsyncLifetime
{
    public MicrocksContainerEnsemble Ensemble { get; private set; } = null!;

    public async ValueTask InitializeAsync()
    {
        // Before `new`, so never build the ensemble in a field: it would not resolve host.testcontainers.internal.
        // Each test exposes its Kestrel port later.
        await TestcontainersSettings.ExposeHostPortsAsync([]);

        Ensemble = new MicrocksContainerEnsemble("quay.io/microcks/microcks-uber:{microcks}-native")
            .WithMainArtifacts("contracts/{api}.yaml")
            .WithSecondaryArtifacts("contracts/{api}.apiexamples.yaml");
        await Ensemble.StartAsync();
    }

    public ValueTask DisposeAsync() => Ensemble.DisposeAsync();
}
```

- A test class receives it: `public class QuoteTests(MicrocksFixture microcks)`.
- xUnit v2 has no assembly fixture: `[CollectionDefinition("Microcks")]` with `ICollectionFixture<MicrocksFixture>`, `[Collection("Microcks")]` on each class, `Task` in place of `ValueTask`, no `TestContext`.
- Paths are read from the test output folder: `<Content Include="contracts\**" CopyToOutputDirectory="PreserveNewest" />`.
- Every API goes in the same two calls: contracts in the first, `.apiexamples` and `.apimetadata` in the second.

## Application and database shared too

One fixture owns them all. `MicrocksFixture` stays, without its `[assembly: …]` line, or two ensembles start. No database: drop its lines. Setting keys: those the service reads.

```csharp
using DotNet.Testcontainers.Configurations;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Testcontainers.PostgreSql;
using Xunit;

[assembly: AssemblyFixture(typeof(SutFixture))]

public sealed class SutFixture : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly PostgreSqlContainer database = new PostgreSqlBuilder("postgres:{postgres}").Build();

    public MicrocksFixture Microcks { get; } = new();

    public int Port { get; private set; }

    public async ValueTask InitializeAsync()
    {
        await Task.WhenAll(Microcks.InitializeAsync().AsTask(), database.StartAsync());

        UseKestrel(0);
        StartServer();
        Port = ClientOptions.BaseAddress.Port;
        await TestcontainersSettings.ExposeHostPortsAsync((ushort)Port);
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseSetting("ConnectionStrings:{Name}", database.GetConnectionString());
        builder.UseSetting("{Downstream}Api:BaseUrl", $"{Microcks.Ensemble.MicrocksContainer.GetRestMockEndpoint("{Downstream+API+Name}", "1.0.0")}");
    }

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        await Microcks.DisposeAsync();
        await database.DisposeAsync();
    }
}
```

In-process tests use `sut.CreateClient()`.

The database keeps its rows, and the contract test writes some too, for the identifiers of the examples, in parallel. A test that counts rows uses another identifier. If it can't: count before and after, with `[assembly: CollectionBehavior(DisableTestParallelization = true)]`.

## Contract in another repository

Microcks downloads it:

```csharp
            .WithMainRemoteArtifacts("https://raw.githubusercontent.com/{org}/{repo}/{tag}/{api}.yaml")
            .WithSecondaryRemoteArtifacts(new RemoteArtifact("https://raw.githubusercontent.com/{org}/{repo}/{tag}/{api}.apiexamples.yaml", null))
```

Private repository, on each remote artifact:

```csharp
            .WithSecrets(new Secret { Name = "contracts", Token = Environment.GetEnvironmentVariable("CONTRACTS_TOKEN") })
            .WithMainRemoteArtifacts(new RemoteArtifact("https://raw.githubusercontent.com/{org}/{repo}/{tag}/{api}.yaml", "contracts"))
```

## Kafka

Only when a contract is AsyncAPI. The examples feed the mock: to test only what this service publishes, drop `WithSecondaryArtifacts`.

```csharp
    // using DotNet.Testcontainers.Builders;  using DotNet.Testcontainers.Networks;
    // using Microcks.Testcontainers.Connection;  using Testcontainers.Kafka;
    private readonly INetwork network = new NetworkBuilder().Build();

    public KafkaContainer Kafka { get; private set; } = null!;

    public async ValueTask InitializeAsync()
    {
        await TestcontainersSettings.ExposeHostPortsAsync([]);   // first, as above

        Kafka = new KafkaBuilder("apache/kafka-native:{kafka}")   // confluentinc/cp-kafka: add .WithKRaft()
            .WithNetwork(network)
            .WithListener("kafka:19092")   // the address Microcks uses
            .Build();
        await Kafka.StartAsync();

        Ensemble = new MicrocksContainerEnsemble(network, "quay.io/microcks/microcks-uber:{microcks}-native")
            .WithMainArtifacts("contracts/{events}.yaml")
            .WithSecondaryArtifacts("contracts/{events}.apiexamples.yaml")
            .WithKafkaConnection(new KafkaConnection("kafka:19092"));
        await Ensemble.StartAsync();
    }

    public async ValueTask DisposeAsync()
    {
        await Ensemble.DisposeAsync();
        await Kafka.DisposeAsync();
        await network.DisposeAsync();
    }
```

The application under test uses `Kafka.GetBootstrapAddress()`.
