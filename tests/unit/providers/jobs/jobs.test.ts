import { beforeEach, expect, it, vi } from 'vitest'
import type { Job, JobContext } from 'deepspace/worker'
import { classRecords } from '../../../support/records'
import { checklistStatus, requestChecklist, runJob } from '@/providers/jobs/jobs'

const external = vi.hoisted(() => ({
  enqueueJob: vi.fn(),
  acquirePractice: vi.fn(),
  releasePractice: vi.fn(),
  consume: vi.fn(),
  invokeProvider: vi.fn(),
}))
vi.mock('deepspace/worker', () => ({ RECORD_NOT_FOUND: 'missing', enqueueJob: external.enqueueJob }))
vi.mock('@/providers/jobs/ledger', () => external)
vi.mock('@/providers/integration', () => ({
  invokeProvider: external.invokeProvider,
  providerMessage: (_: unknown, fallback: string) => fallback,
}))

beforeEach(() => {
  vi.resetAllMocks()
  external.acquirePractice.mockResolvedValue(true)
  external.consume.mockResolvedValue('reserved')
  external.invokeProvider.mockResolvedValue({
    choices: [{ message: { content: '["  Explain your source  "]' } }],
  })
})

function setup() {
  const app = classRecords()
  const ctx = app.context('teacher', app.ref)
  const id = app.ref.submissionId
  const feedback = app.room('feedback')
  feedback.set(id, { text: 'Explain', publishedAt: new Date().toISOString() })
  const jobs = app.room('practice_jobs')
  const request = () => requestChecklist(ctx)
  const status = () => checklistStatus(ctx)
  const progress = vi.fn()
  const jobContext = { progress, signal: new AbortController().signal } as unknown as JobContext
  const job = () =>
    ({
      type: 'practice-checklist',
      payload: external.enqueueJob.mock.lastCall?.[3],
      enqueuedBy: 'teacher',
    }) as Job
  const run = (input = job()) => runJob(input, jobContext, app.env)
  return { id, request, run, job, status, progress, jobs, feedback }
}

it('queues one attempt, converts model output into steps, and invalidates suggestions after feedback changes', async () => {
  const app = setup()
  expect(await app.status()).toBeNull()
  expect(await app.request()).toMatchObject({ status: 'queued' })
  expect(await app.request()).toMatchObject({ status: 'queued' })
  expect(external.enqueueJob).toHaveBeenCalledOnce()
  expect(await app.run()).toEqual({ ready: true })
  expect(app.progress.mock.calls.map(([fraction]) => fraction)).toEqual([0.25, 1])
  expect(await app.status()).toEqual({ status: 'ready', items: ['Explain your source'] })
  expect(await app.request()).toEqual(await app.status())
  expect(await app.run()).toEqual({ stale: true })
  app.feedback.set(app.id, { text: 'New feedback', publishedAt: new Date().toISOString() })
  expect(await app.status()).toBeNull()
  expect(await app.request()).toMatchObject({ status: 'queued' })
  expect(external.enqueueJob).toHaveBeenCalledTimes(2)
})

it('makes interrupted attempts retryable and handles competing requests and an unavailable queue', async () => {
  const app = setup()
  app.jobs.set(app.id, { status: 'running', startedAt: '2000-01-01', feedback: 'Explain' })
  expect(await app.status()).toMatchObject({ status: 'failed' })
  external.acquirePractice.mockResolvedValueOnce(false)
  expect(await app.request()).toMatchObject({ status: 'queued' })
  expect(external.enqueueJob).not.toHaveBeenCalled()
  external.enqueueJob.mockRejectedValueOnce(new Error('queue unavailable'))
  await expect(app.request()).rejects.toMatchObject({ status: 503 })
  expect(external.releasePractice).toHaveBeenCalledOnce()
  expect(await app.status()).toMatchObject({ status: 'failed' })
  app.feedback.delete(app.id)
  await expect(app.request()).rejects.toThrow(/Publish written feedback/)
})

it.each(['limited', 'duplicate', 'changed feedback', 'empty result', 'invalid JSON', 'invalid steps'])(
  'records a failed attempt after %s and releases the lease',
  async (reason) => {
    const app = setup()
    await app.request()
    if (reason === 'limited' || reason === 'duplicate') external.consume.mockResolvedValue(reason)
    if (reason === 'changed feedback') app.feedback.delete(app.id)
    if (reason === 'empty result') external.invokeProvider.mockResolvedValue({})
    if (reason === 'invalid JSON')
      external.invokeProvider.mockResolvedValue({ choices: [{ message: { content: 'bad' } }] })
    if (reason === 'invalid steps')
      external.invokeProvider.mockResolvedValue({ choices: [{ message: { content: '[]' } }] })
    await expect(app.run()).rejects.toThrow()
    expect(app.jobs.get(app.id)).toMatchObject({ status: 'failed', error: expect.any(String) })
    expect(external.releasePractice).toHaveBeenCalledOnce()
  },
)

it('discards superseded work without overwriting a newer attempt', async () => {
  const app = setup()
  await app.request()
  external.invokeProvider.mockImplementation(async () => {
    app.jobs.set(app.id, { attemptId: 'replacement', status: 'queued' })
    return { choices: [{ message: { content: '["New step"]' } }] }
  })
  expect(await app.run()).toEqual({ stale: true })
  expect(app.jobs.get(app.id)).toEqual({ attemptId: 'replacement', status: 'queued' })
  const job = app.job()
  await expect(app.run({ ...job, type: 'unknown' })).rejects.toThrow(/Unsupported/)
  await expect(app.run({ ...job, enqueuedBy: 'other' })).rejects.toThrow(/instructor/)
})
