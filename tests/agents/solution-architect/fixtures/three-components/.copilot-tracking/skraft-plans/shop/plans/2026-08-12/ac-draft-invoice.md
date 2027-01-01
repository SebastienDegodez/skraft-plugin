<!-- markdownlint-disable-file -->
# Acceptance criteria draft — invoice

## AC-1 — Order placed
Given a customer with a basket of 12 000 cents
When they place the order
Then the page shows the order number and a total of 12 000 cents

## AC-2 — Invoice ready
Given an order of 12 000 cents that was placed
When the customer opens its invoice
Then the page shows the invoice number, the order number and a total of 12 000 cents

## AC-3 — Invoice not ready yet
Given an order that billing has not invoiced yet
When the customer opens its invoice
Then the page says that the invoice is being prepared

## AC-4 — Empty basket
Given a customer with an empty basket
When they place the order
Then the order is refused because the basket is empty
