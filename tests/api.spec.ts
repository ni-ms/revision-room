import { test, expect } from '@playwright/test'

const privateActions = ['dashboard', 'room-open', 'invite-redeem', 'submit', 'feedback-publish', 'audio.token']

for (const action of privateActions) {
  test(`${action} requires a signed-in caller`, async ({ request }) => {
    const response = await request.post(`/api/actions/${action}`, { data: {} })
    expect(response.status()).toBe(401)
    expect(await response.json()).toMatchObject({ success: false, error: expect.any(String) })
  })
}

test('teaching materials and payment checkout require sign-in', async ({ request }) => {
  const materialId = crypto.randomUUID()
  const [material, checkout] = await Promise.all([
    request.get(`/api/revision/materials/${materialId}`),
    request.post('/_deepspace/charges/create', { data: {} }),
  ])
  expect(material.status()).toBe(401)
  expect(checkout.status()).toBe(401)
})

test('generic integration calls have no public route', async ({ request }) => {
  const response = await request.post('/api/integrations/livekit/token', { data: {} })
  expect(response.status()).toBe(404)
  expect(await response.json()).toMatchObject({ error: 'not_found' })
})
