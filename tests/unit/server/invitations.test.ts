import { expect, it, vi } from 'vitest'
import { classRecords } from '../../support/records'
import { coreActions, loadInvitation } from '@/server/core-actions'
import { inviteId } from '@/providers/enrollment/invitations'
import { central } from '@/server/domain'
import { enrollLearner } from '@/server/rooms/enrollment-operation'

const verify = vi.hoisted(() => vi.fn())
vi.mock('@/providers/actions', () => ({ verifyProductEntitlement: verify }))
vi.mock('deepspace/worker', () => ({ RECORD_NOT_FOUND: 'missing' }))
async function setup() {
  const app = classRecords()
  const token = 'b'.repeat(64)
  const id = await inviteId(token)
  const invite = {
    classId: app.classId,
    teamId: app.ref.teamId,
    email: 'new@example.org',
    expiresAt: '2099-01-01',
    paid: true,
    productId: 'workshop-seat',
  }
  const invites = app.central('invitations')
  invites.set(id, invite)
  const ctx = app.context('new', { token })
  return { ...app, ctx, id, invite, invites }
}

it('requires a current invitation, a matching email, and an existing destination', async () => {
  const app = await setup()
  const load = () => loadInvitation(app.ctx, app.id)
  await expect(loadInvitation({ ...app.ctx, email: undefined }, app.id)).rejects.toMatchObject({
    status: 403,
  })
  await expect(loadInvitation({ ...app.ctx, email: 'other@example.org' }, app.id)).rejects.toMatchObject({
    status: 403,
  })
  await expect(loadInvitation({ ...app.ctx, userId: 'teacher' }, app.id)).rejects.toMatchObject({
    status: 409,
  })
  app.invites.set(app.id, { ...app.invite, expiresAt: '2000-01-01' })
  await expect(load()).rejects.toMatchObject({ status: 404 })
  app.invites.delete(app.id)
  await expect(load()).rejects.toMatchObject({ status: 404 })
  app.invites.set(app.id, app.invite)
  app.central('teams').clear()
  await expect(load()).rejects.toThrow('invited team')
  app.central('classes').clear()
  await expect(load()).rejects.toThrow('invited class')
})

it('validates the paid product and rejects a conflicting enrollment before claiming', async () => {
  const app = await setup()
  const redeem = () => coreActions['invite-redeem'](app.ctx)
  verify.mockResolvedValue(false)
  await expect(redeem()).rejects.toMatchObject({ status: 403 })
  app.invites.set(app.id, { ...app.invite, productId: undefined })
  await expect(redeem()).rejects.toMatchObject({ status: 503 })
  app.central('memberships').set(app.classId + ':new', { teamId: 'different' })
  await expect(redeem()).rejects.toMatchObject({ status: 409 })
})

it('honors a previous seat claim in the same class and rejects one already used in another class', async () => {
  const app = await setup()
  const claim = app.central('seat_claims')
  const key = 'new:workshop-seat'
  const enroll = () =>
    enrollLearner(central(app.env, 'new'), app.env, 'new', {
      invitationId: app.id,
      email: 'new@example.org',
      name: 'New',
      verifiedProductId: 'workshop-seat',
    })
  claim.set(key, { classId: 'other' })
  await expect(enroll()).rejects.toMatchObject({ status: 409 })
  expect(app.central('memberships').has(app.classId + ':new')).toBe(false)
  claim.set(key, { classId: app.classId })
  expect(await enroll()).toBe(true)
  expect(claim.size).toBe(1)
})
