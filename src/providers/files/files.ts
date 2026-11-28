import { appFiles, AppFileError } from 'deepspace/worker'
import type { Context, Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { z } from 'zod'
import type { AppContext, Env } from '../../../worker'
import { deckHtml } from '../../learner/slides/deck-export'
import { central, id, internalOperation, parse, RequestError, requireClass, requireWorkspace, roomRef, type ActionContext } from '../../server/domain'
import { resolveAuth } from '../../server/routes/auth-routes'
import type { Assignment, Submission } from '../../shared'
import { consume } from '../jobs/ledger'
import { loadScopedSubmission } from '../scoped'

export type Material = {
  assignmentId: string
  teamId: string | null
  name: string
  key: string
  size: number
  uploadedAt: string
}

const MAX_MATERIAL_BYTES = 8 * 1024 * 1024
const materialScope = z.object({ assignmentId: id, teamId: id.nullable().optional() })

function vault(env: Env) {
  // The platform provides public app files and per-user private files. Shared
  // bytes stay in the owner's private folder; all sharing is via these routes.
  if (!env.APP_IDENTITY_TOKEN) throw new RequestError('File storage becomes available after the first DeepSpace deployment. Restart local development after deploying.', 503)
  return appFiles(env, { scope: 'self', userId: env.OWNER_USER_ID })
}

async function materialAccess(ctx: ActionContext, scope: z.infer<typeof materialScope>, instructor = false) {
  if (scope.teamId) {
    await requireWorkspace(ctx.env, ctx.userId, { assignmentId: scope.assignmentId, teamId: scope.teamId }, instructor ? 'instructor' : undefined)
    return
  }
  const assignment = await central(ctx.env, ctx.userId).get<Assignment>('assignments', scope.assignmentId)
  if (!assignment) throw new RequestError('This assignment is unavailable.', 404)
  await requireClass(ctx.env, ctx.userId, assignment.classId, instructor ? 'instructor' : undefined)
}

export async function listMaterials(ctx: ActionContext) {
  const scope = parse(materialScope, ctx.params)
  await materialAccess(ctx, scope)
  const materials = await central(ctx.env, ctx.userId).list<Material>('materials', { assignmentId: scope.assignmentId })
  return materials
    .filter((file) => !file.teamId || file.teamId === scope.teamId)
    .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt))
    .map(({ key: _key, ...file }) => file)
}

async function authContext(c: Context<AppContext>, params: Record<string, unknown>): Promise<ActionContext> {
  const auth = await resolveAuth(c.req.raw, c.env)
  if (!auth) throw new RequestError('Sign in to access these files.', 401)
  return {
    userId: auth.userId,
    name: auth.claims.name ?? 'Revision Room user',
    email: auth.claims.email,
    params,
    env: c.env,
    callerJwt: c.req.header('Authorization')?.slice(7) ?? '',
    origin: new URL(c.req.url).origin,
  }
}

function cleanName(name: string) {
  return name.replace(/[\u0000-\u001f\u007f/\\]/g, '_').trim().slice(0, 160) || 'Teaching material'
}

