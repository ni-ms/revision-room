export const oneTimeProducts = [
  {
    productId: 'workshop-seat',
    name: 'Revision Room workshop seat',
    amountCents: 2500,
    description: 'A seat for the invited learner in a Revision Room workshop.',
  },
  {
    productId: 'tutoring-seat',
    name: 'Revision Room tutoring seat',
    amountCents: 3500,
    description: 'A seat for the invited learner in a Revision Room tutoring session.',
  },
] as const

export type ProductId = typeof oneTimeProducts[number]['productId']

export function isProductId(value: unknown): value is ProductId {
  return oneTimeProducts.some((product) => product.productId === value)
}
