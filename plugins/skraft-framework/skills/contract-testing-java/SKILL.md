---
name: contract-testing-java
description: 'Use when a Java component''s brief says `contract testing: on`, or when a Spring Boot API must be tested against its OpenAPI contract with Microcks. Gives the Spring Boot baseline test and the Microcks provider test on the random port, with the contract in this repository or in another one.'
---

# Contract Testing — Java (Spring Boot)

Tests THIS service's API. Contract and examples: `contract-testing`. Mock of a downstream API: `mocking-microcks-java`. Write both layers, in one class: Spring Boot already listens on a real port.

```xml
<dependency>
  <groupId>io.github.microcks</groupId>
  <artifactId>microcks-testcontainers</artifactId>
  <version>0.5.1</version>
  <scope>test</scope>
</dependency>
```

```java
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class {Api}ContractIT {

    @LocalServerPort
    int port;

    @Test
    void unknown_resource_answers_a_404_problem() throws Exception {
        var request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/resource/does-not-exist")).build();

        var response = HttpClient.newHttpClient().send(request, HttpResponse.BodyHandlers.ofString());

        assertThat(response.statusCode()).isEqualTo(404);
        assertThat(response.headers().firstValue("content-type")).hasValue("application/problem+json");
    }

    @Test
    void service_satisfies_its_contract() throws Exception {
        Testcontainers.exposeHostPorts(port);   // before the container starts

        try (var microcks = new MicrocksContainer("quay.io/microcks/microcks-uber:1.14.0-native")
                .withMainArtifacts("contracts/{api}.yaml")
                .withSecondaryArtifacts("contracts/{api}.apiexamples.yaml")) {
            microcks.start();

            var result = microcks.testEndpoint(new TestRequest.Builder()
                    .serviceId("{API Title}:1.0.0")   // info.title:info.version
                    .runnerType(TestRunnerType.OPEN_API_SCHEMA.name())
                    .testEndpoint("http://host.testcontainers.internal:" + port)
                    .timeout(5000L)
                    .build());

            assertThat(result.isSuccess())
                    .as(() -> result.getTestCaseResults().stream()
                            .flatMap(operation -> operation.getTestStepResults().stream())
                            .map(step -> step.getRequestName() + ": " + step.getMessage())
                            .toList().toString())
                    .isTrue();
        }
    }
}
```

Microcks sends each example's request and checks status, content type and body schema against the contract. It does not compare values: assert those in the first test.

Paths are classpath resources: `src/test/resources/contracts/`.

`verify` counts calls to a mock. It proves nothing about this service.

## Contract in another repository

Microcks downloads it. Replace the artifact calls:

```java
                .withMainRemoteArtifacts("https://raw.githubusercontent.com/{org}/{repo}/{tag}/{api}.yaml")
                .withSecondaryRemoteArtifacts("https://raw.githubusercontent.com/{org}/{repo}/{tag}/{api}.apiexamples.yaml")
```

Private repository, on each remote artifact:

```java
                .withSecret(new Secret.Builder().name("contracts").token(System.getenv("CONTRACTS_TOKEN")).build())
                .withMainRemoteArtifacts(RemoteArtifact.of("https://raw.githubusercontent.com/{org}/{repo}/{tag}/{api}.yaml", "contracts"))
```

File: `src/test/java/{package}/{Api}ContractIT.java`, in the entry-point module. No Docker: let the test fail, never `@Disabled`.
