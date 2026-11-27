import { afterEach, expect, it, vi } from 'vitest'
import { call } from '@/app/client'
import { fileRequest } from '@/providers/files/file-client'

const token = vi.hoisted(() => vi.fn())
vi.mock('deepspace', () => ({ getAuthToken: token }))
afterEach(() => vi.unstubAllGlobals())

it('requires sign-in before sending an action or file request', async () => {
  token.mockResolvedValue(null)
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  await expect(call('dashboard')).rejects.toMatchObject({ status: 401 })
  await expect(fileRequest('/file')).rejects.toThrow('Sign in')
  expect(fetch).not.toHaveBeenCalled()
})
it('sends authenticated action inputs and preserves server or fallback errors', async () => {
  token.mockResolvedValue('local')
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  fetch.mockResolvedValueOnce(Response.json({ success: true, data: { version: 2 } }))
  expect(await call('submit', { requestId: 'same' })).toEqual({ version: 2 })
  expect(fetch).toHaveBeenCalledWith(
    '/api/actions/submit',
    expect.objectContaining({
      method: 'POST',
      body: '{"requestId":"same"}',
      headers: expect.objectContaining({ Authorization: 'Bearer local' }),
    }),
  )
  fetch.mockResolvedValueOnce(Response.json({ success: false, error: 'Draft changed' }, { status: 409 }))
  await expect(call('submit')).rejects.toMatchObject({ status: 409, message: 'Draft changed' })
  fetch.mockResolvedValueOnce(new Response('Service offline', { status: 503 }))
  await expect(call('submit')).rejects.toMatchObject({
    status: 503,
    message: expect.stringContaining('Try again'),
  })
  fetch.mockResolvedValueOnce(Response.json({ success: false, error: 'Try later' }))
  await expect(call('submit')).rejects.toThrow('Try later')
})
it('returns successful file responses and handles non-JSON failures', async () => {
  token.mockResolvedValue('local')
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  fetch.mockResolvedValueOnce(new Response('document'))
  expect(await (await fileRequest('/file')).text()).toBe('document')
  fetch.mockResolvedValueOnce(Response.json({ error: 'File unavailable' }, { status: 404 }))
  await expect(fileRequest('/file')).rejects.toThrow('File unavailable')
  fetch.mockResolvedValueOnce(new Response(null, { status: 503 }))
  await expect(fileRequest('/file')).rejects.toThrow('Files are unavailable')
})
