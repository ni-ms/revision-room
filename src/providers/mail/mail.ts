import { computeHmacHex } from 'deepspace/worker'
import { z } from 'zod'
import type { Env } from '../../../worker'
import { central, id, parse, requireClass, RequestError, type Handler, type Membership, membershipId } from '../../server/domain'
import type { Team } from '../../shared'
import { inviteId, type Invitation } from '../enrollment/invitations'
import { invokeProvider, providerMessage } from '../integration'
import { consume } from '../jobs/ledger'
import { isProductId, type ProductId } from '../enrollment/products'

const DAY = 24 * 60 * 60 * 1000
const email = z.email().max(254).transform((address) => address.trim().toLowerCase())

export type InvitationDelivery = 'sent' | 'already-attempted' | 'limited' | 'unconfirmed'

type Mail = { to: string; subject: string; text: string; reply_to?: string }

export async function sendMailOnce(
  env: Env,
  kind: 'invite-email' | 'reminder-email',
  principal: string,
  key: string,
  mail: Mail,
): Promise<{ delivery: InvitationDelivery; message?: string }> {
  const reservation = await consume(env, kind, principal, key)
  if (reservation === 'duplicate') {
    return { delivery: 'already-attempted', message: 'Email has already been attempted for this invitation. You can share the link directly.' }
  }
  if (reservation === 'limited') {
    return { delivery: 'limited', message: 'The daily email limit has been reached. You can share the invitation link directly.' }
  }
  // The catalog does not offer a Resend HTTP idempotency key. Persist the
  // attempt before the proxy request to avoid sending twice after a lost response.
  try {
    await invokeProvider(env, 'email/send', mail)
    return { delivery: 'sent' }
  } catch (error) {
    return {
      delivery: 'unconfirmed',
      message: providerMessage(error, 'Email delivery could not be confirmed. Share the invitation link directly.'),
    }
  }
}

export const createInvitation: Handler = async (ctx) => {
  const input = parse(z.object({
    classId: id,
    teamId: id.nullable().optional(),
    email,
    productId: z.custom<ProductId>(isProductId).optional(),
    requestId: id,
  }), ctx.params)
  const classroom = await requireClass(ctx.env, ctx.userId, input.classId, 'instructor')
  const store = central(ctx.env, ctx.userId)
  const team = input.teamId ? await store.get<Team>('teams', input.teamId) : null
  if (input.teamId && team?.classId !== classroom.id) throw new RequestError('Choose a team in this class.')

  const secret = ctx.env.APP_IDENTITY_TOKEN || ctx.env.APP_OWNER_JWT
  if (!secret) throw new RequestError('Start the app with DeepSpace before creating invitations.', 503)
  const token = await computeHmacHex(secret, JSON.stringify([
    'revision-room-invite', ctx.env.DEEPSPACE_APP_ID, ctx.userId, input.classId,
    input.teamId ?? null, input.email, input.productId ?? null, input.requestId,
  ]))
  const recordId = await inviteId(token)
  const existing = await store.get<Invitation>('invitations', recordId)
  const invitation: Invitation = existing ?? {
    classId: input.classId,
    teamId: input.teamId ?? null,
    email: input.email,
    expiresAt: new Date(Date.now() + 7 * DAY).toISOString(),
    paid: Boolean(input.productId),
    ...(input.productId && { productId: input.productId }),
  }
  if (!existing) await store.create('invitations', recordId, invitation)
  const link = new URL('/home', ctx.origin)
  link.searchParams.set('invite', token)
  const target = team ? `${classroom.title} (${team.name})` : classroom.title
  const delivery = await sendMailOnce(ctx.env, 'invite-email', ctx.userId, recordId, {
    to: invitation.email,
    subject: `Revision Room invitation · ${classroom.title.replace(/[\r\n]+/g, ' ')}`.slice(0, 180),
    text: `You’re invited to ${target} on Revision Room. Sign in with ${invitation.email} to use this invitation. The link expires in seven days.\n\n${link.href}`,
    ...(ctx.email && { reply_to: ctx.email }),
  }).catch(() => ({ delivery: 'unconfirmed' as const, message: 'Email is unavailable. Share this invitation link directly.' }))
  return { link: link.href, ...delivery }
}

async function reminderMembership(ctx: Parameters<Handler>[0]) {
  const { classId } = parse(z.object({ classId: id }), ctx.params)
  await requireClass(ctx.env, ctx.userId, classId, 'learner')
  const store = central(ctx.env, ctx.userId)
  const recordId = membershipId(classId, ctx.userId)
  const membership = await store.get<Membership>('memberships', recordId)
  if (!membership) throw new RequestError('Join this class to set a reminder preference.', 403)
  return { store, membership, recordId }
}

export const reminderPreference: Handler = async (ctx) => {
  const { membership } = await reminderMembership(ctx)
  return { enabled: Boolean(membership.reminders) }
}

export const updateReminderPreference: Handler = async (ctx) => {
  const { enabled } = parse(z.object({ enabled: z.boolean() }), ctx.params)
  const { store, membership, recordId } = await reminderMembership(ctx)
  if (enabled && !email.safeParse(membership.email).success) {
    throw new RequestError('A verified email on your enrollment is required for reminders.')
  }
  await store.update('memberships', recordId, { reminders: enabled })
  return { enabled }
}
