import { slideKinds } from '../lib/slide-templates'
import { z } from 'zod'
import { inviteId, type Invitation } from '../providers/enrollment/invitations'
import { verifyProductEntitlement } from '../providers/actions'
import { type Assignment, type Classroom, type Dashboard, type Team } from '../shared'
import {
  appScope, canInstruct, central, internalOperation, membershipId, parse, requireWorkspace,
  RequestError, roomRef, type ActionContext, type Handler, type Membership,
} from './domain'

async function dashboard(ctx: ActionContext): Promise<Dashboard> {
  const store = central(ctx.env, ctx.userId)
  const [owned, enrolled] = await Promise.all([
    store.list<Classroom>('classes', { instructorId: ctx.userId }),
    store.list<Membership>('memberships', { userId: ctx.userId }),
  ])
  const data = await Promise.all([
    ...owned.map(async (classroom) => ({
      classroom,
      teams: await store.list<Team>('teams', { classId: classroom.id }),
      assignments: await store.list<Assignment>('assignments', { classId: classroom.id }),
    })),
    ...enrolled.filter((m) => !owned.some((classroom) => m.classId === classroom.id)).map(async (m) => {
      const [classroom, team, assignments] = await Promise.all([
        store.get<Classroom>('classes', m.classId),
        store.get<Team>('teams', m.teamId),
        store.list<Assignment>('assignments', { classId: m.classId }),
      ])
      return classroom && team ? { classroom, teams: [team], assignments } : null
    }),
  ])
  const entries = data.filter((row) => row !== null)
  return {
    classes: entries.map((row) => row.classroom),
    teams: entries.flatMap((row) => row.teams),
    assignments: entries.flatMap((row) => row.assignments),
    instructorClassIds: owned.map((row) => row.id),
    canTeach: canInstruct(ctx),
  }
}

export async function loadInvitation(ctx: Pick<ActionContext, 'env' | 'userId' | 'email'>, invitationId: string, store = central(ctx.env, ctx.userId)) {
  if (!ctx.email) throw new RequestError('Sign in using the verified email address on your invitation.', 403)
  const invite = await store.get<Invitation>('invitations', invitationId)
  if (!invite || Date.parse(invite.expiresAt) <= Date.now()) throw new RequestError('This invitation is unavailable or expired. Ask your instructor for a new invitation.', 404)
  if (invite.email.toLowerCase() !== ctx.email.toLowerCase()) throw new RequestError('Sign in using the email address on your invitation.', 403)
  const classroom = await store.get<Classroom>('classes', invite.classId)
  if (!classroom) throw new RequestError('The invited class is unavailable.', 404)
  if (classroom.instructorId === ctx.userId) throw new RequestError('You are already the instructor for this class.', 409)
  const team = invite.teamId
    ? await store.get<Team>('teams', invite.teamId)
    : { id: classroom.id, classId: classroom.id, name: 'Class team' }
  if (!team || team.classId !== classroom.id) throw new RequestError('The invited team is unavailable.', 404)
  return { invite, classroom, team }
}

async function handleInvitation(ctx: ActionContext, redeem: boolean) {
  const { token } = parse(z.object({ token: z.string().trim().regex(/^[a-f0-9]{64}$/, 'Enter a valid invitation code.') }), ctx.params)
  const invitationId = await inviteId(token)
  const { invite, classroom, team } = await loadInvitation(ctx, invitationId)
  if (!redeem) return { classroom, team, paid: Boolean(invite.paid), productId: invite.productId }
  const existing = await central(ctx.env, ctx.userId).get<Membership>('memberships', membershipId(classroom.id, ctx.userId))
  if (existing) {
    if (existing.teamId !== team.id) throw new RequestError('You already belong to another team in this class.', 409)
  } else if (invite.paid) {
    if (!invite.productId) throw new RequestError('This paid invitation needs a configured product. Ask your instructor for a new link.', 503)
    if (!await verifyProductEntitlement(ctx, invite.productId)) {
      throw new RequestError('Complete checkout, then confirm your purchase to claim a seat.', 403)
    }
  }
  await internalOperation(ctx, appScope(ctx.env), 'enroll', {
    invitationId, email: ctx.email, name: ctx.name, verifiedProductId: invite.paid ? invite.productId : null,
  })
  return { classroom, team, paid: Boolean(invite.paid), productId: invite.productId }
}

const slideId = z.string().regex(/^(?:seed-[1-9][0-9]*|[0-9a-f-]{36})$/i)
const save = roomRef.extend({ slideId, kind: z.enum(slideKinds).optional(), title: z.string().max(200).optional(), body: z.string().max(12_000).optional() })
  .refine((input) => input.title !== undefined || input.body !== undefined || input.kind !== undefined, 'Choose a slide type or enter slide text.')
const add = roomRef.extend({ kind: z.string().regex(/^[a-z][a-z0-9-]{0,39}$/).optional() })
const remove = roomRef.extend({ slideId })
const reorder = roomRef.extend({ order: z.array(slideId).min(1).max(40) })
const progress = roomRef.extend({
  progress: z.enum(['planning', 'drafting', 'revising']),
  fromSubmissionId: z.uuid().optional(),
})
const submit = roomRef.extend({
  requestId: z.uuid(),
  matchCurrentDraft: z.boolean().optional(),
  expectedNotes: z.object({
    teamNotes: z.string().max(100_000).optional(),
    speakerNotes: z.record(slideId, z.string().max(12_000)).optional(),
  }).optional(),
})

function draftAction<T extends z.infer<typeof roomRef>>(operation: string, schema: z.ZodType<T>): Handler {
  return async (ctx) => {
    const input = parse(schema, ctx.params)
    const workspace = await requireWorkspace(ctx.env, ctx.userId, input, 'learner')
    return internalOperation(ctx, workspace.scopeId, operation, { ...input, name: ctx.name })
  }
}

export const coreActions: Record<string, Handler> = {
  dashboard,
  'invite-preview': (ctx) => handleInvitation(ctx, false),
  'invite-redeem': (ctx) => handleInvitation(ctx, true),
  'room-open': async (ctx) => {
    const workspace = await requireWorkspace(ctx.env, ctx.userId, parse(roomRef, ctx.params))
    await internalOperation(ctx, workspace.scopeId, 'initialize-draft', { template: workspace.assignment.template })
    return workspace
  },
  'draft-slide-save': draftAction('save', save),
  'draft-slide-add': draftAction('add', add),
  'draft-slide-remove': draftAction('remove', remove),
  'draft-order': draftAction('reorder', reorder),
  'draft-progress': draftAction('progress', progress),
  submit: draftAction('submit', submit),
}
