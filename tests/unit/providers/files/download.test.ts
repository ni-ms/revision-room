// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { downloadResponse } from '@/providers/files/file-client'

vi.mock('deepspace', () => ({ getAuthToken: vi.fn() }))
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
it.each([
  [null, 'reviewed.html'],
  ['attachment; filename="plain.txt"', 'reviewed.html'],
  ["attachment; filename*=UTF-8''S%C3%A9minar.txt", 'Séminar.txt'],
])('downloads with the correct name for %s and releases its temporary URL', async (header, expected) => {
  vi.useFakeTimers()
  const revokeObjectURL = vi.fn()
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:local', revokeObjectURL })
  let filename = ''
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    filename = this.download
  })
  const headers = new Headers()
  if (header) headers.set('Content-Disposition', header)
  await downloadResponse(new Response('content', { headers }), 'reviewed.html')
  expect(filename).toBe(expected)
  expect(revokeObjectURL).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1000)
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:local')
})
