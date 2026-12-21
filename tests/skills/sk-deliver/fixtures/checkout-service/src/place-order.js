/** Places the order of a basket and returns it, ready to be paid. */
export const placeOrder = (orders, basket, customerId) => {
  const order = { id: orders.nextId(), customerId, lines: [...basket.lines], status: 'placed' }
  orders.save(order)
  return order
}
