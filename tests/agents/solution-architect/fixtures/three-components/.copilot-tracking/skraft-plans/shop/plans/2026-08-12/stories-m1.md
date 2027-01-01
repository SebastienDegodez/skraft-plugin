<!-- markdownlint-disable-file -->
# Milestone M1 — Invoice of an order

## Story: invoice

As a customer
I want to read the invoice of the order I just placed
So that I can claim my expenses at once

### Refined scope

- `shop-web` sends the order to `orders`.
- `orders` tells `billing` that an order is placed; `billing` never calls `orders` back.
- `shop-web` reads the invoice from `billing`.
- Payment is out of scope.

### Status

Refined and ready for design. RESEARCH is complete; nothing has been built.
