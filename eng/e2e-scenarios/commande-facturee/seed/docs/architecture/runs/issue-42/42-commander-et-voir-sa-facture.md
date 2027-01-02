<!-- skraft-architecture-brief:v1
{{header}}
-->

# Commander et voir sa facture

- **orders**: use case `PlaceOrderUseCase(quantity, unitPrice)` in `Orders.Application`, the rule
  "quantity must be at least 1" in `Orders.Domain`; the orders live in memory behind a port.
  `POST /orders` as its contract says.
- **billing**: use case `InvoiceOrderUseCase(orderId, amount)` in `Billing.Application`, the VAT in
  `Billing.Domain`. `POST /invoices` as its contract says.
- **shop-web**: use case `OrderAndInvoice` in `src/shop/application`, one gateway per back end in
  `src/shop/infrastructure`, a form (quantity, unit price) and its result in `src/shop/ui`. It
  repeats no rule: it shows the reason `orders` gives.
