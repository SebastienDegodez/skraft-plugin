# A journey across two components

`backend-a` takes an order and publishes `orders.placed`; `backend-b` consumes it and serves the invoice.

```
docs/contracts/
  order-to-invoice.arazzo.yaml
  backend-a/orders-api.yaml       POST /orders, operationId placeOrder
  backend-a/orders-events.yaml    channel orders.placed
  backend-b/invoices-api.yaml     GET /invoices/{orderId}, operationId getInvoice
```

```yaml
# docs/contracts/order-to-invoice.arazzo.yaml
arazzo: 1.1.0
info:
  title: Order to invoice
  version: 1.0.0
sourceDescriptions:
  - {name: orders, url: ./backend-a/orders-api.yaml, type: openapi}
  - {name: orderEvents, url: ./backend-a/orders-events.yaml, type: asyncapi}
  - {name: invoices, url: ./backend-b/invoices-api.yaml, type: openapi}
workflows:
  - workflowId: orderThenInvoice
    summary: A customer places an order, then reads its invoice
    inputs:
      type: object
      required: [customerId]
      properties:
        customerId: {type: string}
    steps:
      - stepId: placeOrder
        operationId: $sourceDescriptions.orders.placeOrder
        requestBody:
          contentType: application/json
          payload: {customerId: $inputs.customerId}
        successCriteria:
          - condition: $statusCode == 201
        outputs:
          orderId: $response.body#/orderId
      - stepId: orderPlaced
        channelPath: '{$sourceDescriptions.orderEvents.url}#/channels/orders.placed'
        action: receive
        timeout: 5000
        successCriteria:
          - condition: $message.payload#/orderId == $steps.placeOrder.outputs.orderId
      - stepId: readInvoice
        operationId: $sourceDescriptions.invoices.getInvoice
        parameters:
          - {name: orderId, in: path, value: $steps.placeOrder.outputs.orderId}
        successCriteria:
          - condition: $statusCode == 200
```

- `url`: relative to the Arazzo file.
- API step: `operationId`, with its source in front.
- Event step: `channelPath` and `action: receive`, always with a `timeout`.
- Values come from `inputs` or an earlier step's `outputs`, never a literal of one scenario.
