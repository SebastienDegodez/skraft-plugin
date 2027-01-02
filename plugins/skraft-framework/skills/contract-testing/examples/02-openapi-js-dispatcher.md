# POST routed on its body

```yaml
# contracts/eligibility-check-api.yaml
openapi: 3.1.0
info:
  title: Eligibility Check API
  version: 1.0.0
paths:
  /eligibilities:
    post:
      operationId: checkEligibility
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              required: [driverAge, vehicleType]
              properties:
                driverAge: {type: integer}
                vehicleType: {type: string}
      responses:
        "200":
          description: Eligibility of the driver
          content:
            application/json:
              schema:
                type: object
                required: [eligible]
                properties:
                  eligible: {type: boolean}
                  surcharge: {type: [number, "null"]}
        "422":
          description: Invalid request
          content:
            application/json:
              schema:
                type: object
                required: [code]
                properties:
                  code: {type: string}
```

```yaml
# contracts/eligibility-check-api.apiexamples.yaml
apiVersion: mocks.microcks.io/v1alpha1
kind: APIExamples
metadata:
  name: "Eligibility Check API"
  version: "1.0.0"
operations:
  "POST /eligibilities":
    "Underage driver":
      request:
        headers:
          Content-Type: application/json
        body: |
          {"driverAge": 16, "vehicleType": "CAR"}
      response:
        status: "200"
        mediaType: application/json
        body: |
          {"eligible": false, "surcharge": null}
    "Young driver":
      request:
        headers:
          Content-Type: application/json
        body: |
          {"driverAge": 22, "vehicleType": "CAR"}
      response:
        status: "200"
        mediaType: application/json
        body: |
          {"eligible": true, "surcharge": 0.25}
    "Adult driver":
      request:
        headers:
          Content-Type: application/json
        body: |
          {"driverAge": 35, "vehicleType": "CAR"}
      response:
        status: "200"
        mediaType: application/json
        body: |
          {"eligible": true, "surcharge": 0}
    "Missing vehicle type":
      request:
        headers:
          Content-Type: application/json
        body: |
          {"driverAge": 35}
      response:
        status: "422"
        mediaType: application/json
        body: |
          {"code": "VALIDATION_ERROR"}
```

`JS` because the rule reads two fields. On `driverAge` alone, `JSON_BODY` with `range` is enough.

```yaml
# contracts/eligibility-check-api.apimetadata.yaml
apiVersion: mocks.microcks.io/v1alpha1
kind: APIMetadata
metadata:
  name: "Eligibility Check API"
  version: "1.0.0"
operations:
  "POST /eligibilities":
    dispatcher: JS
    dispatcherRules: |-
      const body = JSON.parse(mockRequest.getRequestContent());
      if (!body.vehicleType) return "Missing vehicle type";
      if (body.driverAge < 18) return "Underage driver";
      return body.driverAge <= 25 ? "Young driver" : "Adult driver";
```
