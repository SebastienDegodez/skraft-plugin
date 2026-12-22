---
name: contract-testing-dotnet
description: 'Use when a .NET component''s brief says `contract testing: on`, or when a .NET API must be tested against its OpenAPI contract with Microcks. Gives the WebApplicationFactory baseline test and the Microcks provider test on a real Kestrel port, with the contract in this repository or in another one.'
---

# Contract Testing — .NET

Tests THIS service's API. Contract and examples: `contract-testing`. Mock of a downstream API: `mocking-microcks-dotnet`. Write both layers.

Package: `Microcks.Testcontainers`. It brings Testcontainers.

## Layer 1 — In-process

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

The container needs a real port and `WebApplicationFactory` has none. Move the composition of `Program` into a factory both use, here `{Api}Host.Create()`, which returns the `WebApplication`.

```csharp
public class {Api}ContractVerification
{
    [Fact]
    public async Task Service_satisfies_its_contract()
    {
        await using var app = {Api}Host.Create();
        app.Urls.Add("http://127.0.0.1:0");
        await app.StartAsync();
        var port = new Uri(app.Urls.First()).Port;
        await TestcontainersSettings.ExposeHostPortsAsync((ushort)port);   // before the container starts

        await using var microcks = new MicrocksBuilder("quay.io/microcks/microcks-uber:1.14.0-native")
            .WithMainArtifacts("contracts/{api}.yaml")
            .WithSecondaryArtifacts("contracts/{api}.apiexamples.yaml")
            .Build();
        await microcks.StartAsync();

        var result = await microcks.TestEndpointAsync(new TestRequest
        {
            ServiceId = "{API Title}:1.0.0",   // info.title:info.version
            RunnerType = TestRunnerType.OPEN_API_SCHEMA,
            TestEndpoint = $"http://host.testcontainers.internal:{port}",
            Timeout = TimeSpan.FromSeconds(5),
        });

        Assert.True(result.Success, JsonSerializer.Serialize(result.TestCaseResults));
    }
}
```

Paths are read from the test output folder:

```xml
<Content Include="contracts\**" CopyToOutputDirectory="PreserveNewest" />
```

`VerifyAsync` counts calls to a mock. It proves nothing about this service.

## Contract in another repository

Microcks downloads it. Replace the artifact calls:

```csharp
            .WithMainRemoteArtifacts("https://raw.githubusercontent.com/{org}/{repo}/{tag}/{api}.yaml")
            .WithSecondaryRemoteArtifacts(new RemoteArtifact("https://raw.githubusercontent.com/{org}/{repo}/{tag}/{api}.apiexamples.yaml", null))
```

Private repository, on each remote artifact:

```csharp
            .WithSecrets(new Secret { Name = "contracts", Token = Environment.GetEnvironmentVariable("CONTRACTS_TOKEN") })
            .WithMainRemoteArtifacts(new RemoteArtifact("https://raw.githubusercontent.com/{org}/{repo}/{tag}/{api}.yaml", "contracts"))
```

Files: `test/{Api}.ContractTests/{Api}ContractTests.cs`, `{Api}ContractVerification.cs`. No Docker: let Layer 2 fail, never skip it.
