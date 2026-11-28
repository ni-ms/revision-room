export const oneTimeProducts = [
  {
    productId: 'workshop-seat',
    name: 'Slide Studio workshop seat',
    amountCents: 2500,
    description: 'A seat for the invited learner in a Slide Studio workshop.',
  },
  {
    productId: 'tutoring-seat',
    name: 'Slide Studio tutoring seat',
    amountCents: 3500,
    description: 'A seat for the invited learner in a Slide Studio tutoring session.',
  },
] as const

export type ProductId = typeof oneTimeProducts[number]['productId']

export function isProductId(value: unknown): value is ProductId {
  return oneTimeProducts.some((product) => product.productId === value)
}
