import { expect, it, vi } from 'vitest'
import { classRecords } from '../../../support/records'
import { invokeProvider, ProviderFailure, providerMessage } from '@/providers/integration'
import { verifyProductEntitlement } from '@/providers/actions'

const sdk = vi.hoisted(() => ({
  apiWorkerFetch: vi.fn(),
  splitIntegrationEndpoint: vi.fn(() => ({ path: '/provider' })),
}))
vi.mock('deepspace/worker', () => ({
  ...sdk,
  computeHmacHex: async () => 'room',
  RECORD_NOT_FOUND: 'missing',
  normalizeApiError: () => ({ code: 'insufficient_credits' }),
}))

it('requires provider credentials and reports unavailable balances and network failures', async () => {
  const { env } = classRecords()
  const send = () => invokeProvider(env, 'email/send', { to: 'local@example.org' })
  await expect(send()).rejects.toMatchObject({ code: 'owner_auth_missing' })
  env.APP_OWNER_JWT = 'local'
  sdk.apiWorkerFetch.mockResolvedValueOnce(Response.json({ success: true, data: { sent: true } }))
  expect(await send()).toEqual({ sent: true })
  env.APP_IDENTITY_TOKEN = 'local-app'
  sdk.apiWorkerFetch.mockResolvedValueOnce(Response.json({ success: false }))
  await expect(send()).rejects.toMatchObject({ code: 'insufficient_credits' })
  expect(sdk.apiWorkerFetch.mock.lastCall?.[2].headers['x-app-identity-token']).toBe('local-app')
  sdk.apiWorkerFetch.mockRejectedValueOnce(new Error())
  await expect(send()).rejects.toBeInstanceOf(ProviderFailure)
  expect(providerMessage(new ProviderFailure('insufficient_credits'), 'retry')).toContain('credits')
  expect(providerMessage(new ProviderFailure('owner_auth_missing'), 'retry')).toContain('redeploy')
  expect(providerMessage(new Error(), 'retry')).toBe('retry')
})
it('checks the buyer purchase feed for the exact product and distinguishes missing purchases from service failure', async () => {
  const ctx = classRecords().context('learner')
  expect(await verifyProductEntitlement(ctx, 'other')).toBe(false)
  expect(await verifyProductEntitlement({ ...ctx, callerJwt: '' }, 'workshop-seat')).toBe(false)
  for (const bought of ['workshop-seat', 'tutoring-seat']) {
    sdk.apiWorkerFetch.mockResolvedValueOnce(Response.json({ purchases: [{ productId: bought }] }))
    expect(await verifyProductEntitlement(ctx, 'workshop-seat')).toBe(bought === 'workshop-seat')
  }
  for (const response of [Response.json({}), new Response(null, { status: 503 })]) {
    sdk.apiWorkerFetch.mockResolvedValueOnce(response)
    await expect(verifyProductEntitlement(ctx, 'workshop-seat')).rejects.toMatchObject({ status: 503 })
  }
})

it('binds audio credentials to the submitted version and handles unavailable service or exhausted quota', async () => {
  const app = classRecords()
  const ctx = app.context('learner', app.ref)
  const { providerActions } = await import('@/providers/actions')
  const audio = () => providerActions['audio.token'](ctx)
  await expect(audio()).rejects.toMatchObject({ status: 503 })
  app.env.APP_IDENTITY_TOKEN = 'local'
  ctx.env.PROVIDER_LEDGER = {
    idFromName: () => 'meter',
    get: () => ({
      fetch: async () => Response.json('limited'),
    }),
  } as unknown as typeof ctx.env.PROVIDER_LEDGER
  await expect(audio()).rejects.toMatchObject({ status: 429 })
  ctx.env.PROVIDER_LEDGER = {
    idFromName: () => 'meter',
    get: () => ({
      fetch: async () => Response.json('reserved'),
    }),
  } as unknown as typeof ctx.env.PROVIDER_LEDGER
  sdk.apiWorkerFetch.mockResolvedValueOnce(
    Response.json({ success: true, data: { token: 'local', url: 'wss://example.org', roomName: 'rr-room' } }),
  )
  expect(await audio()).toMatchObject({ roomName: 'rr-room', token: 'local' })
  sdk.apiWorkerFetch.mockResolvedValueOnce(
    Response.json({
      success: true,
      data: { token: 'local', url: 'wss://example.org', roomName: 'different' },
    }),
  )
  await expect(audio()).rejects.toMatchObject({ status: 502 })
})
