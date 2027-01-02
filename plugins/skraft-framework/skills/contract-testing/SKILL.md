---
name: contract-testing
description: 'Use when writing or fixing an OpenAPI or AsyncAPI contract, an Arazzo journey across components, its Microcks examples (`.apiexamples.yaml`) or dispatcher metadata (`.apimetadata.yaml`), when a Microcks mock answers the wrong example, 400 or 500, when the contract lives in another repository, or when a component''s brief line says `contract testing: on`. Routes to the `contract-testing-<stack>` skill for the provider test.'
---

# Contract Testing

The contract is the source of truth: the mock serves it, the provider is tested against it.

```
DESIGN  <contracts>/{component}/{api}.yaml   OpenAPI 3.1 or AsyncAPI 2.6   main artifact
        <contracts>/{journey}.arazzo.yaml    Arazzo 1.1                    only when a journey crosses two contracts
DISTILL <details>/{api}.apiexamples.yaml     examples, from the Gherkin    secondary artifact
        <details>/{api}.apimetadata.yaml     which example answers         secondary artifact, only when needed
DELIVER test code, in the stack's skill
```

- `<contracts>`: the folder your brief names, else the `Contracts:` line of `AGENTS.md`, else `docs/contracts/`. Never a copy elsewhere.
- `{component}`: the provider, the one that serves the API or publishes the event; its root's last segment.
- `<details>`: `.copilot-tracking/skraft-plans/{projectSlug}/details/{date}/contracts/`. Same stem as the contract.
- Only DESIGN writes in `<contracts>`. A contract that lacks a field in DISTILL or DELIVER: blocked, naming the contract and the field.

## Contract

- One file per API, one per event stream. Write only the operations and events the stories use.
- `info.title` and `info.version` set; an `operationId` on each OpenAPI operation, unique in the file.
- Every field the consumer shows or sends, and every error its criteria observe, under the event model's names. `required` on what the consumer needs.
- No example values: DISTILL writes them from the Gherkin.
- Arazzo: one file per journey, steps in the order the user lives them. See [04-arazzo-journey.md](examples/04-arazzo-journey.md).
- With a shell and npm, check before your result; all three formats, and each Arazzo step against its source: `npx --yes @redocly/cli lint --extends=spec <files>`. Without, say `contracts not linted` in your summary.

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

- One example per response the scenarios need, errors included. An operation without one fails the provider test, `testStepResults` empty.
- POST, PUT: `request.body`, same form as `response.body`, and `request.headers` with `Content-Type: application/json`: without it the provider test sends none, and ASP.NET Core answers 415.
- Event: operation `SUBSCRIBE {channel}`, one `eventMessage` with its `payload`, no request or response. See [03-asyncapi-events.md](examples/03-asyncapi-events.md).
- Microcks answers 201 to a file it does not understand, then drops its examples. So call the mock once per example before relying on it.

## Metadata

Path and query params already route to their example. Write `.apimetadata.yaml` only to route on a body or a header, to answer an unknown value, or to reach the real backend:

| Need | Dispatcher |
|---|---|
| default answer | `FALLBACK` |
| one body field | `JSON_BODY` |
| several fields, header, state | `JS` |
| hosted Microcks: the real backend | `PROXY` |
| hosted Microcks: examples first, the real backend for the rest | `PROXY_FALLBACK` |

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
- [04-arazzo-journey.md](examples/04-arazzo-journey.md): a journey across two components.
