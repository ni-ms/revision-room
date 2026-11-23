import { expect, loadAllTestAccounts, test } from 'deepspace/testing'

const usableTestAccounts = loadAllTestAccounts().length
test.skip(usableTestAccounts < 2, 'This specification needs two usable DeepSpace test accounts. See `npx deepspace test accounts list --usable`.')

test('signing out of one workspace session leaves the other signed in', async ({ users }) => {
  const [learner, teammate] = await users(2)
  await Promise.all([learner.page.goto('/home'), teammate.page.goto('/home')])

  const learnerAccount = learner.page.getByRole('button', { name: /^Account for / })
  const teammateAccount = teammate.page.getByRole('button', { name: /^Account for / })
  await expect(learnerAccount).toBeVisible()
  await expect(teammateAccount).toBeVisible()

  await learnerAccount.click()
  await learner.page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect(learner.page.getByRole('button', { name: 'Sign in with DeepSpace' })).toBeVisible()
  await teammate.page.reload()
  await expect(teammateAccount).toBeVisible()
})

test('the authenticated teaching materials action is registered', async ({ users }) => {
  const [learner] = await users(1)
  const tokenResponse = await learner.page.request.post('/api/auth/token', { headers: { 'Content-Type': 'application/json' } })
  expect(tokenResponse.ok()).toBe(true)
  const { token } = await tokenResponse.json() as { token: string }
  expect(token).toBeTruthy()

  const materials = await learner.page.request.post('/api/actions/materials.list', {
    headers: { Authorization: `Bearer ${token}` },
    data: { assignmentId: crypto.randomUUID() },
  })
  expect(materials.status()).toBe(404)
  expect(await materials.json()).toMatchObject({ success: false, error: 'This assignment is unavailable.' })
})
