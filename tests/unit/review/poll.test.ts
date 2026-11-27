import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { pollReviewData } from '@/review/poll'

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('window', { setTimeout, clearTimeout })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('retries after a failure and stops when the receiver returns no delay', async () => {
  const failure = new Error('offline')
  const load = vi.fn().mockRejectedValueOnce(failure).mockResolvedValue('updated')
  const onError = vi.fn(() => 50)
  const receive = vi.fn(() => undefined)
  const stop = pollReviewData({ load, receive, onError })
  await vi.advanceTimersByTimeAsync(0)
  expect(onError).toHaveBeenCalledWith(failure)
  await vi.advanceTimersByTimeAsync(1000)
  expect(receive).toHaveBeenCalledWith('updated')
  expect(load).toHaveBeenCalledTimes(2)
  stop()
})

it('ignores a result that arrives after the screen unmounts', async () => {
  const receive = vi.fn(() => 100)
  const stop = pollReviewData({ load: async () => 'updated', receive, onError: vi.fn() })
  stop()
  await vi.advanceTimersByTimeAsync(100)
  expect(receive).not.toHaveBeenCalled()
})

it('cancels a scheduled refresh', async () => {
  const load = vi.fn().mockResolvedValue('updated')
  const stop = pollReviewData({ load, receive: () => 100, onError: vi.fn() })
  await vi.advanceTimersByTimeAsync(0)
  stop()
  await vi.advanceTimersByTimeAsync(100)
  expect(load).toHaveBeenCalledTimes(1)
})
