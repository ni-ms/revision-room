// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { ActionError } from '@/app/client'
import { renderApp } from '../../support/render'
import { workspace } from '../../support/workspace'
import LearnerWorkspace from '@/learner/workspace'

const sdk = vi.hoisted(() => ({
  call: vi.fn(),
  ready: true,
  synced: true,
  status: 'ready',
  records: {} as Record<string, { recordId: string; data: object }[]>,
}))
const docs = new Map<string, Y.Doc>()
vi.mock(import('@/app/client'), async (original) => ({ ...await original(), call: sdk.call }))
vi.mock('deepspace', () => ({
  useRecordContext: () => ({ ready: sdk.ready }),
  useQuery: (collection: string) => ({ records: sdk.records[collection] ?? [], status: sdk.status }),
  usePresenceRoom: () => ({ connected: sdk.ready, peers: [{ userId: 'other', userName: 'Lee' }] }),
  useYjsField: (collection: string, id: string) => {
    const key = collection + '/' + id
    if (!docs.has(key)) docs.set(key, new Y.Doc())
    return { doc: docs.get(key), synced: sdk.synced, canWrite: sdk.ready }
  },
}))

const user = { id: 'learner', name: 'Alex' }
const button = (name: string) => screen.getByRole('button', { name })
const row = (recordId: string, data: object) => ({ recordId, data })

beforeEach(() => {
  docs.clear()
  sessionStorage.clear()
  Object.assign(sdk, { ready: true, synced: true, status: 'ready' })
  sdk.records = {
    drafts: [row('draft', { order: ['a', 'b'], progress: 'planning' })],
    slides: ['a', 'b'].map((id) => row(id, { title: 'Title ' + id, body: 'Main point', kind: 'Evidence' })),
  }
  sdk.call.mockReset().mockImplementation(async (action) => {
    if (action === 'materials.list') return []
    if (action === 'reminders.preference') return { enabled: false }
    if (action === 'submit') return { version: 1 }
    return true
  })
})

it('edits shared notes, saves a slide before submission, and retries the same version request', async () => {
  renderApp(<LearnerWorkspace workspace={workspace} user={user} />)
  await screen.findByText('No teaching materials yet.')
  fireEvent.change(screen.getByLabelText('Shared team notes'), { target: { value: 'Discuss the source' } })
  expect(docs.get('drafts/draft')?.getText('teamNotes').toString()).toBe('Discuss the source')
  fireEvent.click(button('Open team slides'))
  await screen.findByLabelText('Slide title')
  await waitFor(() => expect((screen.getByLabelText('Slide title') as HTMLInputElement).disabled).toBe(false))
  fireEvent.change(screen.getByLabelText('Slide type'), { target: { value: 'Plan' } })
  fireEvent.change(screen.getByLabelText('Slide title'), { target: { value: 'Revised title' } })
  fireEvent.change(screen.getByLabelText('Speaker notes'), { target: { value: 'Introduce the claim' } })
  fireEvent.click(button('Submit for review'))
  sdk.call.mockImplementation(async (action) => {
    if (action === 'submit') throw new Error('Connection interrupted')
    return true
  })
  fireEvent.click(button('Submit version'))
  await screen.findByText('Connection interrupted')
  const first = sdk.call.mock.calls.find(([action]) => action === 'submit')!
  expect(first[1]).toMatchObject({
    expectedNotes: { teamNotes: 'Discuss the source', speakerNotes: { a: 'Introduce the claim' } },
  })
  const actions = sdk.call.mock.calls.map(([action]) => action)
  expect(actions.indexOf('draft-slide-save')).toBeLessThan(actions.indexOf('submit'))
  expect(sdk.call).toHaveBeenCalledWith('draft-slide-save', {
    assignmentId: 'work',
    teamId: 'team',
    slideId: 'a',
    kind: 'Plan',
    title: 'Revised title',
  })
  sdk.call.mockResolvedValueOnce({ version: 1 })
  fireEvent.click(button('Retry submission'))
  await screen.findByText('Version 1 was submitted for review.')
  expect(
    sdk.call.mock.calls.filter(([action]) => action === 'submit').map(([, input]) => input.requestId),
  ).toEqual([first[1].requestId, first[1].requestId])
  expect(sessionStorage.length).toBe(0)
})

