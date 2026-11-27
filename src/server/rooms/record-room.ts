import { MSG, RecordRoom } from 'deepspace/worker'
import type { Env } from '../../../worker'
import { schemas } from '../../schemas'
import { centralSchemas } from '../../schemas/revision'
import { providerSchemas } from '../../providers/schemas'
import { appScope, records, RequestError } from '../domain'
import { runDraftOperation } from './draft-operations'
import { enrollLearner } from './enrollment-operation'
import type { RoomCommand } from './room-operations'

const recordMessages = new Set<string>([MSG.SUBSCRIBE, MSG.UNSUBSCRIBE, MSG.USER_LIST, MSG.USER_UPDATE, MSG.LIST_SCHEMAS])

type RecordFrame = { type?: string; payload?: { collection?: string; fieldName?: string; recordId?: string } }

function isCollaborativeField(payload: RecordFrame['payload']) {
  const { collection, recordId, fieldName } = payload ?? {}
  if (collection === 'drafts') return recordId === 'draft' && fieldName === 'teamNotes'
  return collection === 'slides' && typeof recordId === 'string' && fieldName === 'speakerNotes'
}

function acceptsRecordFrame(message: string) {
  if (message.length > 32_000) return false
  let frame: RecordFrame | null
  try { frame = JSON.parse(message) } catch { return false }
  if (!frame?.type) return false
  const { type } = frame
  if (recordMessages.has(type)) return true
  const isYjsSubscription = type === MSG.YJS_JOIN || type === MSG.YJS_LEAVE
  return isYjsSubscription && isCollaborativeField(frame.payload)
}

export class AppRecordRoom extends RecordRoom<Env> {
  private pending: Promise<unknown> = Promise.resolve()
  protected override get debugRoutesEnabled() { return false }

  constructor(state: DurableObjectState, env: Env) {
    super(state, env, state.id.name === appScope(env)
      ? [schemas[0], ...centralSchemas, ...providerSchemas]
      : [...schemas, ...providerSchemas])
  }

  protected override async onConnect(...args: Parameters<RecordRoom<Env>['onConnect']>) {
    const attachment = await super.onConnect(...args)
    return { ...attachment, role: args[1].role === 'viewer' ? 'viewer' : 'member' }
  }

  override async webSocketMessage(ws: WebSocket, message: ArrayBuffer | string) {
    const accepted = typeof message === 'string' ? acceptsRecordFrame(message) : message.byteLength <= 512_000
    if (accepted) await super.webSocketMessage(ws, message)
  }

  override async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname !== '/revision-operation' || request.method !== 'POST') return super.fetch(request)
    const command = await request.json<RoomCommand>()
    const operation = this.pending.then(() => this.run(command))
    this.pending = operation.catch(() => undefined)
    try {
      return Response.json({ data: await operation })
    } catch (error) {
      if (error instanceof RequestError) return Response.json({ error: error.message }, { status: error.status })
      console.error('[revision-room] operation failed', error)
      return Response.json({ error: 'The workspace could not save this change. Try again.' }, { status: 503 })
    }
  }

  private run(command: RoomCommand) {
    const store = records((request) => super.fetch(request), command.userId)
    if (command.operation === 'enroll') return enrollLearner(store, this.env, command.userId, command.input)
    return runDraftOperation(store, this.sql, command)
  }
}
