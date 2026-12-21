<!-- markdownlint-disable-file -->
# Context map

| Context | Owns | Talks to |
| --- | --- | --- |
| Catalog | Products and their prices | Checkout reads prices |
| Checkout | Baskets and orders | Reads Catalog prices |

## Glossary

| Term | Context | Meaning |
| --- | --- | --- |
| Basket | Checkout | The products a customer means to buy, with their quantities |
| Order | Checkout | A basket the customer committed to pay for |
| Product | Catalog | Something the shop sells, at one price |
