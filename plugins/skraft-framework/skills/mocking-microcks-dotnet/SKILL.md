---
name: mocking-microcks-dotnet
description: 'Use when a .NET component''s brief line says `mocking: microcks` (the default) and a test must mock a downstream dependency (an external gateway). Provides the Microcks Testcontainers wiring, one shared ensemble per test session in an xUnit assembly or collection fixture, with Kafka when events are mocked, the WebApplicationFactory scaffold that points the system-under-test''s typed HttpClient at the mock URL, and the Docker or Podman setup.'
---

# Mocking — Microcks x .NET (default)

Mocks a downstream dependency the SUT calls with a Microcks container seeded from that
dependency's OpenAPI/examples contract. Applies to a .NET component whose brief line says
`mocking: microcks`, in every test the infrastructure policy runs the external gateway on Microcks
(targeted scenarios and walking skeleton). Write mock wiring and the test scaffold only;
provider contract verification belongs to `contract-testing`.

## NuGet packages

`Microcks.Testcontainers`, which brings Testcontainers. Versions: [microcks-ensemble.md](references/microcks-ensemble.md).

## Recipe — one ensemble per test session

`MicrocksFixture.Ensemble`, shared with the contract tests: [microcks-ensemble.md](references/microcks-ensemble.md). It also covers a contract in another repository and Kafka. For one application and one database shared by every test, use its `SutFixture` in place of the factory below. Give the ensemble the DOWNSTREAM dependency's contract and examples, not our API's.

The real API is `GetRestMockEndpoint(serviceName, version)` (`+` encodes a space in the service
name, e.g. `"API+Pastries"`).

- **Acceptance test of a scenario, S1 included** (unit-test place): hand the use case the real HTTP gateway built on
  `fixture.Ensemble.MicrocksContainer.GetRestMockEndpoint("{Downstream+API+Name}", "1.0.0")`.
- **Walking skeleton (plain test, no Gherkin) / API test** (integration-test place): point the host's client at it.

```csharp
public sealed class {Sut}WebApplicationFactory(MicrocksFixture microcks) : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        var endpoint = microcks.Ensemble.MicrocksContainer.GetRestMockEndpoint("{Downstream+API+Name}", "1.0.0");
        builder.UseSetting("{Downstream}Api:BaseUrl", $"{endpoint}");
    }
}
```

To assert the mock was actually hit, use `VerifyAsync("{Downstream API Name}", "1.0.0")`, spaces kept: with `+` it always answers false, or
`GetServiceInvocationsCountAsync(...)` on `Ensemble.MicrocksContainer`.

Events the application consumes: Microcks publishes each example every few seconds on this topic, read it in place of the real one.

```csharp
        microcks.Ensemble.AsyncMinionContainer.GetKafkaMockTopic("{Events Title}", "1.0.0", "SUBSCRIBE {channel}")
```

Files: `tests/{Sut}.{Unit|Integration}Test/MicrocksFixture.cs`, beside the tests that use it.

## Docker or Podman

Testcontainers finds Docker by itself. Podman is reached once the developer sets, outside the
tests (`~/.testcontainers.properties` or the environment):

| OS | Podman |
|---|---|
| macOS | `podman machine start`; `docker.host` / `DOCKER_HOST` = `unix://` + the path `podman machine inspect --format '{{.ConnectionInfo.PodmanSocket.Path}}'` prints; `TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE=/var/run/docker.sock` |
| Linux | `systemctl --user enable --now podman.socket`; `DOCKER_HOST` = `unix://` + the path `podman info --format '{{.Host.RemoteSocket.Path}}'` prints |
| Windows | `podman machine start`; `DOCKER_HOST=npipe:////./pipe/podman-machine-default` |

Rootless Podman: `TESTCONTAINERS_RYUK_DISABLED=true`; rootful: `TESTCONTAINERS_RYUK_CONTAINER_PRIVILEGED=true`.

## Rules

- Mock the DOWNSTREAM dependency, never the SUT itself.
- One Microcks ensemble per test session, in the assembly or collection fixture.
- `VerifyAsync` / `GetServiceInvocationsCountAsync` only ASSERT the mock was used; they are not
  provider contract verification (that is a separate capability).
- No Docker or Podman answers: never skip the test, never put a fake in its place; let the
  container start fail and stop, blocked, naming the component (the scenario is INDETERMINATE).
