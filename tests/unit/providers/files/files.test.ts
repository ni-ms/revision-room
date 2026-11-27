import { Hono } from 'hono'
import { beforeEach, expect, it, vi } from 'vitest'
import type { AppContext } from '../../../../worker'
import { classRecords } from '../../../support/records'
import { listMaterials, registerProviderFileRoutes } from '@/providers/files/files'

const storage = vi.hoisted(() => ({
  upload: vi.fn(),
  download: vi.fn(),
  delete: vi.fn(),
  consume: vi.fn(),
  user: 'teacher',
  FileError: class extends Error {
    constructor(readonly status: number) {
      super('storage')
    }
  },
}))
vi.mock('deepspace/worker', () => ({
  RECORD_NOT_FOUND: 'missing',
  AppFileError: storage.FileError,
  appFiles: () => storage,
  verifyJwt: async () => ({ result: { userId: storage.user, claims: {} } }),
}))
vi.mock('@/providers/jobs/ledger', () => ({ consume: storage.consume }))
beforeEach(() => {
  vi.resetAllMocks()
  storage.user = 'teacher'
  storage.consume.mockResolvedValue('reserved')
  storage.upload.mockImplementation(async (_blob, options) => options)
  storage.download.mockImplementation(async () => new Response('stored content'))
})
function setup() {
  const service = classRecords()
  service.env.APP_IDENTITY_TOKEN = 'local-test'
  const app = new Hono<AppContext>()
  registerProviderFileRoutes(app)
  const request = (path: string, init: RequestInit = {}) =>
    Promise.resolve(
      app.request(
        '/api/revision/' + path,
        {
          headers: { Authorization: 'Bearer test' },
          ...init,
        },
        service.env,
      ),
    )
  const upload = (file?: File, team = false) => {
    const form = new FormData()
    if (file) form.set('file', file)
    const scope = new URLSearchParams({ assignmentId: service.ref.assignmentId })
    if (team) scope.set('teamId', service.ref.teamId)
    return request('materials?' + scope, { method: 'POST', body: form })
  }
  return { ...service, request, upload }
}
it('uploads, lists and downloads class and team materials with the stored filename', async () => {
  const app = setup()
  const classFile = (await (await app.upload(new File(['hello'], 'syllabus.txt'))).json()) as { id: string }
  const uploaded = await app.upload(new File(['text'], 'Séminar (week 1).txt'), true)
  expect(uploaded.status).toBe(201)
  const { id } = (await uploaded.json()) as { id: string }
  storage.user = 'learner'
  const ctx = app.context('learner', app.ref)
  const list = await listMaterials(ctx)
  expect(list.map((file) => file.id).sort()).toEqual([id, classFile.id].sort())
  expect(list.every((file) => !('key' in file))).toBe(true)
  expect(
    (await listMaterials({ ...ctx, params: { assignmentId: app.ref.assignmentId } })).map((file) => file.id),
  ).toEqual([classFile.id])
  const response = await app.request('materials/' + id)
  expect(await response.text()).toBe('stored content')
  expect(response.headers.get('Content-Disposition')).toContain('S%C3%A9minar%20%28week%201%29.txt')
  expect(response.headers.get('Cache-Control')).toBe('private, no-store')
})
it('rejects empty uploads, exhausted quotas, unavailable storage and missing materials', async () => {
  const app = setup()
  const file = new File(['hello'], 'hello.txt')
  expect((await app.upload()).status).toBe(400)
  expect((await app.upload(new File([], 'empty'))).status).toBe(400)
  storage.consume.mockResolvedValueOnce('limited')
  expect((await app.upload(file)).status).toBe(429)
  app.env.APP_IDENTITY_TOKEN = ''
  expect((await app.upload(file)).status).toBe(503)
  expect((await app.request('materials/' + crypto.randomUUID())).status).toBe(404)
  expect((await app.request('materials/' + crypto.randomUUID(), { headers: {} })).status).toBe(401)
  expect(storage.upload).not.toHaveBeenCalled()
})
it.each([
  [404, 404],
  [409, 409],
  [401, 503],
  [403, 503],
  [500, 502],
])('maps storage failure %i to HTTP %i', async (upstream, status) => {
  const app = setup()
  storage.upload.mockRejectedValueOnce(new storage.FileError(upstream))
  expect((await app.upload(new File(['a'], 'file.txt'))).status).toBe(status)
  expect(app.central('materials').size).toBe(0)
})
it('exports exactly the requested submission as an HTML presentation', async () => {
  const app = setup()
  const { assignmentId, teamId, submissionId } = app.ref
  const path = 'exports/' + [assignmentId, teamId, submissionId].join('/')
  expect((await app.request(path, { method: 'POST' })).status).toBe(200)
  const [blob, options] = storage.upload.mock.lastCall!
  expect(await blob.text()).toContain('<title>History · Version 1</title>')
  expect(options.key).toContain(submissionId)
  storage.consume.mockResolvedValueOnce('limited')
  expect((await app.request(path, { method: 'POST' })).status).toBe(429)
  app.room('submissions').clear()
  expect((await app.request(path, { method: 'POST' })).status).toBe(404)
})
