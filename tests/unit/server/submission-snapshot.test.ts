import type { Draft } from '@/shared'
import { expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import type { RecordStore, SubmitDraft } from '@/server/rooms/room-operations'
import { submitSnapshot } from '@/server/rooms/submission-snapshot'

vi.mock('deepspace/worker', () => ({ RECORD_NOT_FOUND: 'missing' }))

function setup(title = 'First slide') {
  const draft: Draft = { order: ['first'], progress: 'drafting' }
  const row = { title, kind: 'claim', body: 'Text' }
  const get = vi.fn(async (collection: string, id: string): Promise<unknown> =>
    collection === 'slides' && id === 'first' ? row : null)
  const create = vi.fn()
  const update = vi.fn()
  const store = { get, create, update } as unknown as RecordStore
  const notes = new Map<string, Uint8Array>()
  function writeNote(collection: string, id: string, field: string, text: string) {
    const doc = new Y.Doc()
    doc.getText(field).insert(0, text)
    notes.set([collection, id, field].join(':'), Y.encodeStateAsUpdate(doc))
    doc.destroy()
  }
  const sql = { exec: (_query: string, key: string) => ({
    toArray: () => notes.has(key) ? [{ state: notes.get(key) }] : [],
    one: () => ({ high: 3 }),
  }) } as unknown as SqlStorage
  const submit = (expectedNotes?: SubmitDraft['expectedNotes'], matchCurrentDraft = false) =>
    submitSnapshot(store, sql, draft, { requestId: 'request', name: 'Learner', expectedNotes, matchCurrentDraft })
  return { draft, get, create, update, submit, writeNote }
}

it('stores a versioned copy and acknowledges a retried request', async () => {
  const room = setup()
  room.writeNote('slides', 'first', 'speakerNotes', 'Explain')
  const saved = await room.submit({ teamNotes: '', speakerNotes: { first: 'Explain' } })
  expect(saved).toMatchObject({ id: 'request', version: 4, teamNotes: '', submittedBy: 'Learner', slides: [{ id: 'first', speakerNotes: 'Explain' }] })
  expect(room.update).toHaveBeenCalledWith('drafts', 'draft', { progress: 'submitted' })
  room.get.mockResolvedValueOnce(saved)
  expect(await room.submit()).toEqual(saved)
  expect(room.create).toHaveBeenCalledTimes(1)
})

it.each(['missing slide', 'empty deck', 'blank title', 'team conflict', 'speaker conflict', 'long team notes', 'long speaker notes'])('rejects %s before persisting a version', async reason => {
  const room = setup(reason === 'blank title' ? '  ' : 'Title')
  if (reason === 'missing slide') room.draft.order.push('missing')
  if (reason === 'empty deck') room.draft.order = []
  if (reason === 'long team notes') room.writeNote('drafts', 'draft', 'teamNotes', 'x'.repeat(100001))
  if (reason === 'long speaker notes') room.writeNote('slides', 'first', 'speakerNotes', 'x'.repeat(12001))
  const expected = reason === 'team conflict' ? { teamNotes: 'edited' }
    : reason === 'speaker conflict' ? { speakerNotes: { first: 'edited' } } : undefined
  await expect(room.submit(expected)).rejects.toMatchObject({ status: reason.startsWith('long') ? 413 : 409 })
  expect(room.create).not.toHaveBeenCalled()
  expect(room.update).not.toHaveBeenCalled()
})

it('accepts a submission when only team notes were edited', async () => {
  const room = setup()
  await expect(room.submit({ teamNotes: '' })).resolves.toMatchObject({ slides: [{ speakerNotes: '' }] })
})

it('recovers the same version only when its contents still match the current draft', async () => {
  const room = setup()
  const saved = await room.submit()
  const slide = saved.slides[0]
  const match = () => room.submit(undefined, true)
  room.get.mockResolvedValueOnce({ ...saved, slides: [{ ...slide, speakerNotes: undefined }] })
  expect(await match()).toMatchObject({ id: saved.id, version: saved.version })
  for (const changed of [
    { teamNotes: 'Changed notes' },
    { slides: [] },
    ...Object.keys(slide).map(field => ({ slides: [{ ...slide, [field]: 'different' }] })),
  ]) {
    room.get.mockResolvedValueOnce({ ...saved, ...changed })
    await expect(match()).rejects.toMatchObject({ status: 412 })
  }
  room.get.mockResolvedValueOnce(saved)
  await expect(room.submit({ teamNotes: 'Still syncing' }, true)).rejects.toMatchObject({ status: 409 })
  expect(room.create).toHaveBeenCalledTimes(1)
})
