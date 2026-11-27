import type { Context, Hono } from 'hono'
import { authenticatedRoomRequest, type VerifyResult } from 'deepspace/worker'
import type { AppContext, Env } from '../../../worker'
import type { RoomRef } from '../../shared'
import { verifyAuthToken } from './auth-routes'
import { appScope, RequestError, requireWorkspace, roomRef } from '../domain'

const isUpgrade = (c: Context<AppContext>) => c.req.header('Upgrade')?.toLowerCase() === 'websocket'

function parseScope(scopeId: string): RoomRef | undefined {
  const parts = scopeId.split(':')
  const [prefix, assignmentId, teamId] = parts
  if (parts.length !== 3 || prefix !== 'revision') return
  const parsed = roomRef.safeParse({ assignmentId, teamId })
  return parsed.success ? parsed.data : undefined
}

async function connectTeamSocket(c: Context<AppContext>, scopeId: string, ref: RoomRef, auth: VerifyResult, namespace: DurableObjectNamespace) {
  try {
    const workspace = await requireWorkspace(c.env, auth.userId, ref)
    if (workspace.scopeId !== scopeId) return c.notFound()
    const role = workspace.role === 'learner' ? 'member' : 'viewer'
    const request = authenticatedRoomRequest(c.req.raw, auth, { role })
    return namespace.get(namespace.idFromName(workspace.scopeId)).fetch(request)
  } catch (error) {
    if (error instanceof RequestError) return new Response(error.message, { status: error.status })
    throw error
  }
}

function teamSocket(selectNamespace: (env: Env) => DurableObjectNamespace) {
  return async (c: Context<AppContext>) => {
    const scopeId = c.req.param('roomId')
    if (!scopeId || !isUpgrade(c)) return c.notFound()
    const ref = parseScope(scopeId)
    if (!ref) return c.notFound()
    const auth = await verifyAuthToken(c.req.query('token'), c.env)
    if (!auth) return new Response('Sign in to connect.', { status: 401 })
    return connectTeamSocket(c, scopeId, ref, auth, selectNamespace(c.env))
  }
}

export function registerRealtimeRoutes(app: Hono<AppContext>): void {
  const recordSocket = teamSocket((env) => env.RECORD_ROOMS)
  app.get('/ws/:roomId', (c) => {
    const scopeId = c.req.param('roomId')
    if (c.req.query('_deepspace_probe') === 'readiness' && !isUpgrade(c) && scopeId === appScope(c.env)) {
      return c.json({ ok: true, room: 'record', scopeId }, 200, { 'Cache-Control': 'no-store' })
    }
    return recordSocket(c)
  })
  app.get('/ws/canvas/:roomId', teamSocket((env) => env.CANVAS_ROOMS))
  app.get('/ws/presence/:roomId', teamSocket((env) => env.PRESENCE_ROOMS))
}
