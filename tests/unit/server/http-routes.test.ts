import { Hono } from 'hono'
import { beforeEach, expect, it, vi } from 'vitest'
import type { AppContext } from '../../../worker'
import { classRecords } from '../../support/records'
import { registerActionRoutes } from '@/server/routes/action-routes'
import { registerAuthRoutes, registerPlatformProxyRoutes, registerStaticRoutes } from '@/server/routes/http-routes'
import { registerRealtimeRoutes } from '@/server/routes/realtime-routes'
import { inviteId } from '@/providers/enrollment/invitations'

const sdk = vi.hoisted(() => ({
  verifyJwt: vi.fn(),
  apiWorkerFetch: vi.fn(),
  authWorkerFetch: vi.fn(),
  nativeAuthStart: vi.fn(),
  nativeAuthCallback: vi.fn(),
  nativeAuthExchange: vi.fn(),
  nativeAuthToken: vi.fn(),
  nativeAuthSignOut: vi.fn(),
  nativeAuthMe: vi.fn(),
}))
vi.mock('deepspace/worker', () => ({
  ...sdk,
  RECORD_NOT_FOUND: 'missing',
  SESSION_COOKIE: 'session',
  BodyTooLargeError: class extends Error {},
  readBoundedBodyText: (req: Request) => req.text(),
  lookupOwn: (table: Record<string, unknown>, key: string) =>
    Object.hasOwn(table, key) ? table[key] : undefined,
  isPlatformReservedPath: (path: string) => path === '/reserved',
  authenticatedRoomRequest: (_req: Request, _auth: unknown, options: object) =>
    new Request('https://local/socket', { method: 'POST', body: JSON.stringify(options) }),
}))
beforeEach(() => {
  vi.resetAllMocks()
  sdk.verifyJwt.mockResolvedValue({
    result: { userId: 'teacher', claims: { name: ' Instructor ', email: 'teacher@example.org' } },
  })
})
function setup() {
  const service = classRecords()
  const { env } = service
  env.AUTH_WORKER_URL = 'https://auth.example.org'
  const app = new Hono<AppContext>()
  registerAuthRoutes(app)
  registerActionRoutes(app)
  registerPlatformProxyRoutes(app)
  registerRealtimeRoutes(app)
  registerStaticRoutes(app)
  const request = (path: string, init?: RequestInit) =>
    Promise.resolve(app.request('https://class.example.org' + path, init, env))
  const post = (path: string, body: unknown) =>
    request(path, { method: 'POST', headers: { Authorization: 'Bearer test' }, body: JSON.stringify(body) })
  return { ...service, request, post }
}

it('returns structured action errors and a successful classroom result', async () => {
  const { request, post } = setup()
  const route = '/api/actions/class-create'
  expect((await request(route, { method: 'POST' })).status).toBe(401)
  expect((await post('/api/actions/missing', {})).status).toBe(404)
  for (const value of [null, [], 'text', { title: '' }]) expect((await post(route, value)).status).toBe(400)
  const malformed = await request(route, {
    method: 'POST',
    headers: { Authorization: 'Bearer test' },
    body: 'incomplete',
  })
  expect(await malformed.json()).toMatchObject({ success: false, error: 'Invalid request.' })
  const created = await post(route, { title: 'Seminar', description: '' })
  expect(await created.json()).toMatchObject({
    success: true,
    data: { title: 'Seminar', instructorId: 'teacher' },
  })
  expect(created.headers.get('Cache-Control')).toBe('no-store')
})

it('handles social login, web callbacks, and local sign-out during an auth outage', async () => {
  const { request } = setup()
  expect((await request('/api/auth/social-redirect')).status).toBe(400)
  const redirect = await request('/api/auth/social-redirect?provider=google')
  const url = new URL(redirect.headers.get('Location')!)
  expect(url.origin).toBe('https://auth.example.org')
  expect(url.searchParams.get('returnTo')).toBe('https://class.example.org')
  expect((await request('/api/auth/oauth-complete')).headers.has('set-cookie')).toBe(false)
  sdk.authWorkerFetch.mockResolvedValueOnce(new Response(null, { status: 400 }))
  expect((await request('/api/auth/oauth-complete?code=test')).headers.has('set-cookie')).toBe(false)
  sdk.authWorkerFetch.mockResolvedValueOnce(Response.json({ sessionToken: 'local-token' }))
  const login = await request('/api/auth/oauth-complete?code=test')
  expect(login.headers.get('set-cookie')).toContain('session=local-token')
  expect(login.headers.get('Location')).toBe('https://class.example.org/home')
  sdk.authWorkerFetch.mockRejectedValueOnce(new Error('offline'))
  expect((await request('/api/auth/sign-out', { method: 'POST' })).headers.get('set-cookie')).toContain(
    'Max-Age=0',
  )
})

