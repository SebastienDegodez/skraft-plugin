# Artifact Bridging Reference

## Phase → Artifact Convention Table

| Phase | Artifact type | File path | Naming rule |
|---|---|---|---|
| DESIGN | OpenAPI 3.1 contract | `.copilot-tracking/skraft-plans/{projectSlug}/details/{date}/contracts/{name}.yaml` | kebab-case, resource-centric |
| DESIGN | AsyncAPI 2.6.0 contract | `.copilot-tracking/skraft-plans/{projectSlug}/details/{date}/contracts/{name}-events.yaml` | kebab-case, `-events` suffix |
| DISTILL | Microcks examples | `.copilot-tracking/skraft-plans/{projectSlug}/details/{date}/contracts/{name}.apiexamples.yaml` | same stem as DESIGN contract |
| DISTILL | Microcks metadata | `.copilot-tracking/skraft-plans/{projectSlug}/details/{date}/contracts/{name}.apimetadata.yaml` | same stem as DESIGN contract |
| DELIVER | Test imports | Copied to `tests/{Project}/contracts/` via `.csproj` content items | mirrors DISTILL structure |

**Stem rule:** the filename stem (without extension) is identical across all three phases.

| DESIGN | DISTILL |
|---|---|
| `eligibility-check-api.yaml` | `eligibility-check-api.apiexamples.yaml` |
| | `eligibility-check-api.apimetadata.yaml` |
| `monassurance-events-api.yaml` | `monassurance-events-api.apiexamples.yaml` |
| | `monassurance-events-api.apimetadata.yaml` |

---

## Full `.skraft` Directory Structure

```
.skraft/
└── sdlc/
    ├── design/
    │   └── contracts/
    │       ├── eligibility-check-api.yaml          ← OpenAPI contract
    │       └── monassurance-events-api.yaml         ← AsyncAPI contract
    └── distill/
        └── contracts/
            ├── eligibility-check-api.apiexamples.yaml
            ├── eligibility-check-api.apimetadata.yaml
            ├── monassurance-events-api.apiexamples.yaml
            └── monassurance-events-api.apimetadata.yaml
```

**Test project layout (DELIVER):**
```
tests/
└── MonAssurance.IntegrationTest/
    ├── contracts/
    │   ├── eligibility-check-api.yaml
    │   ├── eligibility-check-api.apiexamples.yaml
    │   ├── eligibility-check-api.apimetadata.yaml
    │   ├── monassurance-events-api.yaml
    │   ├── monassurance-events-api.apiexamples.yaml
    │   └── monassurance-events-api.apimetadata.yaml
    └── Tests/
        └── EligibilityContractTests.cs
```

---

## Auto-Import Pattern (DELIVER)

Declare contracts as content files in the test `.csproj` to copy them to the output directory:

```xml
<ItemGroup>
  <Content Include="contracts\**\*">
    <CopyToOutputDirectory>PreserveNewest</CopyToOutputDirectory>
  </Content>
</ItemGroup>
```

Reference them in `MicrocksBuilder` using relative paths from the output root:

```csharp
var microcks = new MicrocksBuilder()
    .WithMainArtifacts("contracts/eligibility-check-api.yaml")
    .WithSecondaryArtifacts(
        "contracts/eligibility-check-api.apiexamples.yaml",
        "contracts/eligibility-check-api.apimetadata.yaml")
    .Build();
await microcks.StartAsync();
```

**Loading:** contract (`.yaml`) through `WithMainArtifacts`; `.apiexamples.yaml` then `.apimetadata.yaml` through `WithSecondaryArtifacts`.

---

## Phase hand-off

In DISTILL, for every `.yaml` contract under `.copilot-tracking/skraft-plans/{projectSlug}/details/{date}/contracts/`:

1. Create its `.apiexamples.yaml` beside it, one example per response code per operation.
2. Create its `.apimetadata.yaml` beside it: `JSON_BODY` or `JS` for a POST with a body; none for GET/DELETE, or `FALLBACK` for a default answer.

In DELIVER:

1. Copy every DISTILL artifact (`.yaml`, `.apiexamples.yaml`, `.apimetadata.yaml`) into the test project's `contracts/` directory.
2. Add `<Content>` items to the test `.csproj` when they are missing.
3. Write a `MicrocksFixture` class that loads the copied artifacts.

---

## Contract Version Bump Protocol

A version bump is required on any breaking change to a contract. Execute atomically:

### Step 1 — Update the OpenAPI/AsyncAPI contract

```yaml
# In .copilot-tracking/skraft-plans/{projectSlug}/details/{date}/contracts/eligibility-check-api.yaml
info:
  version: 2.0.0   # ← bumped from 1.0.0
```

### Step 2 — Update both DISTILL artifacts

```yaml
# In .copilot-tracking/skraft-plans/{projectSlug}/details/{date}/contracts/eligibility-check-api.apiexamples.yaml
metadata:
  name: "Eligibility Check API"
  version: "2.0.0"   # ← bumped, equals info.version

# In .copilot-tracking/skraft-plans/{projectSlug}/details/{date}/contracts/eligibility-check-api.apimetadata.yaml
metadata:
  name: "Eligibility Check API"
  version: "2.0.0"   # ← bumped, equals info.version
```

### Step 3 — Update the ServiceId in conformance tests

```csharp
// In MonAssurance.IntegrationTest
var request = new TestRequest { ServiceId = "Eligibility Check API:2.0.0", /* ... */ };
//                                                                  ↑ bumped
var result = await _microcks.TestEndpointAsync(request);
```

### Step 4 — Update GetRestMockEndpoint calls

```csharp
Uri mockUrl = _microcks.GetRestMockEndpoint("Eligibility Check API", "2.0.0");
```

### Step 5 — Commit atomically

All four changes (design contract, examples, metadata, test code) must appear in a single commit. Do not split across commits — a partial version bump breaks Microcks artifact matching.

---

## Naming Rules Summary

| Rule | Example |
|---|---|
| Stem matches across phases | `eligibility-check-api` in DESIGN, DISTILL, and DELIVER |
| `metadata.name` = `info.title` | `"Eligibility Check API"` |
| `metadata.version` = `info.version` | `"1.0.0"` |
| REST mock URL name = `info.title` (URL-encoded) | `Eligibility+Check+API` in URL |
| Version in `GetRestMockEndpoint` = `info.version` | `"1.0.0"` (string, not semver object) |
| AsyncAPI stems get `-events` suffix | `monassurance-events-api` |

---

## Breaking vs. Non-Breaking Changes

| Change type | Breaking? | Version action |
|---|---|---|
| Remove a field from response schema | Yes | Major bump |
| Change field type | Yes | Major bump |
| Remove an operation (path + method) | Yes | Major bump |
| Add required request field | Yes | Major bump |
| Add optional response field | No | Minor bump |
| Add a new operation | No | Minor bump |
| Change a description / example value | No | Patch bump |
| Add a new example to `.apiexamples.yaml` | No | Patch bump |
| Change dispatcher logic only | No | No version bump (metadata only) |
