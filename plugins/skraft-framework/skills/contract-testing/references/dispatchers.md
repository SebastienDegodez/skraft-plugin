# Dispatchers

`.apimetadata.yaml`: same `metadata` and operation keys as the examples.

```yaml
apiVersion: mocks.microcks.io/v1alpha1
kind: APIMetadata
metadata:
  name: "Eligibility Check API"
  version: "1.0.0"
operations:
  "POST /eligibilities":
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

Every rule ends on an example name, spelled exactly as in the examples. The snippets below replace `dispatcher` and `dispatcherRules`.

## JSON_BODY

`exp` is a JSON Pointer (`/driver/category`), not a JSONPath.

| `operator` | `cases` keys |
|---|---|
| `equals` | the value |
| `range` | `[min;max]`, bracket turned outward to exclude: `[0;18[` |
| `regexp` | the pattern |
| `presence` | `found` |

`default` answers the rest. Always write it: without it, an unknown value gets the first example.

## FALLBACK

```yaml
dispatcher: FALLBACK
dispatcherRules: |-
  {"dispatcher": "URI_PARTS", "dispatcherRules": "driverId", "fallback": "Driver not found"}
```

`URI_PARTS`: path params. `URI_PARAMS`: query params. Several: `a && b`.

## PROXY

Every call goes to the real API; its answer comes back as is.

```yaml
dispatcher: PROXY
dispatcherRules: https://backend.example/api
```

The path and query of the operation are added to this URL. Headers are forwarded, `Authorization` included.

## PROXY_FALLBACK

Known cases from the examples, the rest from the real API:

```yaml
dispatcher: PROXY_FALLBACK
dispatcherRules: |-
  {
    "dispatcher": "JSON_BODY",
    "dispatcherRules": "{\"exp\": \"/driverAge\", \"operator\": \"range\", \"cases\": {\"[0;18[\": \"Underage driver\", \"default\": \"real API\"}}",
    "proxyUrl": "https://backend.example/api"
  }
```

- The inner `dispatcherRules` is a string, its quotes escaped.
- It proxies when the inner rule returns a name that no example has, here `real API`. Without `default`, or with a `JS` that returns nothing, the first example answers and the API is never called.
- Inner `dispatcher`: `URI_PARTS`, `URI_PARAMS`, `JSON_BODY`, `JS`.

Both proxies are for a hosted Microcks that must reach the real backend; the URL is the one Microcks reaches, from where it is hosted. Not for the Testcontainers ensemble: a real call makes tests depend on the network, and the DELIVER review blocks it.

## JS

The rule is the script body: no function around it, it returns the example name.

```yaml
dispatcher: JS
dispatcherRules: |-
  const body = JSON.parse(mockRequest.getRequestContent());
  if (mockRequest.getRequestHeader("x-api-version")[0] === "v2") return "V2 answer";
  return body.driverAge < 18 ? "Underage driver" : "Adult driver";
```

Path param: `mockRequest.getURIParameter("driverId")`.

State between calls, string values, kept 10 s unless given a lifetime:

```yaml
dispatcher: JS
dispatcherRules: |-
  const calls = Number(store.get("calls") ?? "0") + 1;
  store.putWithTtl("calls", String(calls), 60);
  return calls === 1 ? "First check" : "Already checked";
```

## Answer built from the request

In a response body or header: `{{ request.body/driver/age }}`, `{{ request.params[page] }}`, `{{ request.headers[x-request-id] }}`, `{{ uuid() }}`, `{{ now(yyyy-MM-dd) }}`.

## The mock answers wrong

| Symptom | Cause |
|---|---|
| 400 `The response … does not exist!` | no example has that name or that param value |
| first example for every POST | metadata not applied: name, version or operation key differs |
| first example where the proxy should answer | inner rule without a `default` naming no example |
| 500 everywhere | examples loaded as main artifact |
| 500 on one operation | `GROOVY` on the native image, or a script error: read the container log |
