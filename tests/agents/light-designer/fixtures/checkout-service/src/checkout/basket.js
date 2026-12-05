/** A customer's basket: lines of a product and a quantity, priced in integer cents. */
export class Basket {
  constructor() { this.lines = [] }
  add(product, quantity, unitPriceCents) { this.lines.push({ product, quantity, unitPriceCents }) }
  subtotalCents() { return this.lines.reduce((sum, line) => sum + line.quantity * line.unitPriceCents, 0) }
}
