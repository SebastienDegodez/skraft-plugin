# Events

```yaml
# contracts/eligibility-events.yaml
asyncapi: 2.6.0
info:
  title: Eligibility Events
  version: 1.0.0
defaultContentType: application/json
channels:
  eligibility.checked:
    subscribe:
      message:
        payload:
          type: object
          required: [eventId, driverId, eligible]
          properties:
            eventId: {type: string}
            driverId: {type: string}
            eligible: {type: boolean}
```

```yaml
# contracts/eligibility-events.apiexamples.yaml
apiVersion: mocks.microcks.io/v1alpha1
kind: APIExamples
metadata:
  name: "Eligibility Events"
  version: "1.0.0"
operations:
  "SUBSCRIBE eligibility.checked":
    "Eligible driver":
      eventMessage:
        payload: |
          {"eventId": "a1b2c3d4", "driverId": "DRV-001", "eligible": true}
    "Underage driver":
      eventMessage:
        payload: |
          {"eventId": "b2c3d4e5", "driverId": "DRV-YOUNG", "eligible": false}
```

The uber image alone imports events, it does not publish them. Publishing needs the async minion and a broker: `MicrocksContainersEnsemble` (Java), `MicrocksContainerEnsemble` (.NET), `withAsyncFeature()` and `withKafkaConnection(…)`.
