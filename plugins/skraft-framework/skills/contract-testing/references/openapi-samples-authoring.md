# OpenAPI Samples Authoring — `.apiexamples.yaml` Full Reference

Formats: [APIExamples](https://microcks.io/documentation/references/examples/), [APIMetadata](https://microcks.io/documentation/references/metadata/). Both load as secondary artifacts, after the contract: loaded as main, the mock answers 500.

## File Format Spec

```yaml
apiVersion: mocks.microcks.io/v1alpha1
kind: APIExamples
metadata:
  name: "{info.title}"                     # verbatim
  version: "{info.version}"                # verbatim
operations:
  "{HTTP_METHOD} {path}":                  # as in the contract: "GET /eligibilities/{driverId}"
    "{Example Name}":                      # human-readable label, referenced by dispatchers
      request:
        parameters:                        # path + query params as string values
          {paramName}: "{value}"
        headers:                           # optional
          Accept: "application/json"
        body: |                            # optional: string, YAML object or array
          {
            "field": "value"
          }
      response:
        status: "200"                      # quoted string, default "200"
        mediaType: application/json
        headers:                           # optional
          X-Request-Id: "req-001"
        body: |                            # string, YAML object or array
          {
            "id": "DRV-001",
            "status": "eligible"
          }
```

**Required:** `apiVersion`, `kind`, `metadata.name`, `metadata.version`, `operations`; per example, `request` and `response` (or `eventMessage` alone for an event, see [asyncapi-contract-workflow.md](asyncapi-contract-workflow.md)).

---

## Multiple Examples per Operation

```yaml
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

    "Driver not found":
      request:
        parameters:
          driverId: "DRV-UNKNOWN"
      response:
        status: "404"
        mediaType: application/json
        body: |
          {"code": "DRIVER_NOT_FOUND", "message": "Driver DRV-UNKNOWN does not exist"}
```

Query params go in the same `parameters` map. Path and query params route without metadata; a request must carry every param its example declares.

For a request body, examples do not route by themselves (the first one answers everything): add a `JSON_BODY` or `JS` dispatcher in `.apimetadata.yaml`, see [dispatchers-reference.md](dispatchers-reference.md).

---

## Response Templating

`{{ }}` in a response body or header echoes the request or generates a value.

| Expression | Value |
|---|---|
| `{{ request.body/driver/age }}` | JSON body field, by JSON Pointer |
| `{{ request.path[2] }}` | path segment: `DRV-001` in `/eligibilities/DRV-001` (index 0 is empty) |
| `{{ request.params[includeHistory] }}` | query param |
| `{{ request.headers[x-correlation-id] }}` | request header |
| `{{ now(yyyy-MM-dd'T'HH:mm:ss'Z') }}` | current date; bare `now()` is epoch milliseconds |
| `{{ uuid() }}` | random UUID |
| `{{ randomString(n) }}` | random alphanumeric string of length n |
| `{{ randomInt(min, max) }}` | random integer in range |

```yaml
response:
  status: "200"
  mediaType: application/json
  headers:
    X-Request-Id: "{{ request.headers[x-correlation-id] }}"
  body: |
    {
      "driverId": "{{ request.path[2] }}",
      "checkedAt": "{{ now(yyyy-MM-dd'T'HH:mm:ss'Z') }}",
      "eligible": true
    }
```

---

## Naming Conventions

| Field | Convention |
|---|---|
| `metadata.name` | `info.title`, exact, case-sensitive |
| `metadata.version` | `info.version`, exact |
| Operation key | `{HTTP_METHOD} {path}` of the contract, never the `operationId` |
| Example names | Sentence case, domain language (e.g., "Eligible driver", "Driver not found") |

---

## Validation Rules

- Wrong structure, name, version or operation key: Microcks answers 201 to the import and drops the examples. Check that the mock returns each example.
- Example names in dispatcher rules match the names under `operations` exactly.
- `body` is valid JSON when `mediaType` is `application/json`.
- `status` is a string: `"404"`, not `404`.
