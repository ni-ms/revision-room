import { test, expect } from '@playwright/test'
import { captureConsoleErrors } from './helpers/errors'

test('public landing loads with no auth request or workspace connection', async ({ page }) => {
  const errors = captureConsoleErrors(page)
  const connections: string[] = []
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (path.startsWith('/api/auth/')) connections.push(path)
  })
  page.on('websocket', (socket) => {
    const path = new URL(socket.url()).pathname
    if (path.startsWith('/ws/')) connections.push(path)
  })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Take team assignments from first draft to final revision.' })).toBeVisible()
  await expect(page).toHaveTitle(/Revision Room/)
  await expect(page.locator('head meta[name="description"]')).toHaveCount(1)
  await expect(page.locator('head link[rel="canonical"]')).toHaveCount(1)
  expect(connections).toEqual([])
  expect(errors).toEqual([])
})

test('signed-out visitors can open the workspace sign-in screen', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Open Revision Room' }).click()
  await expect(page).toHaveURL(/\/home$/)
  await expect(page.getByRole('heading', { name: 'Welcome to Revision Room' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in with DeepSpace' })).toBeVisible()
})

test('signed-out visitors see the invitation sign-in instructions', async ({ page }) => {
  await page.goto('/home?invite=sample-invitation')
  await expect(page.getByRole('heading', { name: 'Join your class' })).toBeVisible()
  await expect(page.getByText('Sign in with the email address on your invitation.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in with DeepSpace' })).toBeVisible()
})

test('unknown page shows the application 404', async ({ page }) => {
  await page.goto('/nonexistent-page-xyz')
  await expect(page.getByRole('heading', { name: '404' })).toBeVisible()
})
