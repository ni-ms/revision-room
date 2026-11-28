import { apiWorkerFetch, readBoundedBodyText, type VerifyResult } from 'deepspace/worker'
import type { Context, Hono } from 'hono'
import { z } from 'zod'
import type { AppContext } from '../../../worker'
import { inviteId } from '../../providers/enrollment/invitations'
import { resolveAuth } from './auth-routes'
import { loadInvitation } from '../core-actions'
import { RequestError, verifiedEmail } from '../domain'

const checkoutInput = z.object({
  productId: z.enum(['workshop-seat', 'tutoring-seat']),
  returnUrl: z.url().max(2000),
  cancelUrl: z.url().max(2000),
  requestNonce: z.uuid(),
})

function billingHeaders(c: Context<AppContext>, auth: VerifyResult): Headers {
  const headers = new Headers({ Authorization: c.req.header('Authorization')!, 'Content-Type': 'application/json' })
  headers.set('x-user-id', auth.userId)
  if (c.env.APP_IDENTITY_TOKEN) {
    headers.set('x-app-identity-token', c.env.APP_IDENTITY_TOKEN)
    headers.set('x-app-id', c.env.DEEPSPACE_APP_ID)
  }
  return headers
}

async function validatedCheckout(c: Context<AppContext>, auth: VerifyResult) {
  const input = checkoutInput.parse(JSON.parse(await readBoundedBodyText(c.req.raw, 4000)))
  const { origin } = new URL(c.req.url)
  const returnUrl = new URL(input.returnUrl)
  const cancelUrl = new URL(input.cancelUrl)
  if (returnUrl.origin !== origin || cancelUrl.origin !== origin) {
    throw new RequestError('Return to Revision Room to start checkout.')
  }
  const token = returnUrl.searchParams.get('invite')
  if (!token || !/^[a-f0-9]{64}$/.test(token)) throw new RequestError('Open your paid invitation before starting checkout.', 403)
  const { invite } = await loadInvitation({ env: c.env, userId: auth.userId, email: verifiedEmail(auth.claims) }, await inviteId(token))
  if (!invite.paid || invite.productId !== input.productId) throw new RequestError('This invite does not include that seat.', 403)
  return {
    ...input,
    returnUrl: new URL('/home?view=class&checkout=returned', origin).href,
    cancelUrl: new URL('/home?view=class&checkout=canceled', origin).href,
  }
}

function checkoutError(c: Context<AppContext>, error: unknown): Response {
  if (error instanceof RequestError) return c.json({ error: error.message }, error.status)
  if (error instanceof z.ZodError || error instanceof SyntaxError) return c.json({ error: 'Open your paid invitation and try checkout again.' }, 400)
  return c.json({ error: 'Checkout is temporarily unavailable. Try again later.' }, 502)
}

async function createCheckout(c: Context<AppContext>): Promise<Response> {
  const auth = await resolveAuth(c.req.raw, c.env)
  if (!auth) return c.json({ error: 'Sign in to continue.' }, 401)
  try {
    const input = await validatedCheckout(c, auth)
    const appId = encodeURIComponent(c.env.DEEPSPACE_APP_ID)
    return await apiWorkerFetch(c.env, `/api/charges/create?appId=${appId}`, {
      method: 'POST',
      headers: billingHeaders(c, auth),
      body: JSON.stringify(input),
    })
  } catch (error) {
    return checkoutError(c, error)
  }
}

async function listPurchases(c: Context<AppContext>): Promise<Response> {
  if (c.req.method !== 'GET') return c.json({ error: 'not_found' }, 404)
  const auth = await resolveAuth(c.req.raw, c.env)
  if (!auth) return c.json({ error: 'Sign in to continue.' }, 401)
  const appId = encodeURIComponent(c.env.DEEPSPACE_APP_ID)
  return apiWorkerFetch(c.env, `/api/charges/me?appId=${appId}`, { headers: billingHeaders(c, auth) })
}

/** Only the documented browser billing endpoints can reach the platform. */
export function registerPlatformProxyRoutes(app: Hono<AppContext>): void {
  app.post('/_deepspace/charges/create', createCheckout)
  app.get('/_deepspace/charges/me', listPurchases)
  app.all('/_deepspace/*', (c) => c.json({ error: 'not_found' }, 404))
}
