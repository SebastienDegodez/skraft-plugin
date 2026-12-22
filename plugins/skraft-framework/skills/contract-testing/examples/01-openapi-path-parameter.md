# Example 01 — OpenAPI GET Routed by Path Parameter

**Pattern:** GET /eligibilities/{driverId} — 200 and 404 responses routed by driverId path param.

**Files produced:**
1. `eligibility-check-api.yaml` — OpenAPI contract (DESIGN)
2. `eligibility-check-api.apiexamples.yaml` — Microcks examples (DISTILL)
3. `eligibility-check-api.apimetadata.yaml` — dispatcher config (DISTILL)

---

## 1. OpenAPI Contract

```yaml
# .copilot-tracking/skraft-plans/{projectSlug}/details/{date}/contracts/eligibility-check-api.yaml
openapi: 3.1.0
info:
  title: Eligibility Check API
  version: 1.0.0
  description: Evaluates whether a driver is eligible for a MonAssurance insurance policy
paths:
  /eligibilities/{driverId}:
    get:
      operationId: getEligibilityByDriverId
      summary: Get eligibility result for a driver
      parameters:
        - name: driverId
          in: path
          required: true
          schema:
            type: string
          example: DRV-001
      responses:
        "200":
          description: Eligibility result returned
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/EligibilityResult"
        "404":
          description: Driver not found
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ErrorResponse"
components:
  schemas:
    EligibilityResult:
      type: object
      required: [driverId, eligible]
      properties:
        driverId:
          type: string
          example: DRV-001
        eligible:
          type: boolean
        reason:
          type: string
          nullable: true
          enum: [UNDERAGE, SUSPENDED_LICENSE, HIGH_RISK_ZONE, null]
        surcharge:
          type: number
          format: double
          nullable: true
    ErrorResponse:
      type: object
      required: [code, message]
      properties:
        code:
          type: string
          example: DRIVER_NOT_FOUND
        message:
          type: string
          example: Driver DRV-UNKNOWN does not exist
```

---

## 2. Microcks Examples

```yaml
# .copilot-tracking/skraft-plans/{projectSlug}/details/{date}/contracts/eligibility-check-api.apiexamples.yaml
apiVersion: mocks.microcks.io/v1alpha1
kind: APIExamples
metadata:
  # info.title and info.version of the OpenAPI contract, in two fields
  name: "Eligibility Check API"
  version: "1.0.0"
operations:
  "GET /eligibilities/{driverId}":
    "Eligible driver":
      # Standard adult driver — no surcharge
      request:
        parameters:
          driverId: "DRV-001"
      response:
        status: "200"
        mediaType: application/json
        body: |
          {
            "driverId": "DRV-001",
            "eligible": true,
            "reason": null,
            "surcharge": 0.0
          }

    "Ineligible driver — suspended license":
      # Driver with suspended license — eligible=false, reason populated
      request:
        parameters:
          driverId: "DRV-SUSPENDED"
      response:
        status: "200"
        mediaType: application/json
        body: |
          {
            "driverId": "DRV-SUSPENDED",
            "eligible": false,
            "reason": "SUSPENDED_LICENSE",
            "surcharge": null
          }

    "Driver not found":
      # Unknown driverId — 404 with error body
      request:
        parameters:
          driverId: "DRV-UNKNOWN"
      response:
        status: "404"
        mediaType: application/json
        body: |
          {
            "code": "DRIVER_NOT_FOUND",
            "message": "Driver DRV-UNKNOWN does not exist"
          }
```

---

## 3. Microcks Metadata (FALLBACK over URI_PARTS)

Microcks infers `URI_PARTS` from the path parameter: each `request.parameters` value routes to its example with no metadata. Metadata adds the answer for every other `driverId`.

```yaml
# .copilot-tracking/skraft-plans/{projectSlug}/details/{date}/contracts/eligibility-check-api.apimetadata.yaml
apiVersion: mocks.microcks.io/v1alpha1
kind: APIMetadata
metadata:
  name: "Eligibility Check API"
  version: "1.0.0"
operations:
  "GET /eligibilities/{driverId}":
    dispatcher: FALLBACK
    dispatcherRules: |-
      {
        "dispatcher": "URI_PARTS",
        "dispatcherRules": "driverId",
        "fallback": "Driver not found"
      }
```

---

## Contract Testing Pattern

These three files together enable:

1. **Consumer test:** point `HttpClient.BaseAddress` at `GetRestMockEndpoint("Eligibility Check API", "1.0.0")` (returns a `Uri`). The mock returns correct JSON for each driverId.
2. **Provider verification:** `await _microcks.TestEndpointAsync(new TestRequest { ServiceId = "Eligibility Check API:1.0.0", RunnerType = TestRunnerType.OPEN_API_SCHEMA, TestEndpoint = $"http://host.testcontainers.internal:{port}" })` drives all three examples against the real service (running on a real Kestrel port) and asserts responses match.

**Key invariant:** `metadata.name`, `metadata.version` and the operation names in both DISTILL files equal the contract's. On a mismatch Microcks still answers 201 to the import and drops the examples.
