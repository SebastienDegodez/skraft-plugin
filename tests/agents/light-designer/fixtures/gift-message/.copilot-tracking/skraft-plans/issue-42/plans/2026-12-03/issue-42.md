<!-- markdownlint-disable-file -->
# #42 — Gift message on an order

A customer buying a present wants to say who it is from.

## Acceptance criteria

- AC-1: Given a basket with at least one line, when the customer places the order with a gift message of at most 200 characters, then the order carries that message.
- AC-2: Given a gift message longer than 200 characters, when the customer places the order, then the order is refused with "Gift message too long" and nothing is placed.
- AC-3: Given no gift message, when the customer places the order, then the order carries none.