function asDownload(response: Response, name: string) {
  const ascii = name.replace(/[^a-zA-Z0-9_. -]/g, '_')
  const validName = new TextDecoder().decode(new TextEncoder().encode(name))
  const international = encodeURIComponent(validName).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16)}`)
  return new Response(response.body, {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${international}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  })
}

function fileError(c: Context<AppContext>, error: unknown) {
  if (error instanceof RequestError) return c.json({ error: error.message }, error.status)
  if (error instanceof AppFileError) {
    if (error.status === 404) return c.json({ error: 'This file is no longer available.' }, 404)
    if (error.status === 409) return c.json({ error: 'The app has reached its file storage limit. Ask the app owner to free space.' }, 409)
    if (error.status === 401 || error.status === 403) {
      return c.json({ error: 'File storage is unavailable. Ask the app owner to deploy the app and restart local development.' }, 503)
    }
  }
  console.warn(`[files] ${error instanceof Error ? error.name : 'unknown error'}`)
  return c.json({ error: 'File storage is unavailable. Try again shortly.' }, 502)
}

async function storeExport(ctx: ActionContext, key: string, name: string, html: string) {
  const files = vault(ctx.env)
  if (await consume(ctx.env, 'deck-export', ctx.userId) !== 'reserved') {
    throw new RequestError('The daily export limit has been reached. Try tomorrow.', 429)
  }
  const { key: stored } = await files.upload(new Blob([html], { type: 'application/octet-stream' }), { key })
  return asDownload(await files.download(stored), name)
}

function fileRoute(handle: (c: Context<AppContext>) => Promise<Response>) {
  return async (c: Context<AppContext>): Promise<Response> => {
    try {
      return await handle(c)
    } catch (error) {
      return fileError(c, error)
    }
  }
}

async function readUpload(c: Context<AppContext>): Promise<File> {
  const form = await c.req.formData()
  const file = form.get('file')
  if (!(file instanceof File) || file.size === 0) throw new RequestError('Choose a nonempty file to upload.')
  if (file.size > MAX_MATERIAL_BYTES) throw new RequestError('Choose a file no larger than 8 MB.', 413)
  return file
}

async function uploadMaterial(c: Context<AppContext>): Promise<Response> {
  const scope = parse(materialScope, c.req.query())
  const ctx = await authContext(c, scope)
  await materialAccess(ctx, scope, true)
  const files = vault(c.env)
  const file = await readUpload(c)
  if (await consume(c.env, 'material-upload', ctx.userId) !== 'reserved') {
    throw new RequestError('The daily material upload limit has been reached. Try tomorrow.', 429)
  }
  const materialId = crypto.randomUUID()
  const name = cleanName(file.name)
  const { key } = await files.upload(new Blob([file], { type: 'application/octet-stream' }), {
    key: `revision-room/materials/${scope.assignmentId}/${materialId}.bin`,
  })
  try {
    await central(c.env, ctx.userId).create('materials', materialId, {
      assignmentId: scope.assignmentId,
      teamId: scope.teamId ?? null,
      name,
      key,
      size: file.size,
      uploadedAt: new Date().toISOString(),
    } satisfies Material)
  } catch (error) {
    await files.delete(key).catch(() => undefined)
    throw error
  }
  return c.json({ id: materialId, name }, 201)
}

async function downloadMaterial(c: Context<AppContext>): Promise<Response> {
  const ctx = await authContext(c, {})
  const materialId = parse(id, c.req.param('id'))
  const material = await central(c.env, ctx.userId).get<Material>('materials', materialId)
  if (!material) throw new RequestError('This teaching material is unavailable.', 404)
  await materialAccess(ctx, material)
  return asDownload(await vault(c.env).download(material.key), material.name)
}

async function exportSubmission(c: Context<AppContext>): Promise<Response> {
  const ctx = await authContext(c, c.req.param())
  const { ref, workspace, submission } = await loadScopedSubmission(ctx)
  const key = `revision-room/exports/${ref.assignmentId}/${ref.teamId}/${ref.submissionId}.bin`
  const html = deckHtml(submission.slides, workspace.assignment.title, submission.version)
  const name = `${cleanName(workspace.assignment.title).slice(0, 130)} - version ${submission.version}.html`
  return storeExport(ctx, key, name, html)
}

async function exportDraft(c: Context<AppContext>): Promise<Response> {
  const ctx = await authContext(c, c.req.param())
  const ref = parse(roomRef, ctx.params)
  const { assignment, scopeId } = await requireWorkspace(c.env, ctx.userId, ref, 'learner')
  const { slides } = await internalOperation<Pick<Submission, 'slides'>>(ctx, scopeId, 'draft-export', {})
  const key = `revision-room/exports/${ref.assignmentId}/${ref.teamId}/draft.bin`
  const name = `${cleanName(assignment.title).slice(0, 130)} - draft.html`
  return storeExport(ctx, key, name, deckHtml(slides, assignment.title))
}

export function registerProviderFileRoutes(app: Hono<AppContext>): void {
  app.post('/api/revision/materials', bodyLimit({
    maxSize: MAX_MATERIAL_BYTES + 64 * 1024,
    onError: (c) => c.json({ error: 'Choose a file no larger than 8 MB.' }, 413),
  }), fileRoute(uploadMaterial))
  app.get('/api/revision/materials/:id', fileRoute(downloadMaterial))
  app.post('/api/revision/exports/:assignmentId/:teamId/:submissionId', fileRoute(exportSubmission))
  app.post('/api/revision/exports/:assignmentId/:teamId', fileRoute(exportDraft))
}
