import type { Draft } from '@/shared'
import { expect, it, vi } from 'vitest'
import { runDraftOperation } from '@/server/rooms/draft-operations'
import type { DraftCommand, RecordStore } from '@/server/rooms/room-operations'

vi.mock('deepspace/worker', () => ({ RECORD_NOT_FOUND: 'missing' }))

const draft: Draft = { progress: 'planning', order: ['a', 'b'] }

function room(current: Draft | null = draft, latest?: string) {
  const create = vi.fn()
  const update = vi.fn()
  const remove = vi.fn()
  const get = vi.fn(async (collection: string) => collection === 'drafts' ? current : null)
  const store = { create, update, remove, get } as unknown as RecordStore
  const sql = { exec: () => ({ toArray: () => latest ? [{ id: latest }] : [] }) } as unknown as SqlStorage
  type Input = { [K in DraftCommand['operation']]: Omit<Extract<DraftCommand, { operation: K }>, 'userId'> }[DraftCommand['operation']]
  const run = (command: Input) => runDraftOperation(store, sql, { ...command, userId: 'learner' })
  return { run, create, update, remove }
}

it('initializes the deck once and requires a draft for edits', async () => {
  const empty = room(null)
  const init = { operation: 'initialize-draft', input: { template: 'research' } } as const
  await expect(empty.run({ operation: 'add', input: {} })).rejects.toMatchObject({ status: 409 })
  await empty.run(init)
  expect(empty.create).toHaveBeenCalledTimes(4)
  expect(empty.create).toHaveBeenLastCalledWith('drafts', 'draft', { order: ['seed-1', 'seed-2', 'seed-3'], progress: 'planning' })
  const existing = room()
  await existing.run(init)
  expect(existing.create).not.toHaveBeenCalled()
})

it.each([['planning','drafting'], ['submitted','revising'], ['drafting','drafting'], ['revising','revising']] as const)('saves edits during %s', async (progress, next) => {
  const current = room({ ...draft, progress })
  await current.run({ operation: 'save', input: { slideId: 'a', title: '' } })
  expect(current.update).toHaveBeenCalledWith('slides','a',{ title: '' })
  await current.run({ operation: 'save', input: { slideId: 'a', body: 'updated' } })
  expect(current.update).toHaveBeenCalledWith('slides','a',{ body: 'updated' })
  if (next === progress) expect(current.update).toHaveBeenCalledTimes(2)
  else expect(current.update).toHaveBeenCalledWith('drafts','draft',{ progress: next })
})

it('appends and removes slides while preserving their order', async () => {
  const current = room()
  for (const kind of [undefined, 'Evidence']) {
    const added = await current.run({ operation: 'add', input: { kind } })
    expect(added).toMatchObject({ kind: kind ?? 'content', title: 'Untitled slide' })
    expect(current.update).toHaveBeenCalledWith('drafts','draft',{ order: ['a','b',expect.any(String)], progress: 'drafting' })
  }
  await current.run({ operation: 'remove', input: { slideId: 'a' } })
  expect(current.remove).toHaveBeenCalledWith('slides','a')
  expect(current.update).toHaveBeenLastCalledWith('drafts','draft',{ order: ['b'], progress: 'drafting' })
  await expect(current.run({ operation: 'save', input: { slideId: 'missing', title: 'Late edit' } })).rejects.toMatchObject({ status: 410 })
  await expect(current.run({ operation: 'remove', input: { slideId: 'missing' } })).rejects.toMatchObject({ status: 410 })
  await expect(room({ ...draft, order: ['a'] }).run({ operation: 'remove', input: { slideId: 'a' } })).rejects.toMatchObject({ status: 409 })
  await expect(room({ ...draft, order: Array.from({length: 40}, (_, i) => String(i)) }).run({ operation: 'add', input: {} })).rejects.toMatchObject({ status: 409 })
})

it('only accepts a permutation of the current slides', async () => {
  const current = room()
  for (const order of [['a'], ['a','a'], ['a','new']]) {
    await expect(current.run({ operation: 'reorder', input: { order } })).rejects.toMatchObject({ status: 409 })
  }
  expect(current.update).not.toHaveBeenCalled()
  await current.run({ operation: 'reorder', input: { order: ['b','a'] } })
  expect(current.update).toHaveBeenCalledWith('drafts','draft',{ order: ['b','a'], progress: 'drafting' })
})

it('checks the submission version before recording progress', async () => {
  const current = room(draft, 'latest')
  const update = (fromSubmissionId?: string) => current.run({ operation: 'progress', input: { progress: 'revising', fromSubmissionId } })
  expect(await update('old')).toBe(false)
  expect(current.update).not.toHaveBeenCalled()
  expect(await update('latest')).toBe(true)
  expect(await update()).toBe(true)
})

it('exports an empty deck and rejects unknown commands or stale versions', async () => {
  const current = room({ progress: 'submitted', order: [] })
  await expect(current.run({ operation: 'draft-export', input: {} })).resolves.toEqual({ teamNotes: '', slides: [] })
  await expect(current.run({ operation: 'submit', input: { requestId: 'request', name: 'Learner' } })).rejects.toMatchObject({ status: 409 })
  // An older client may send an operation outside the current TypeScript union.
  await expect(current.run({ operation: 'unknown', input: {} } as never)).rejects.toMatchObject({ status: 404 })
  await expect(room().run({ operation: 'progress', input: { progress: 'revising', fromSubmissionId: 'missing' } })).resolves.toBe(false)
})
