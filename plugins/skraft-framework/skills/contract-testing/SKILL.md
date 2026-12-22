---
name: contract-testing
description: 'Use when writing or fixing an OpenAPI or AsyncAPI contract, its Microcks examples (`.apiexamples.yaml`) or dispatcher metadata (`.apimetadata.yaml`), when a Microcks mock answers the wrong example, 400 or 500, when the contract lives in another repository, or when a component''s brief line says `contract testing: on`. Routes to the `contract-testing-<stack>` skill for the provider test.'
---

# Contract Testing

The contract is the source of truth: the mock serves it, the provider is tested against it.

```
DESIGN  {api}.yaml               OpenAPI 3.1 or AsyncAPI 2.6   main artifact
DISTILL {api}.apiexamples.yaml   examples, from the Gherkin    secondary artifact
        {api}.apimetadata.yaml   which example answers         secondary artifact, only when needed
DELIVER test code, in the stack's skill
```

Folder: `.copilot-tracking/skraft-plans/{projectSlug}/details/{date}/contracts/`. Same file stem for the three.

## Provider test: which skill

Only for a component with `contract testing: on` in its brief, or without a brief `"contractTesting": true` in `skraft-config.json`. Absent means off: write no provider test. A mock of a downstream API still needs its contract and examples.

| Stack | Skill |
|---|---|
| dotnet | `contract-testing-dotnet` |
| java | `contract-testing-java` |
| python | `contract-testing-python` |
| react, typescript, javascript front end | none: it exposes no API, write no provider test |
| typescript, javascript back end | none: blocked |

Blocked: write nothing, write your result `blocked`, its summary naming the component, its stack and `unsupported_stack: no contract-testing skill`.

## Examples

```yaml
apiVersion: mocks.microcks.io/v1alpha1
kind: APIExamples
metadata:
  name: "Eligibility Check API"        # info.title
  version: "1.0.0"                     # info.version
operations:
  "GET /eligibilities/{driverId}":     # METHOD path, not the operationId
    "Eligible driver":                 # name of the Gherkin case
      request:
        parameters:                    # path and query params
          driverId: "DRV-001"
      response:
        status: "200"                  # a string
        mediaType: application/json
        body: |
          {"driverId": "DRV-001", "eligible": true}
```

- One example per response the scenarios need, errors included.
- POST, PUT: `request.body`, same form as `response.body`.
- Event: operation `SUBSCRIBE {channel}`, one `eventMessage` with its `payload`, no request or response. See [03-asyncapi-events.md](examples/03-asyncapi-events.md).
- Microcks answers 201 to a file it does not understand, then drops its examples. So call the mock once per example before relying on it.

## Metadata

Path and query params already route to their example. Write `.apimetadata.yaml` only to route on a body or a header, to answer an unknown value, or to reach the real API:

| Need | Dispatcher |
|---|---|
| default answer | `FALLBACK` |
| one body field | `JSON_BODY` |
| several fields, header, state | `JS` |
| the real API, outside automated tests | `PROXY` |
| examples first, the real API for the rest, outside automated tests | `PROXY_FALLBACK` |

`JS`, not `GROOVY`: Groovy answers 500 on the native image, the one skraft uses. Rules syntax: [dispatchers.md](references/dispatchers.md).

## Contract in another repository

Load it by URL, with the remote artifact methods of the stack's Microcks library. Do not copy it: a copy drifts. The stack skills give the call.

- Raw file URL, pinned to a tag or a commit, so a build does not change on its own.
- Examples kept beside it: remote too. Examples of this repository: local.
- Private repository: a Microcks secret, its token read from the environment.

## New contract version

`info.version`, `metadata.version` of both files and the version in the tests change in one commit, or the examples no longer load. Breaking change: major.

## Worked examples

- [01-openapi-path-parameter.md](examples/01-openapi-path-parameter.md): GET, 200 and 404, default answer.
- [02-openapi-js-dispatcher.md](examples/02-openapi-js-dispatcher.md): POST routed on its body.
- [03-asyncapi-events.md](examples/03-asyncapi-events.md): events.
