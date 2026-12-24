# GET routed on its path parameter

```yaml
# contracts/eligibility-check-api.yaml
openapi: 3.1.0
info:
  title: Eligibility Check API
  version: 1.0.0
paths:
  /eligibilities/{driverId}:
    get:
      operationId: getEligibilityByDriverId
      parameters:
        - {name: driverId, in: path, required: true, schema: {type: string}}
      responses:
        "200":
          description: Eligibility of the driver
          content:
            application/json:
              schema: {$ref: "#/components/schemas/EligibilityResult"}
        "404":
          description: Unknown driver
          content:
            application/json:
              schema: {$ref: "#/components/schemas/ErrorResponse"}
components:
  schemas:
    EligibilityResult:
      type: object
      required: [driverId, eligible]
      properties:
        driverId: {type: string}
        eligible: {type: boolean}
        reason: {type: [string, "null"]}
    ErrorResponse:
      type: object
      required: [code, message]
      properties:
        code: {type: string}
        message: {type: string}
```

```yaml
# contracts/eligibility-check-api.apiexamples.yaml
apiVersion: mocks.microcks.io/v1alpha1
kind: APIExamples
metadata:
  name: "Eligibility Check API"
  version: "1.0.0"
operations:
  "GET /eligibilities/{driverId}":
    "Eligible driver":
      request:
        parameters:
          driverId: "DRV-001"
      response:
        status: "200"
        mediaType: application/json
        body: |
          {"driverId": "DRV-001", "eligible": true, "reason": null}
    "Suspended license":
      request:
        parameters:
          driverId: "DRV-SUSPENDED"
      response:
        status: "200"
        mediaType: application/json
        body: |
          {"driverId": "DRV-SUSPENDED", "eligible": false, "reason": "SUSPENDED_LICENSE"}
    "Driver not found":
      request:
        parameters:
          driverId: "DRV-UNKNOWN"
      response:
        status: "404"
        mediaType: application/json
        body: |
          {"code": "DRIVER_NOT_FOUND", "message": "Unknown driver"}
```

Metadata, only because any unknown driver must get the 404:

```yaml
# contracts/eligibility-check-api.apimetadata.yaml
apiVersion: mocks.microcks.io/v1alpha1
kind: APIMetadata
metadata:
  name: "Eligibility Check API"
  version: "1.0.0"
operations:
  "GET /eligibilities/{driverId}":
    dispatcher: FALLBACK
    dispatcherRules: |-
      {"dispatcher": "URI_PARTS", "dispatcherRules": "driverId", "fallback": "Driver not found"}
```
