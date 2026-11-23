import type { Context, Hono } from 'hono'
import { authenticatedRoomRequest, verifyJwt } from 'deepspace/worker'
import type { AppContext, Env } from '../../worker'
import { appScope, RequestError, requireWorkspace, roomRef } from './domain'

function teamSocket(selectNamespace: (env: Env) => DurableObjectNamespace, param: string) {
  return async (c: Context<AppContext>) => {
    const scopeId = c.req.param(param)
    if (!scopeId || c.req.header('Upgrade')?.toLowerCase() !== 'websocket') return c.notFound()
    const [prefix, assignmentId, teamId, extra] = scopeId.split(':')
    const parsed = roomRef.safeParse({ assignmentId, teamId })
    if (prefix !== 'revision' || extra !== undefined || !parsed.success) return c.notFound()
    const token = c.req.query('token')
    const auth = token ? (await verifyJwt({ publicKey: c.env.AUTH_JWT_PUBLIC_KEY, issuer: c.env.AUTH_JWT_ISSUER }, token)).result : null
    if (!auth) return new Response('Sign in to connect.', { status: 401 })
    try {
      const workspace = await requireWorkspace(c.env, auth.userId, parsed.data)
      if (workspace.scopeId !== scopeId) return c.notFound()
      const request = authenticatedRoomRequest(c.req.raw, auth, { role: workspace.role === 'learner' ? 'member' : 'viewer' })
      const namespace = selectNamespace(c.env)
      return namespace.get(namespace.idFromName(workspace.scopeId)).fetch(request)
    } catch (error) {
      if (error instanceof RequestError) return new Response(error.message, { status: error.status })
      throw error
    }
  }
}

export function registerRealtimeRoutes(app: Hono<AppContext>): void {
  const recordSocket = teamSocket((env) => env.RECORD_ROOMS, 'roomId')
  app.get('/ws/:roomId', (c) => {
    const scopeId = c.req.param('roomId')
    if (c.req.query('_deepspace_probe') === 'readiness' && c.req.header('Upgrade')?.toLowerCase() !== 'websocket' && scopeId === appScope(c.env)) {
      return c.json({ ok: true, room: 'record', scopeId }, 200, { 'Cache-Control': 'no-store' })
    }
    return recordSocket(c)
  })
  app.get('/ws/canvas/:roomId', teamSocket((env) => env.CANVAS_ROOMS, 'roomId'))
  app.get('/ws/presence/:roomId', teamSocket((env) => env.PRESENCE_ROOMS, 'roomId'))
}
