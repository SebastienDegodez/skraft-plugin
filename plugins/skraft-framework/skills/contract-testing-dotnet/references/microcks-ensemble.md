# Shared Microcks ensemble — .NET

One ensemble per test assembly, for mocks and contract tests alike: starting Microcks per class costs seconds each time. Always the ensemble, even without Kafka, so adding events later changes no test. The fixture exists already: add the artifacts to it.

```csharp
// tests/{Sut}.IntegrationTest/MicrocksFixture.cs
[assembly: AssemblyFixture(typeof(MicrocksFixture))]

public sealed class MicrocksFixture : IAsyncLifetime
{
    public MicrocksContainerEnsemble Ensemble { get; private set; } = null!;

    public async ValueTask InitializeAsync()
    {
        // Before `new`, so never build the ensemble in a field: it would not resolve host.testcontainers.internal.
        // Each test exposes its Kestrel port later.
        await TestcontainersSettings.ExposeHostPortsAsync([]);

        Ensemble = new MicrocksContainerEnsemble("quay.io/microcks/microcks-uber:1.14.0-native")
            .WithMainArtifacts("contracts/{api}.yaml")
            .WithSecondaryArtifacts("contracts/{api}.apiexamples.yaml");
        await Ensemble.StartAsync();
    }

    public ValueTask DisposeAsync() => Ensemble.DisposeAsync();
}
```

- A test class receives it: `public class QuoteTests(MicrocksFixture microcks)`.
- xUnit v2 has no assembly fixture: `[CollectionDefinition("Microcks")]` with `ICollectionFixture<MicrocksFixture>`, `[Collection("Microcks")]` on each class, `Task` in place of `ValueTask`.
- Paths are read from the test output folder: `<Content Include="contracts\**" CopyToOutputDirectory="PreserveNewest" />`.
- Other `Testcontainers.*` packages: the version `Microcks.Testcontainers` depends on. A newer one can break it with `MissingMethodException` (0.3.6 with 4.17.0).
- Every API goes in the same two calls: contracts in the first, `.apiexamples` and `.apimetadata` in the second.

## Application and database shared too

One fixture owns them all. Register it as the assembly fixture in place of `MicrocksFixture`, or two ensembles start.

```csharp
public sealed class SutFixture : WebApplicationFactory<Program>, IAsyncLifetime
{
    private readonly PostgreSqlContainer database = new PostgreSqlBuilder("postgres:17-alpine").Build();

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

The database keeps its rows from one test to the next: each test uses its own identifiers.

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

Only when a contract is AsyncAPI. Package: `Testcontainers.Kafka`.

```csharp
    private readonly INetwork network = new NetworkBuilder().Build();

    public KafkaContainer Kafka { get; private set; } = null!;

    public async ValueTask InitializeAsync()
    {
        await TestcontainersSettings.ExposeHostPortsAsync([]);   // first, as above

        Kafka = new KafkaBuilder("confluentinc/cp-kafka:7.8.0")
            .WithNetwork(network)
            .WithListener("kafka:19092")   // the address Microcks uses
            .Build();
        await Kafka.StartAsync();

        Ensemble = new MicrocksContainerEnsemble(network, "quay.io/microcks/microcks-uber:1.14.0-native")
            .WithMainArtifacts("contracts/{events}.yaml")
            .WithSecondaryArtifacts("contracts/{events}.apiexamples.yaml")
            .WithKafkaConnection(new KafkaConnection("kafka:19092"));
        await Ensemble.StartAsync();
    }

    public async ValueTask DisposeAsync()
    {
        await Ensemble.DisposeAsync();
        await Kafka.DisposeAsync();
    }
```

The application under test uses `Kafka.GetBootstrapAddress()`.
