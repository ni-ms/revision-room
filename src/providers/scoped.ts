import { z } from 'zod'
import { id, parse, RequestError, requireWorkspace, room, roomRef, type ActionContext } from '../server/domain'
import type { Role, Submission } from '../shared'

export const submissionRef = roomRef.extend({ submissionId: id })

export async function loadScopedSubmission(ctx: ActionContext, role?: Role) {
  const ref = parse(submissionRef, ctx.params)
  const workspace = await requireWorkspace(ctx.env, ctx.userId, ref, role)
  const store = room(ctx.env, ctx.userId, workspace.scopeId)
  const stored = await store.get<Submission>('submissions', ref.submissionId)
  if (!stored) throw new RequestError('This submitted version is unavailable.', 404)
  return { ref, workspace, store, submission: { ...stored, id: ref.submissionId } }
}