it('routes native auth calls and scopes proxied cookies to the app', async () => {
  const { env, request } = setup()
  env.NATIVE_AUTH_REDIRECT_URIS = ' local://login, ,other://login '
  for (const [path, method, handler] of [
    ['native-start', 'GET', sdk.nativeAuthStart],
    ['native-exchange', 'POST', sdk.nativeAuthExchange],
    ['native-token', 'POST', sdk.nativeAuthToken],
    ['native-me', 'GET', sdk.nativeAuthMe],
    ['native-signout', 'POST', sdk.nativeAuthSignOut],
    ['oauth-complete?redirect_uri=local', 'GET', sdk.nativeAuthCallback],
  ] as const) {
    handler.mockResolvedValueOnce(new Response(path))
    expect(await (await request('/api/auth/' + path, { method })).text()).toBe(path)
  }
  expect(sdk.nativeAuthStart.mock.lastCall?.[2]).toEqual({
    allowedRedirectUris: ['local://login', 'other://login'],
  })
  sdk.authWorkerFetch.mockResolvedValueOnce(
    new Response('ok', { headers: { 'set-cookie': 'a=b; Domain=example.org; Secure' } }),
  )
  expect((await request('/api/auth/me')).headers.get('set-cookie')).toBe('a=b; Secure')
  sdk.authWorkerFetch.mockResolvedValueOnce(new Response('ok'))
  expect(await (await request('/api/auth/ok')).text()).toBe('ok')
})

it('starts checkout only for a matching invitation and maps both return paths back to the app', async () => {
  const { env, central, classId, request, post } = setup()
  const token = 'a'.repeat(64)
  const invitation = {
    email: 'buyer@example.org',
    paid: true,
    productId: 'workshop-seat',
    classId,
    expiresAt: '2099-01-01',
  }
  central('invitations').set(await inviteId(token), invitation)
  sdk.verifyJwt.mockResolvedValue({ result: { userId: 'buyer', claims: { email: invitation.email } } })
  const route = '/_deepspace/charges/create'
  const url = 'https://class.example.org/home?invite=' + token
  const fields = {
    productId: 'workshop-seat',
    returnUrl: url,
    cancelUrl: url,
    requestNonce: crypto.randomUUID(),
  }
  expect((await request(route, { method: 'POST' })).status).toBe(401)
  expect((await post(route, {})).status).toBe(400)
  expect((await post(route, { ...fields, cancelUrl: 'https://other.example/' })).status).toBe(400)
  expect((await post(route, { ...fields, returnUrl: 'https://class.example.org/' })).status).toBe(403)
  expect((await post(route, { ...fields, productId: 'tutoring-seat' })).status).toBe(403)
  env.APP_IDENTITY_TOKEN = 'test-app'
  sdk.apiWorkerFetch.mockResolvedValueOnce(Response.json({ accepted: true }))
  expect(await (await post(route, fields)).json()).toEqual({ accepted: true })
  expect(JSON.parse(sdk.apiWorkerFetch.mock.lastCall?.[2].body)).toMatchObject({
    returnUrl: 'https://class.example.org/home?view=class&checkout=returned',
    cancelUrl: 'https://class.example.org/home?view=class&checkout=canceled',
  })
  sdk.apiWorkerFetch.mockRejectedValueOnce(new Error('offline'))
  expect((await post(route, fields)).status).toBe(502)
  expect((await request('/_deepspace/charges/me')).status).toBe(401)
  sdk.apiWorkerFetch.mockResolvedValueOnce(Response.json({ purchases: [] }))
  expect(
    await (await request('/_deepspace/charges/me', { headers: { Authorization: 'Bearer test' } })).json(),
  ).toEqual({ purchases: [] })
})

it('serves real assets, the SPA shell, or a JSON missing-file response', async () => {
  const { env, request } = setup()
  const assets = vi.fn(async (req: Request) => {
    const path = new URL(req.url).pathname
    return ['/', '/_spa', '/file.css'].includes(path)
      ? new Response(path)
      : new Response(null, { status: 404 })
  })
  env.ASSETS = { fetch: assets } as unknown as typeof env.ASSETS
  expect(await (await request('/api/missing')).json()).toEqual({ error: 'not_found' })
  expect(assets).not.toHaveBeenCalled()
  for (const path of ['/missing.css', '/reserved']) expect((await request(path)).status).toBe(404)
  expect(await (await request('/file.css')).text()).toBe('/file.css')
  expect(await (await request('/class')).text()).toBe('/_spa')
  assets
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
  expect(await (await request('/class')).text()).toBe('/')
})

it('routes canvas and presence connections with the workspace role', async () => {
  const { env, ref, request } = setup()
  const stub = {
    idFromName: (s: string) => s,
    get: () => ({ fetch: async (req: Request) => Response.json(await req.json()) }),
  }
  env.CANVAS_ROOMS = stub as unknown as typeof env.CANVAS_ROOMS
  env.PRESENCE_ROOMS = stub as unknown as typeof env.PRESENCE_ROOMS
  const scope = 'revision:' + ref.assignmentId + ':' + ref.teamId
  expect((await request('/ws/app:test?_deepspace_probe=readiness')).status).toBe(200)
  expect((await request('/ws/' + scope)).status).toBe(404)
  const socket = (path: string) => request(path, { headers: { Upgrade: 'websocket' } })
  expect((await socket('/ws/invalid')).status).toBe(404)
  expect((await socket('/ws/' + scope)).status).toBe(401)
  expect(await (await socket('/ws/canvas/' + scope + '?token=test')).json()).toEqual({ role: 'viewer' })
  sdk.verifyJwt.mockResolvedValue({ result: { userId: 'learner', claims: {} } })
  expect(await (await socket('/ws/presence/' + scope + '?token=test')).json()).toEqual({ role: 'member' })
})
