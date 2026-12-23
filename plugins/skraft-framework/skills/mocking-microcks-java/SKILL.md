---
name: mocking-microcks-java
description: 'Use when a Java component''s brief line says `mocking: microcks` (the default) and a test must mock a downstream dependency (an external gateway). Provides the Microcks Testcontainers wiring, one shared ensemble per test JVM started by a holder class, with Kafka when events are mocked, the Spring Boot `@DynamicPropertySource` or Quarkus test resource that points the system-under-test''s HTTP client at the mock URL, and the Docker or Podman setup.'
---

# Mocking — Microcks x Java (default)

Mocks a downstream dependency the SUT calls with a Microcks container seeded from that
dependency's OpenAPI/examples contract. Applies to a Java component whose brief line says
`mocking: microcks`, in every test the infrastructure policy runs the external gateway on Microcks
(targeted scenarios and walking skeleton). Write mock wiring and the test scaffold only.

## Test dependencies

```xml
<dependency>
  <groupId>io.github.microcks</groupId>
  <artifactId>microcks-testcontainers</artifactId>
  <version>{latest}</version>
  <scope>test</scope>
</dependency>
```

`{latest}`: section Versions of [microcks-ensemble.md](references/microcks-ensemble.md).

Testcontainers itself comes with it; a Spring Boot component adds `spring-boot-testcontainers`
only when its pom already manages Testcontainers through the Boot BOM.

## Recipe — one ensemble per test JVM

`MicrocksHolder.ENSEMBLE`, shared with the contract tests: [microcks-ensemble.md](references/microcks-ensemble.md). It also covers a contract in another repository and Kafka. Give it the DOWNSTREAM dependency's contract and examples, not our API's, and add the mock's URL:

```java
    public static String downstreamUrl() {
        return ENSEMBLE.getMicrocksContainer().getRestMockEndpoint("{Downstream API Name}", "1.0.0");
    }
```

The service name is the contract's `info.title`, spaces kept as written.

- **Targeted scenario** (`*Test`): hand the use case the real HTTP gateway built on
  `MicrocksHolder.downstreamUrl()`.
- **Walking skeleton / API test** (`*IT` that starts the application): point the application's
  client at it.

Spring Boot:

```java
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
class OrderApiIT {
    @DynamicPropertySource
    static void downstream(DynamicPropertyRegistry registry) {
        registry.add("{downstream}.base-url", MicrocksHolder::downstreamUrl);
    }
}
```

Quarkus: a `QuarkusTestResourceLifecycleManager` whose `start()` returns
`Map.of("quarkus.rest-client.{downstream}.url", MicrocksHolder.downstreamUrl())`, attached with
`@QuarkusTestResource`.

To assert the mock was actually hit, use `ENSEMBLE.getMicrocksContainer().verify("{Downstream API Name}", "1.0.0")` or
`getServiceInvocationsCount(...)`.

Events the application consumes: Microcks publishes each example every few seconds on this topic, read it in place of the real one.

```java
        ENSEMBLE.getAsyncMinionContainer().getKafkaMockTopic("{Events Title}", "1.0.0", "SUBSCRIBE {channel}")
```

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
- One Microcks ensemble per test JVM, started by the holder class.
- `verify` / `getServiceInvocationsCount` only ASSERT the mock was used; they are not provider
  contract verification.
- Inject the mock URL through configuration properties, never by mutating a bean after startup.
- No Docker or Podman answers: never `@Disabled` or skip the test, never put a fake in its place;
  let the container start fail and stop, blocked, naming the component (the scenario is INDETERMINATE).
