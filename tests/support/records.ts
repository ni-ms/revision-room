import type { Env } from '../../worker'
import type { ActionContext } from '../../src/server/domain'

// Stand-in for the SDK's record service. Actions still use the application's
// real authorization, validation, room selection and record serialization.
export function recordService() {
  type Data = Record<string, unknown>
  const rooms = new Map<string, Map<string, Map<string, Data>>>()
  function collection(scope: string, name: string) {
    const room = rooms.get(scope) ?? new Map<string, Map<string, Data>>()
    rooms.set(scope, room)
    const rows = room.get(name) ?? new Map<string, Data>()
    room.set(name, rows)
    return rows
  }
  const env = {
    DEEPSPACE_APP_ID: 'test',
    OWNER_USER_ID: 'teacher',
    APP_NAME: 'revision',
    RECORD_ROOMS: {
      idFromName: (scope: string) => scope,
      get: (scope: string) => ({
        fetch: async (request: Request) => {
          const { tool, params } = await request.json<{
            tool: string
            params: {
              collection: string
              recordId: string
              data: Data
              where?: Data
            }
          }>()
          const rows = collection(scope, params.collection)
          const id = params.recordId
          const existing = rows.get(id)
          let data: unknown
          switch (tool) {
            case 'records.get':
              if (!existing) return Response.json({ success: false, error: 'missing' })
              data = { record: { recordId: id, data: existing } }
              break
            case 'records.query':
              data = {
                records: [...rows]
                  .filter(([, row]) =>
                    Object.entries(params.where ?? {}).every(([key, value]) => row[key] === value),
                  )
                  .map(([recordId, data]) => ({ recordId, data })),
              }
              break
            case 'records.create':
              rows.set(id, params.data)
              break
            case 'records.update':
              if (!existing) throw new Error('Update of absent record')
              rows.set(id, { ...existing, ...params.data })
              break
            case 'records.delete':
              rows.delete(id)
              break
            default:
              throw new Error('Unexpected record operation: ' + tool)
          }
          return Response.json({ success: true, data })
        },
      }),
    },
  } as unknown as Env
  function context(userId: string, params: Data = {}): ActionContext {
    return {
      env,
      userId,
      name: userId,
      email: userId + '@example.org',
      params,
      origin: 'https://example.org',
      callerJwt: 'test',
    }
  }
  const central = (name: string) => collection('app:test', name)
  return { env, context, collection, central }
}

export function classRecords() {
  const service = recordService()
  const classId = crypto.randomUUID()
  const teamId = crypto.randomUUID()
  const assignmentId = crypto.randomUUID()
  const submissionId = crypto.randomUUID()
  const scope = 'revision:' + assignmentId + ':' + teamId
  service.central('classes').set(classId, { id: classId, instructorId: 'teacher', title: 'Seminar' })
  service.central('teams').set(teamId, { id: teamId, classId, name: 'Team' })
  service
    .central('assignments')
    .set(assignmentId, { id: assignmentId, classId, title: 'History', template: 'research' })
  service
    .central('memberships')
    .set(classId + ':learner', {
      classId,
      userId: 'learner',
      teamId,
      role: 'learner',
      email: 'learner@example.org',
    })
  const room = (name: string) => service.collection(scope, name)
  room('submissions').set(submissionId, { version: 1, slides: [], teamNotes: '' })
  return { ...service, classId, ref: { assignmentId, teamId, submissionId }, room }
}
