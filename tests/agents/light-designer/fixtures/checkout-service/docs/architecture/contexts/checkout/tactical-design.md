<!-- markdownlint-disable-file -->
# Checkout — tactical design

- Aggregate **Order**: lines, total in integer cents, status (`placed`, `paid`, `cancelled`).
- Command **PlaceOrder**: turns a Basket into an Order.
- Repository **Orders**: `nextId`, `save`, `byId`.