it('previews the deck with keyboard navigation and confirms a slide removal', async () => {
  renderApp(<LearnerWorkspace workspace={workspace} user={user} view="slides" />)
  fireEvent.click(button('Present preview'))
  const dialog = within(screen.getByRole('dialog'))
  const next = dialog.getByRole('button', { name: 'Next slide' })
  fireEvent.keyDown(next, { key: 'ArrowRight' })
  expect(dialog.getByText('Slide 2 of 2')).toBeTruthy()
  fireEvent.keyDown(next, { key: 'ArrowLeft' })
  expect(dialog.getByText('Slide 1 of 2')).toBeTruthy()
  fireEvent.click(dialog.getByRole('button', { name: 'Next slide' }))
  fireEvent.click(dialog.getByRole('button', { name: 'Previous slide' }))
  fireEvent.keyDown(next, { key: 'Escape' })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  fireEvent.click(button('Move slide down'))
  await waitFor(() =>
    expect(sdk.call).toHaveBeenCalledWith('draft-order', {
      assignmentId: 'work',
      teamId: 'team',
      order: ['b', 'a'],
    }),
  )
  fireEvent.click(button('Remove slide'))
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove slide' }))
  await waitFor(() =>
    expect(sdk.call).toHaveBeenCalledWith('draft-slide-remove', {
      assignmentId: 'work',
      teamId: 'team',
      slideId: 'a',
    }),
  )
})

it('keeps feedback on its submitted version while a newer version is awaiting review', async () => {
  const submittedAt = '2025-03-03T10:00:00Z'
  sdk.records.submissions = [
    row('first', { version: 1, submittedAt }),
    row('second', { version: 2, submittedAt }),
  ]
  sdk.records.feedback = [row('first', { submissionId: 'first', text: 'Cite your evidence' })]
  renderApp(<LearnerWorkspace workspace={workspace} user={user} />)
  expect(screen.getByText('Version 1 feedback')).toBeTruthy()
  expect(screen.getByText('Cite your evidence')).toBeTruthy()
  expect(screen.getByText('Version 2 is awaiting review.')).toBeTruthy()
  await screen.findByText('No teaching materials yet.')
})

it('disables submission until notes synchronize and shows connection failures', () => {
  sdk.ready = false
  sdk.synced = false
  sdk.status = 'error'
  renderApp(<LearnerWorkspace workspace={workspace} user={user} view="slides" />)
  expect(screen.getByText('Draft unavailable')).toBeTruthy()
  expect(screen.getByText('Connecting to teammates…')).toBeTruthy()
  expect((button('Submit for review') as HTMLButtonElement).disabled).toBe(true)
  expect((screen.getByLabelText('Speaker notes') as HTMLTextAreaElement).disabled).toBe(true)
})

it('shows pending review, scheduled dates and synchronization state for a submitted team draft', async () => {
  sdk.synced = false
  const date = '2026-11-01T12:00:00Z'
  sdk.records.drafts = [row('draft', { order: ['a'], progress: 'submitted' })]
  sdk.records.submissions = [row('first', { version: 1, submittedAt: date })]
  const scheduled = {
    ...workspace,
    assignment: { ...workspace.assignment, rubric: 'Use a primary source', sessionAt: date, dueAt: date },
  }
  renderApp(<LearnerWorkspace workspace={scheduled} user={user} />)
  expect(screen.getByText('Live session')).toBeTruthy()
  expect(screen.getByText('Due date')).toBeTruthy()
  expect(screen.getByText('Use a primary source')).toBeTruthy()
  expect(screen.getByText('Version 1 is waiting for instructor feedback.')).toBeTruthy()
  fireEvent.click(button('Revise team slides'))
  expect(screen.getByText('Connecting to shared team and speaker notes…')).toBeTruthy()
  fireEvent.click(button('Start revision'))
  await waitFor(() =>
    expect(sdk.call).toHaveBeenCalledWith('draft-progress', {
      assignmentId: 'work',
      teamId: 'team',
      progress: 'revising',
      fromSubmissionId: 'first',
    }),
  )
})

it('submits a changed draft with a fresh ID and recovers that attempt after another lost response', async () => {
  const key = 'revision-room:pending-submission:' + workspace.scopeId + ':' + user.id
  const oldId = crypto.randomUUID()
  sessionStorage.setItem(key, oldId)
  const attempted: string[] = []
  sdk.call.mockImplementation(async (action, input) => {
    if (action !== 'submit') return true
    expect(input.matchCurrentDraft).toBe(true)
    attempted.push(input.requestId)
    if (input.requestId === oldId) throw new ActionError('This ID belongs to an older draft.', 412)
    if (attempted.length === 2) throw new Error('Response lost')
    return { version: 2 }
  })
  const open = () => renderApp(<LearnerWorkspace workspace={workspace} user={user} view="slides" />)
  const first = open()
  fireEvent.click(button('Submit for review'))
  fireEvent.click(button('Submit version'))
  await screen.findByText('Response lost')
  const newId = sessionStorage.getItem(key)
  expect(newId).toBeTruthy()
  expect(newId).not.toBe(oldId)
  expect(attempted).toEqual([oldId, newId])
  first.unmount()
  open()
  fireEvent.click(button('Submit for review'))
  fireEvent.click(button('Submit version'))
  await screen.findByText('Version 2 was submitted for review.')
  expect(attempted).toEqual([oldId, newId, newId])
  expect(sessionStorage.getItem(key)).toBeNull()
})
