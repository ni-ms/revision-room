import { beforeEach, expect, it, vi } from 'vitest'
import { classRecords } from '../../../support/records'
import { createInvitation, reminderPreference, sendMailOnce, updateReminderPreference } from '@/providers/mail/mail'
import { inviteId } from '@/providers/enrollment/invitations'
import { enrollLearner } from '@/server/rooms/enrollment-operation'
import { central } from '@/server/domain'
import { coreActions } from '@/server/core-actions'

const external = vi.hoisted(() => ({ consume: vi.fn(), invokeProvider: vi.fn() }))
vi.mock('deepspace/worker', () => ({
  RECORD_NOT_FOUND: 'missing',
  computeHmacHex: async () => 'f'.repeat(64),
}))
vi.mock('@/providers/jobs/ledger', () => external)
vi.mock('@/providers/integration', () => ({ ...external, providerMessage: (_: unknown, message: string) => message }))
beforeEach(() => {
  vi.resetAllMocks()
  external.consume.mockResolvedValue('reserved')
})

it.each(['sent', 'already-attempted', 'limited', 'unconfirmed'])(
  'reports %s mail delivery without duplicate provider calls',
  async (delivery) => {
    const app = classRecords()
    if (delivery === 'already-attempted') external.consume.mockResolvedValue('duplicate')
    if (delivery === 'limited') external.consume.mockResolvedValue('limited')
    if (delivery === 'unconfirmed') external.invokeProvider.mockRejectedValue(new Error())
    const result = await sendMailOnce(app.env, 'invite-email', 'teacher', 'key', {
      to: 'a@example.org',
      subject: 'Class',
      text: 'Invitation',
    })
    expect(result.delivery).toBe(delivery)
    expect(external.invokeProvider).toHaveBeenCalledTimes(['sent', 'unconfirmed'].includes(delivery) ? 1 : 0)
  },
)

it.each([false, true])('redeems an invitation idempotently (paid=%s)', async (paid) => {
  const app = classRecords()
  app.env.APP_OWNER_JWT = 'local-test'
  const ctx = app.context('teacher', {
    classId: app.classId,
    email: 'NEW@example.org',
    requestId: crypto.randomUUID(),
    ...(paid && { productId: 'workshop-seat', teamId: app.ref.teamId }),
  })
  const invite = (await createInvitation(ctx)) as { link: string }
  const token = new URL(invite.link).searchParams.get('invite')!
  const invitationId = await inviteId(token)
  const store = central(app.env, 'new')
  const input = { invitationId, name: 'New', email: 'new@example.org' }
  expect(await coreActions['invite-preview'](app.context('new', { token }))).toMatchObject({
    paid,
    classroom: { id: app.classId },
  })
  if (paid) await expect(enrollLearner(store, app.env, 'new', input)).rejects.toMatchObject({ status: 403 })
  const enroll = () =>
    enrollLearner(store, app.env, 'new', { ...input, verifiedProductId: paid ? 'workshop-seat' : null })
  expect(await enroll()).toBe(true)
  expect(await enroll()).toBe(true)
  expect(app.central('memberships').get(app.classId + ':new')).toMatchObject({
    teamId: paid ? app.ref.teamId : app.classId,
    reminders: false,
  })
  if (paid)
    expect(app.central('seat_claims').get('new:workshop-seat')).toMatchObject({ classId: app.classId })
  app.central('memberships').set(app.classId + ':new', { teamId: 'other' })
  await expect(enroll()).rejects.toMatchObject({ status: 409 })
})

it('validates a reminder preference against the enrollment email', async () => {
  const app = classRecords()
  const ctx = app.context('learner', { classId: app.classId })
  expect(await reminderPreference(ctx)).toEqual({ enabled: false })
  ctx.params.enabled = true
  expect(await updateReminderPreference(ctx)).toEqual({ enabled: true })
  expect(await reminderPreference(ctx)).toEqual({ enabled: true })
  app.central('memberships').get(app.classId + ':learner')!.email = ''
  await expect(updateReminderPreference(ctx)).rejects.toThrow(/verified email/)
  ctx.params.enabled = false
  expect(await updateReminderPreference(ctx)).toEqual({ enabled: false })
})
