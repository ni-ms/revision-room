import { HTTPException } from 'hono/http-exception'
import type { Context, Hono } from 'hono'
import { lookupOwn, readBoundedBodyText, BodyTooLargeError } from 'deepspace/worker'
import { ZodError } from 'zod'
import type { AppContext } from '../../../worker'
import { providerActions } from '../../providers/actions'
import { reviewActions } from '../../review/actions'
import { coreActions } from '../core-actions'
import { RequestError, verifiedEmail, type Handler } from '../domain'
import { resolveAuth } from './auth-routes'

const actions: Record<string, Handler> = { ...coreActions, ...reviewActions, ...providerActions }

async function actionParams(request: Request): Promise<Record<string, unknown>> {
  const params: unknown = JSON.parse(await readBoundedBodyText(request, 512_000))
  if (!params || typeof params !== 'object' || Array.isArray(params)) throw new RequestError('Invalid request.')
  return params as Record<string, unknown>
}

function actionError(c: Context<AppContext>, name: string, error: unknown): Response {
  if (error instanceof RequestError || error instanceof HTTPException) {
    return c.json({ success: false, error: error.message }, error.status)
  }
  if (error instanceof ZodError) return c.json({ success: false, error: error.issues[0]?.message ?? 'Invalid request.' }, 400)
  if (error instanceof BodyTooLargeError) return c.json({ success: false, error: 'This request is too large.' }, 413)
  if (error instanceof SyntaxError) return c.json({ success: false, error: 'Invalid request.' }, 400)
  console.error(`[revision-action] ${JSON.stringify(name)} failed`, error)
  return c.json({ success: false, error: 'The workspace could not complete this request. Try again.' }, 503)
}

export function registerActionRoutes(app: Hono<AppContext>): void {
  app.post('/api/actions/:name', async (c) => {
    c.header('Cache-Control', 'no-store')
    const auth = await resolveAuth(c.req.raw, c.env)
    if (!auth) return c.json({ success: false, error: 'Sign in to continue.' }, 401)
    const name = c.req.param('name')
    const action = lookupOwn(actions, name)
    if (!action) return c.json({ success: false, error: 'Action not found.' }, 404)
    try {
      const data = await action({
        userId: auth.userId,
        name: auth.claims.name?.trim().slice(0, 160) || 'Member',
        email: verifiedEmail(auth.claims),
        params: await actionParams(c.req.raw),
        env: c.env,
        callerJwt: c.req.header('Authorization')!.slice(7),
        origin: new URL(c.req.url).origin,
      })
      return c.json({ success: true, data })
    } catch (error) {
      return actionError(c, name, error)
    }
  })
}
