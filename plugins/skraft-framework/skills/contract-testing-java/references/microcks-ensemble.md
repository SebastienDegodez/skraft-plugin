# Shared Microcks ensemble — Java

One ensemble per test JVM, for mocks and contract tests alike: starting Microcks per class costs seconds each time. Always the ensemble, even without Kafka, so adding events later changes no test. Class already there: add the artifacts to it, and turn a `MicrocksContainer` into the ensemble.

## Versions

None is written here. Look up the latest stable one when you write the test, then pin it.

- `{microcks}`: latest stable Microcks, 1.16.0 minimum, a release every three months. `git ls-remote --tags --sort=-v:refname https://github.com/microcks/microcks` lists them, newest first: skip `-rc`. Native image only, by number: `latest-native` can be older.
- `{kafka}`, `{postgres}`: the version of production, else the latest.
- `microcks-testcontainers`: put any `<version>`, then `mvn versions:use-latest-releases -Dincludes=io.github.microcks:microcks-testcontainers -DgenerateBackupPoms=false` replaces it. Testcontainers modules: no version, Spring Boot manages them.

## Holder

```java
// src/test/java/{package}/support/MicrocksHolder.java
public final class MicrocksHolder {

    public static final MicrocksContainersEnsemble ENSEMBLE =
            new MicrocksContainersEnsemble("quay.io/microcks/microcks-uber:{microcks}-native")
                    .withAccessToHost(true)   // a contract test calls the application back
                    .withMainArtifacts("contracts/{api}.yaml")
                    .withSecondaryArtifacts("contracts/{api}.apiexamples.yaml");

    static {
        ENSEMBLE.start();   // Testcontainers stops it with the JVM
    }

    private MicrocksHolder() {
    }
}
```

- Artifact paths are classpath resources: `src/test/resources/`.
- Every API goes in the same two calls: contracts in the first, `.apiexamples` and `.apimetadata` in the second.
- Never `@Container` nor `@Testcontainers`: they stop the ensemble after each class.
- Surefire and Failsafe forks each start their own: keep `forkCount` at 1.

## Application and database shared too

Spring starts the application once if every test class has the same configuration: put it in one base class. Database of the service: `org.testcontainers:testcontainers-postgresql`, started in the holder's `static` block.

```java
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
public abstract class IntegrationTest {

    @DynamicPropertySource
    static void infrastructure(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> MicrocksHolder.POSTGRES.getJdbcUrl());
        registry.add("spring.datasource.username", () -> MicrocksHolder.POSTGRES.getUsername());
        registry.add("spring.datasource.password", () -> MicrocksHolder.POSTGRES.getPassword());
        registry.add("{downstream}.base-url", MicrocksHolder::downstreamUrl);
    }
}
```

```java
    // org.testcontainers.postgresql.PostgreSQLContainer
    public static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:{postgres}");
```

The database keeps its rows, and the contract test writes some for the identifiers of the examples: a test clears the rows it asserts on.

## Contract in another repository

Microcks downloads it:

```java
                    .withMainRemoteArtifacts("https://raw.githubusercontent.com/{org}/{repo}/{tag}/{api}.yaml")
                    .withSecondaryRemoteArtifacts("https://raw.githubusercontent.com/{org}/{repo}/{tag}/{api}.apiexamples.yaml")
```

Private repository, on each remote artifact:

```java
                    .withSecret(new Secret.Builder().name("contracts").token(System.getenv("CONTRACTS_TOKEN")).build())
                    .withMainRemoteArtifacts(RemoteArtifact.of("https://raw.githubusercontent.com/{org}/{repo}/{tag}/{api}.yaml", "contracts"))
```

## Kafka

Only when a contract is AsyncAPI. The examples feed the mock: to test only what this service publishes, drop `withSecondaryArtifacts`. Test dependency, version managed by Spring Boot: `org.testcontainers:testcontainers-kafka` with Boot 4, `org.testcontainers:kafka` with Boot 3.

```java
    private static final Network NETWORK = Network.newNetwork();

    public static final KafkaContainer KAFKA = new KafkaContainer("apache/kafka-native:{kafka}")
            .withNetwork(NETWORK)
            .withListener("kafka:19092");   // the address Microcks uses

    public static final MicrocksContainersEnsemble ENSEMBLE =
            new MicrocksContainersEnsemble(NETWORK, "quay.io/microcks/microcks-uber:{microcks}-native")
                    .withAccessToHost(true)
                    .withMainArtifacts("contracts/{events}.yaml")
                    .withSecondaryArtifacts("contracts/{events}.apiexamples.yaml")
                    .withAsyncFeature()
                    .withKafkaConnection(new KafkaConnection("kafka:19092"));

    static {
        KAFKA.start();
        ENSEMBLE.start();
    }
```

`KafkaContainer` is the one of `org.testcontainers.kafka`. The application under test: `registry.add("spring.kafka.bootstrap-servers", () -> MicrocksHolder.KAFKA.getBootstrapServers())`.
