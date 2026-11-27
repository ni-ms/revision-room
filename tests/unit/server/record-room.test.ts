import { beforeEach, expect, it, vi } from 'vitest'
import { recordService } from '../../support/records'
import { AppRecordRoom } from '@/server/rooms/record-room'

const sdk = vi.hoisted(() => ({
  message: vi.fn(),
  fetch: vi.fn(),
  draft: vi.fn(),
  enroll: vi.fn(),
  types: Object.fromEntries(
    ['SUBSCRIBE', 'UNSUBSCRIBE', 'USER_LIST', 'USER_UPDATE', 'LIST_SCHEMAS', 'YJS_JOIN', 'YJS_LEAVE'].map(
      (type) => [type, type],
    ),
  ),
}))
vi.mock('deepspace/worker', () => ({
  MSG: sdk.types,
  RecordRoom: class {
    fetch(request: Request) {
      return sdk.fetch(request)
    }
    webSocketMessage(_socket: unknown, message: unknown) {
      sdk.message(message)
    }
  },
}))
vi.mock('@/schemas', () => ({ schemas: [] }))
vi.mock('@/schemas/revision', () => ({ centralSchemas: [] }))
vi.mock('@/providers/schemas', () => ({ providerSchemas: [] }))
vi.mock('@/server/rooms/draft-operations', () => ({ runDraftOperation: sdk.draft }))
vi.mock('@/server/rooms/enrollment-operation', () => ({ enrollLearner: sdk.enroll }))
import { RequestError } from '@/server/domain'

function setup(scope = 'room') {
  return new AppRecordRoom({ id: { name: scope } } as unknown as DurableObjectState, recordService().env)
}
beforeEach(() => vi.resetAllMocks())
it('forwards supported record subscriptions and collaborative field updates', async () => {
  const room = setup()
  const socket = {} as WebSocket
  const frames = [
    { type: 'SUBSCRIBE' },
    { type: 'YJS_JOIN', payload: { collection: 'drafts', recordId: 'draft', fieldName: 'teamNotes' } },
    { type: 'YJS_LEAVE', payload: { collection: 'slides', recordId: 'slide', fieldName: 'speakerNotes' } },
  ].map((frame) => JSON.stringify(frame))
  const binary = new ArrayBuffer(512000)
  for (const message of [...frames, binary]) await room.webSocketMessage(socket, message)
  expect(sdk.message.mock.calls.map(([message]) => message)).toEqual([...frames, binary])
  for (const message of [
    '{',
    'null',
    '{}',
    'x'.repeat(32001),
    new ArrayBuffer(512001),
    JSON.stringify({ type: 'unknown' }),
    JSON.stringify({ type: 'YJS_JOIN' }),
    JSON.stringify({ type: 'YJS_JOIN', payload: { collection: 'slides' } }),
    JSON.stringify({
      type: 'YJS_JOIN',
      payload: { collection: 'drafts', recordId: 'draft', fieldName: 'unknown' },
    }),
  ]) {
    await room.webSocketMessage(socket, message)
  }
  expect(sdk.message).toHaveBeenCalledTimes(4)
})
it('runs room operations in order and permits a retry after an earlier operation fails', async () => {
  const room = setup('app:test')
  let release!: () => void
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  sdk.draft.mockImplementationOnce(async () => {
    await pending
    throw new RequestError('Draft changed', 409)
  })
  sdk.enroll.mockResolvedValue(true)
  const post = (operation: string) =>
    room.fetch(
      new Request('https://local/revision-operation', {
        method: 'POST',
        body: JSON.stringify({ userId: 'learner', operation, input: {} }),
      }),
    )
  const first = post('save')
  const second = post('enroll')
  await vi.waitFor(() => expect(sdk.draft).toHaveBeenCalledOnce())
  expect(sdk.enroll).not.toHaveBeenCalled()
  release()
  expect((await first).status).toBe(409)
  expect(await (await second).json()).toEqual({ data: true })
  sdk.draft.mockRejectedValueOnce(new Error('storage unavailable'))
  expect((await post('save')).status).toBe(503)
})
