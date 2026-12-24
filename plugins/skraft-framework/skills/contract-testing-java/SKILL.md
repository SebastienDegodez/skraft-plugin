---
name: contract-testing-java
description: 'Use when a Java component''s brief says `contract testing: on`, or when a Spring Boot API must be tested against its OpenAPI or AsyncAPI contract with Microcks. Gives the Spring Boot baseline test and the provider test on the shared Microcks ensemble, with the contract in this repository or in another one, and Kafka events.'
---

# Contract Testing — Java (Spring Boot)

Tests THIS service's API. Contract and examples: `contract-testing`. Mock of a downstream API: `mocking-microcks-java`. Write both layers, in one class: Spring Boot already listens on a real port.

```xml
<dependency>
  <groupId>io.github.microcks</groupId>
  <artifactId>microcks-testcontainers</artifactId>
  <version>{latest}</version>
  <scope>test</scope>
</dependency>
```

`{latest}`: section Versions of [microcks-ensemble.md](references/microcks-ensemble.md).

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
        assertThat(response.headers().firstValue("content-type")).hasValue("application/problem+json");   // the one of the contract
    }

    @Test
    void service_satisfies_its_contract() throws Exception {
        Testcontainers.exposeHostPorts(port);

        var result = MicrocksHolder.ENSEMBLE.getMicrocksContainer().testEndpoint(new TestRequest.Builder()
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
```

Microcks sends each example's request and checks status, content type and body schema against the contract. It does not compare values: assert those in the first test.

`MicrocksHolder` is the Microcks shared by every test, mocks included. Write it, or add this contract to it: [microcks-ensemble.md](references/microcks-ensemble.md), also for a contract in another repository and for Kafka.

The service has a database or calls downstream APIs: extend the `IntegrationTest` of the same page in place of `@SpringBootTest`. The same Microcks answers as the downstream while it tests the service.

`verify` counts calls to a mock. It proves nothing about this service.

## Events this service publishes

Needs the ensemble's Kafka. Make the service publish, then let Microcks read the topic:

```java
        var result = MicrocksHolder.ENSEMBLE.getMicrocksContainer().testEndpoint(new TestRequest.Builder()
                .serviceId("{Events Title}:1.0.0")
                .runnerType(TestRunnerType.ASYNC_API_SCHEMA.name())
                .testEndpoint("kafka://kafka:19092/{topic}?startOffset=0")   // from the first message: no race
                .timeout(5000L)
                .build());
```

Same assertion as above. A failure with `[]`: no message on the topic.

File: `src/test/java/{package}/{Api}ContractIT.java`, in the entry-point module. No Docker: let the test fail, never `@Disabled`.
