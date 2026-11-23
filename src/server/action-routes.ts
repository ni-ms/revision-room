import { HTTPException } from 'hono/http-exception'
import type { Hono } from 'hono'
import { lookupOwn, readBoundedBodyText, BodyTooLargeError } from 'deepspace/worker'
import { ZodError } from 'zod'
import type { AppContext } from '../../worker'
import { providerActions } from '../providers/actions'
import { reviewActions } from '../review/actions'
import { coreActions } from './core-actions'
import { RequestError, verifiedEmail, type Handler } from './domain'
import { resolveAuth } from './http-routes'

const actions: Record<string, Handler> = { ...coreActions, ...reviewActions, ...providerActions }

export function registerActionRoutes(app: Hono<AppContext>): void {
  app.post('/api/actions/:name', async (c) => {
    c.header('Cache-Control', 'no-store')
    const auth = await resolveAuth(c.req.raw, c.env)
    if (!auth) return c.json({ success: false, error: 'Sign in to continue.' }, 401)
    const callerJwt = c.req.header('Authorization')!.slice(7)
    const name = c.req.param('name')
    const action = lookupOwn(actions, name)
    if (!action) return c.json({ success: false, error: 'Action not found.' }, 404)
    try {
      const params: unknown = JSON.parse(await readBoundedBodyText(c.req.raw, 512_000))
      if (!params || typeof params !== 'object' || Array.isArray(params)) throw new RequestError('Invalid request.')
      const { claims } = auth
      const email = verifiedEmail(claims)
      const data = await action({
        userId: auth.userId,
        name: claims.name?.trim().slice(0, 160) || 'Member',
        email,
        params: params as Record<string, unknown>,
        env: c.env,
        callerJwt,
        origin: new URL(c.req.url).origin,
      })
      return c.json({ success: true, data })
    } catch (error) {
      if (error instanceof RequestError || error instanceof HTTPException) return c.json({ success: false, error: error.message }, error.status)
      if (error instanceof ZodError) return c.json({ success: false, error: error.issues[0]?.message ?? 'Invalid request.' }, 400)
      if (error instanceof BodyTooLargeError) return c.json({ success: false, error: 'This request is too large.' }, 413)
      if (error instanceof SyntaxError) return c.json({ success: false, error: 'Invalid request.' }, 400)
      console.error(`[revision-action] ${JSON.stringify(name)} failed`, error)
      return c.json({ success: false, error: 'The workspace could not complete this request. Try again.' }, 503)
    }
  })
}
