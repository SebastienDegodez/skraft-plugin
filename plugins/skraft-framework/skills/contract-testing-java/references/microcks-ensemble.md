# Shared Microcks ensemble — Java

One ensemble per test JVM, for mocks and contract tests alike: starting Microcks per class costs seconds each time. Always the ensemble, even without Kafka, so adding events later changes no test. Class already there: add the artifacts to it, and turn a `MicrocksContainer` into the ensemble.

## Versions

None is written here. Look up the latest stable one when you write the test, then pin it.

- `{microcks}`: latest stable Microcks, 1.16.0 minimum, a release every three months. `git ls-remote --tags --sort=-v:refname https://github.com/microcks/microcks` lists them, newest first: skip `-rc`. Native image only, by number: `latest-native` can be older.
- `{kafka}`: the version of production, else the latest.
- `microcks-testcontainers`: `mvn versions:use-latest-releases -Dincludes=io.github.microcks:microcks-testcontainers` writes it in the pom. Testcontainers modules: no version, Spring Boot manages them.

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

Only when a contract is AsyncAPI. Test dependency, version managed by Spring Boot: `org.testcontainers:testcontainers-kafka` with Boot 4, `org.testcontainers:kafka` with Boot 3.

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

`KafkaContainer` is the one of `org.testcontainers.kafka`. The application under test uses `KAFKA.getBootstrapServers()`.
