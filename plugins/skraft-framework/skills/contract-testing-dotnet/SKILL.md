---
name: contract-testing-dotnet
description: 'Use when a .NET component''s brief says `contract testing: on`, or when a .NET API must be tested against its OpenAPI or AsyncAPI contract with Microcks. Gives the WebApplicationFactory baseline test and the provider test of a real Kestrel port on the shared Microcks ensemble, with the contract in this repository or in another one, and Kafka events.'
---

# Contract Testing — .NET

Tests THIS service's API. Contract and examples: `contract-testing`. Mock of a downstream API: `mocking-microcks-dotnet`. Write both layers.

Package: `Microcks.Testcontainers`, which brings Testcontainers. Versions: [microcks-ensemble.md](references/microcks-ensemble.md).

## Layer 1 — In-process

Error format and values: those of the contract. Here, a ProblemDetails.

```csharp
public class {Api}ContractTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    [Fact]
    public async Task Unknown_resource_answers_a_404_problem()
    {
        var response = await factory.CreateClient().GetAsync("/resource/does-not-exist");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<ProblemDetails>();
        Assert.Equal(404, problem!.Status);
    }
}
```

## Layer 2 — Microcks calls the service

Microcks sends each example's request and checks status, content type and body schema against the contract. It does not compare values: assert those in Layer 1.

Microcks needs a real port: Kestrel takes a free one, exposed once known.

```csharp
using DotNet.Testcontainers.Configurations;
using Microcks.Testcontainers;         // TestEndpointAsync
using Microcks.Testcontainers.Model;

public class {Api}ContractVerification(MicrocksFixture microcks)
{
    [Fact]
    public async Task Service_satisfies_its_contract()
    {
        await using var app = new WebApplicationFactory<Program>();
        app.UseKestrel(0);
        app.StartServer();
        var port = app.ClientOptions.BaseAddress.Port;
        await TestcontainersSettings.ExposeHostPortsAsync((ushort)port);

        var result = await microcks.Ensemble.MicrocksContainer.TestEndpointAsync(new TestRequest
        {
            ServiceId = "{API Title}:1.0.0",   // info.title:info.version
            RunnerType = TestRunnerType.OPEN_API_SCHEMA,
            TestEndpoint = $"http://host.testcontainers.internal:{port}",
            Timeout = TimeSpan.FromSeconds(5),
        }, TestContext.Current.CancellationToken);

        Assert.True(result.Success, JsonSerializer.Serialize(result.TestCaseResults));
    }
}
```

The service has a database or calls downstream APIs: use the `SutFixture` of [microcks-ensemble.md](references/microcks-ensemble.md). One application, one database and one Microcks serve every test. Its `Port` replaces the lines that start the application and expose the port. The same Microcks answers as the downstream while it tests the service.

Before .NET 10, `UseKestrel` does not exist: move the composition of `Program` into a method that returns the `WebApplication`, and start that one on `http://127.0.0.1:0`.

`MicrocksFixture` is the Microcks shared by every test, mocks included. Write it, or add this contract to it: [microcks-ensemble.md](references/microcks-ensemble.md), also for a contract in another repository and for Kafka.

`VerifyAsync` counts calls to a mock. It proves nothing about this service.

## Events this service publishes

Needs the ensemble's Kafka, neither Layer 1 nor a Kestrel port. Make the service publish, then let Microcks read the topic:

```csharp
        await using var app = new WebApplicationFactory<Program>().WithWebHostBuilder(builder =>
            builder.UseSetting("{Kafka bootstrap key}", microcks.Kafka.GetBootstrapAddress()));
        // call the endpoint or the use case that publishes

        var result = await microcks.Ensemble.MicrocksContainer.TestEndpointAsync(new TestRequest
        {
            ServiceId = "{Events Title}:1.0.0",
            RunnerType = TestRunnerType.ASYNC_API_SCHEMA,
            TestEndpoint = "kafka://kafka:19092/{topic}?startOffset=0",   // from the first message: no race
            Timeout = TimeSpan.FromSeconds(5),
        }, TestContext.Current.CancellationToken);
```

Same assertion as above. A failure without any step: no message on the topic.

Files: `{Api}ContractTests.cs`, `{Api}ContractVerification.cs`, in the integration test project, which holds the fixture. No Docker: let Layer 2 fail, never skip it.
