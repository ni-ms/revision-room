// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { ActionError } from '@/app/client'
import { useCollaborativeText } from '@/learner/draft/notes'
import { useSlideEdits } from '@/learner/draft/draft-save'

const sdk = vi.hoisted(() => ({ call: vi.fn(), synced: true, canWrite: true }))
let doc: Y.Doc
vi.mock('deepspace', () => ({ useYjsField: () => ({ doc, synced: sdk.synced, canWrite: sdk.canWrite }) }))
vi.mock(import('@/app/client'), async (original) => ({ ...await original(), call: sdk.call }))
beforeEach(() => {
  doc = new Y.Doc()
  sdk.synced = true
  sdk.canWrite = true
  sdk.call.mockReset()
})
afterEach(() => {
  cleanup()
  doc.destroy()
})

it.each([
  ['Before 😀 after', 'Before 😁 after'],
  ['Before 😀 after', 'Before 🨀 after'],
  ['remove this word', 'remove word'],
  ['add word', 'add one word'],
])('changes the middle of %s without replacing the shared suffix', (before, after) => {
  const notes = doc.getText('teamNotes')
  notes.insert(0, before)
  const anchor = Y.createRelativePositionFromTypeIndex(notes, before.length - 1)
  const { result } = renderHook(() => useCollaborativeText('drafts', 'draft', 'teamNotes'))
  act(() => result.current.edit(after))
  expect(notes.toString()).toBe(after)
  expect(Y.createAbsolutePositionFromRelativePosition(anchor, doc)?.index).toBe(after.length - 1)
})
it('waits for sync and write permission and avoids identical changes', () => {
  sdk.synced = false
  const { result, rerender } = renderHook(() => useCollaborativeText('drafts', 'draft', 'teamNotes'))
  const changed = vi.fn()
  doc.on('update', changed)
  act(() => result.current.edit('offline'))
  sdk.synced = true
  sdk.canWrite = false
  rerender()
  act(() => result.current.edit('read-only'))
  sdk.canWrite = true
  rerender()
  act(() => result.current.edit(''))
  expect(changed).not.toHaveBeenCalled()
})
it('merges edits typed during a failed save and retries the latest values', async () => {
  let reject!: (error: Error) => void
  sdk.call
    .mockImplementationOnce(
      () =>
        new Promise((_resolve, fail) => {
          reject = fail
        }),
    )
    .mockResolvedValue(true)
  const { result } = renderHook(() => useSlideEdits('work', 'team'))
  act(() => result.current.edit('a', 'body', 'original'))
  let first!: Promise<void>
  act(() => {
    first = result.current.flush()
  })
  expect(result.current.flush()).toBe(first)
  act(() => {
    result.current.edit('a', 'body', 'latest')
    result.current.edit('a', 'title', 'new title')
  })
  await act(async () => {
    reject(new Error('Offline'))
    await expect(first).rejects.toThrow('Offline')
  })
  expect(result.current.preview.a).toEqual({ body: 'latest', title: 'new title' })
  await act(async () => {
    await result.current.flush()
  })
  expect(sdk.call).toHaveBeenLastCalledWith('draft-slide-save', {
    assignmentId: 'work',
    teamId: 'team',
    slideId: 'a',
    body: 'latest',
    title: 'new title',
  })
  expect(result.current.preview).toEqual({})
  expect(result.current.error).toBeNull()
})

it('drops edits to a deleted slide and finishes saving the rest of the deck', async () => {
  let reject!: (reason: Error) => void
  sdk.call.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail }))
    .mockResolvedValue(true)
  const { result } = renderHook(() => useSlideEdits('work', 'team'))
  act(() => result.current.edit('a', 'title', 'Original edit'))
  let saving!: Promise<void>
  act(() => { saving = result.current.flush() })
  act(() => {
    result.current.edit('b', 'title', 'Keep this change')
    result.current.edit('a', 'body', 'Typed before the deletion arrived')
  })
  await act(async () => {
    reject(new ActionError('Slide removed', 410))
    await saving
    await result.current.flush()
  })
  expect(sdk.call.mock.calls.map(([, input]) => input.slideId)).toEqual(['a', 'b'])
  expect(result.current).toMatchObject({ preview: {}, error: null, removedSlide: true })
  act(() => result.current.dismissRemoval())
  expect(result.current.removedSlide).toBe(false)
})
