import { RECORD_NOT_FOUND, type JwtClaims } from 'deepspace/worker'
import { z } from 'zod'
import type { Env } from '../../worker'
import { scopeFor, type Assignment, type Classroom, type Role, type RoomRef, type Team, type Workspace } from '../shared'

export interface ActionContext {
  userId: string
  name: string
  email?: string
  params: Record<string, unknown>
  env: Env
  callerJwt: string
  origin: string
}

export type Handler = (ctx: ActionContext) => Promise<unknown>

export class RequestError extends Error {
  constructor(message: string, readonly status: 400 | 401 | 403 | 404 | 409 | 410 | 412 | 413 | 429 | 502 | 503 = 400) {
    super(message)
  }
}

export function verifiedEmail(claims: JwtClaims) {
  if (claims.emailVerified === false || claims.email_verified === false) return undefined
  return typeof claims.email === 'string' ? claims.email.toLowerCase() : undefined
}

export const id = z.uuid()
export const roomRef = z.object({ assignmentId: id, teamId: id })
export const parse = <T>(schema: z.ZodType<T>, data: unknown): T => {
  const result = schema.safeParse(data)
  if (!result.success) throw new RequestError(result.error.issues[0]?.message ?? 'Invalid request.')
  return result.data
}

export interface Membership {
  classId: string
  userId: string
  teamId: string
  role: 'learner'
  name: string
  email: string
  reminders: boolean
}

export const appScope = (env: Env) => `app:${env.DEEPSPACE_APP_ID}`
export const membershipId = (classId: string, userId: string) => `${classId}:${userId}`

type RecordEnvelope<T> = { recordId: string; data: T }
type ToolResponse<T> = { success: true; data: T } | { success: false; error: string }

export function roomStub(env: Env, scopeId: string) {
  return env.RECORD_ROOMS.get(env.RECORD_ROOMS.idFromName(scopeId))
}

export function records(fetcher: (request: Request) => Promise<Response>, userId: string) {
  async function execute<T>(tool: string, params: object): Promise<T | null> {
    const response = await fetcher(new Request('https://internal/api/tools/execute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': userId, 'X-App-Action': 'true' },
      body: JSON.stringify({ tool, params }),
    }))
    const result = await response.json<ToolResponse<T>>()
    if (result.success) return result.data
    if (tool === 'records.get' && result.error === RECORD_NOT_FOUND) return null
    console.error(`[records] ${tool}: ${result.error}`)
    throw new RequestError('The workspace could not save or read its data. Try again.', 503)
  }

  return {
    async get<T>(collection: string, recordId: string): Promise<T | null> {
      const result = await execute<{ record: RecordEnvelope<T> }>('records.get', { collection, recordId })
      return result?.record.data ?? null
    },
    async list<T>(collection: string, where?: object): Promise<Array<T & { id: string }>> {
      const out: Array<T & { id: string }> = []
      let offset: number | undefined = 0
      do {
        const page: { records: RecordEnvelope<T>[]; nextOffset?: number } | null = await execute('records.query', {
          collection, where, offset, limit: 100,
        })
        if (!page) break
        out.push(...page.records.map(({ recordId, data }) => ({ ...data, id: recordId })))
        offset = page.nextOffset
      } while (offset !== undefined)
      return out
    },
    async create(collection: string, recordId: string, data: object): Promise<void> {
      await execute('records.create', { collection, recordId, data })
    },
    async update(collection: string, recordId: string, data: object): Promise<void> {
      await execute('records.update', { collection, recordId, data })
    },
    async remove(collection: string, recordId: string): Promise<void> {
      await execute('records.delete', { collection, recordId })
    },
  }
}

export function room(env: Env, userId: string, scopeId: string) {
  const stub = roomStub(env, scopeId)
  return records((request) => stub.fetch(request), userId)
}

export const central = (env: Env, userId: string) => room(env, userId, appScope(env))

export function canInstruct({ env, userId, email }: Pick<ActionContext, 'env' | 'userId' | 'email'>) {
  if (userId === env.OWNER_USER_ID) return true
  if (!email) return false
  return (env.INSTRUCTOR_EMAILS ?? '').split(',').some((value) => value.trim().toLowerCase() === email.toLowerCase())
}

export function requireInstructor(ctx: ActionContext) {
  if (!canInstruct(ctx)) throw new RequestError('Ask the app owner to enable your instructor account.', 403)
}

export async function requireClass(env: Env, userId: string, classId: string, role?: Role): Promise<Classroom> {
  const store = central(env, userId)
  const classroom = await store.get<Classroom>('classes', classId)
  if (!classroom) throw new RequestError('This class is unavailable.', 404)
  if (classroom.instructorId === userId && role !== 'learner') return classroom
  if (role !== 'instructor' && await store.get<Membership>('memberships', membershipId(classId, userId))) return classroom
  throw new RequestError('You do not have access to this class.', 403)
}

export async function requireWorkspace(env: Env, userId: string, ref: RoomRef, role?: Role): Promise<Workspace> {
  const store = central(env, userId)
  const [assignment, team] = await Promise.all([
    store.get<Assignment>('assignments', ref.assignmentId),
    store.get<Team>('teams', ref.teamId),
  ])
  if (!assignment || !team || team.classId !== assignment.classId) throw new RequestError('This workspace is unavailable.', 404)
  const classroom = await requireClass(env, userId, team.classId, role)
  const actualRole = classroom.instructorId === userId ? 'instructor' : 'learner'
  if (role && role !== actualRole) throw new RequestError('Your class role does not allow this action.', 403)
  if (actualRole === 'learner') {
    const membership = await store.get<Membership>('memberships', membershipId(team.classId, userId))
    if (membership?.teamId !== team.id) throw new RequestError('This workspace is private to its team.', 403)
  }
  return { assignment, team, classroom, role: actualRole, scopeId: scopeFor(assignment.id, team.id) }
}

export async function internalOperation<T>(ctx: Pick<ActionContext, 'env' | 'userId'>, scopeId: string, operation: string, input: object): Promise<T> {
  const response = await roomStub(ctx.env, scopeId).fetch('https://internal/revision-operation', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: ctx.userId, operation, input }),
  })
  const result = await response.json<{ data: T } | { error: string }>()
  if ('error' in result) throw new RequestError(result.error, response.status as RequestError['status'])
  return result.data
}
