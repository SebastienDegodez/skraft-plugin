# Context map

`shop-web` is a customer of `orders` and of `billing`, through their published contracts. The back
ends do not call each other: `shop-web` hands the order to `billing`.

## Glossary

| Term | Context | Meaning |
| --- | --- | --- |
| Order | orders | A quantity of one item at a unit price; its amount is quantity x unit price |
| Invoice | billing | The net amount of an order, its 20 % VAT and their total |
