# Dispatchers Reference

A dispatcher picks the example a request receives. It is set per operation in `.apimetadata.yaml`, loaded as a secondary artifact after the examples. Source: [Microcks dispatching](https://microcks.io/documentation/explanations/dispatching/).

| Scenario | Dispatcher |
|---|---|
| Path or query params | none: Microcks infers it from `request.parameters` |
| Path or query params, plus a default answer | `FALLBACK` |
| One body field: exact value, range, pattern, presence | `JSON_BODY` |
| Several fields, headers, boolean logic | `JS` |
| Stateful mock (counters, sequences) | `JS` with `store` |
| Simulated latency | any, with `delay` |
| Single example | none |

---

## File Format

```yaml
apiVersion: mocks.microcks.io/v1alpha1
kind: APIMetadata
metadata:
  name: "Eligibility Check API"
  version: "1.0.0"
operations:
  "POST /eligibilities":
    delay: 200                 # optional, milliseconds
    dispatcher: JSON_BODY
    dispatcherRules: |-
      {
        "exp": "/driverAge",
        "operator": "range",
        "cases": {
          "[0;18[": "Underage driver",
          "[18;25]": "Young driver",
          "default": "Adult driver"
        }
      }
```

The snippets below give `dispatcher` and `dispatcherRules` only.

---

## FALLBACK

Tries a dispatcher, then answers `fallback` when nothing matches.

```yaml
dispatcher: FALLBACK
dispatcherRules: |-
  {
    "dispatcher": "URI_PARTS",
    "dispatcherRules": "driverId",
    "fallback": "Driver not found"
  }
```

Inner dispatcher: `URI_PARTS` for path params (`a && b`), `URI_PARAMS` for query params (`a && b`), `URI_ELEMENTS` for both (`path ?? query`).

---

## JSON_BODY

Rules are a JSON object. `exp` is a JSON Pointer (`/driver/category`), not a JSONPath.

| `operator` | `cases` keys |
|---|---|
| `equals` | the value |
| `range` | `[min;max]`; an outward bracket excludes the bound: `[0;18[` |
| `size` | `[min;max]`, on an array |
| `regexp` | the pattern |
| `presence` | `found`, `default` |

`default` answers everything else.

```yaml
dispatcher: JSON_BODY
dispatcherRules: |-
  {
    "exp": "/driver/category",
    "operator": "equals",
    "cases": {
      "STANDARD": "Standard driver",
      "HIGH_RISK": "High risk driver",
      "default": "Unknown category"
    }
  }
```

---

## JS

`dispatcherRules` is the script body: no function around it, it returns an example name.

| Call | Value |
|---|---|
| `mockRequest.getRequestContent()` | raw body, parse with `JSON.parse()` |
| `mockRequest.getURIParameter("driverId")` | path param |
| `mockRequest.getRequestHeader("x-api-version")[0]` | header value |
| `store.get(key)`, `store.put(key, value)`, `store.putWithTtl(key, value, seconds)`, `store.delete(key)` | state shared by the API's operations; string values, 10 s lifetime by default |

Several fields:

```yaml
dispatcher: JS
dispatcherRules: |-
  const body = JSON.parse(mockRequest.getRequestContent());
  if (body.driverAge < 18) return "Underage driver";
  if (body.vehicleType === "MOTORCYCLE" && body.driverAge < 21) return "Young motorcycle rider";
  return "Standard driver";
```

Header:

```yaml
dispatcher: JS
dispatcherRules: |-
  return mockRequest.getRequestHeader("x-api-version")[0] === "v2" ? "V2 response" : "V1 response";
```

State:

```yaml
dispatcher: JS
dispatcherRules: |-
  const calls = Number(store.get("calls") ?? "0") + 1;
  store.putWithTtl("calls", String(calls), 60);
  return calls === 1 ? "First check" : "Already checked";
```

---

## GROOVY

JVM image only (`microcks-uber:1.14.0`): the `-native` image answers 500. Prefer `JS`.

```yaml
dispatcher: GROOVY
dispatcherRules: |-
  def body = new groovy.json.JsonSlurper().parseText(mockRequest.requestContent)
  return body.driverAge < 18 ? "Underage driver" : "Adult driver"
```

---

## Debugging

- `400 The response … does not exist!`: the dispatcher returned a name or value no example holds. Compare names exactly (case, spaces).
- The first example answers every POST: the metadata was not applied. Check `metadata.name`, `metadata.version` and the operation key.
- `500` on every request: the examples were loaded as a main artifact.
- Script error: `docker logs {microcks-container-id}`.
- State differs between runs: the `store` value expired or tests share the container.
