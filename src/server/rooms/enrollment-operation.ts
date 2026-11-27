import type { Env } from '../../../worker'
import type { Invitation } from '../../providers/enrollment/invitations'
import type { Team } from '../../shared'
import { loadInvitation } from '../core-actions'
import { membershipId, RequestError, type Membership } from '../domain'
import type { EnrollLearner, RecordStore } from './room-operations'

async function claimPaidSeat(store: RecordStore, userId: string, invite: Invitation, verifiedProductId: EnrollLearner['verifiedProductId']) {
  if (!invite.paid) return
  const { classId, productId } = invite
  if (!productId || verifiedProductId !== productId) throw new RequestError('Payment verification is required.', 403)
  const claimId = `${userId}:${productId}`
  const claim = await store.get<{ classId: string }>('seat_claims', claimId)
  if (claim && claim.classId !== classId) throw new RequestError('This purchase has already been used to claim a seat.', 409)
  if (!claim) await store.create('seat_claims', claimId, { classId, userId, productId })
}

export async function enrollLearner(store: RecordStore, env: Env, userId: string, input: EnrollLearner) {
  const { classroom, team, invite } = await loadInvitation({ env, userId, email: input.email }, input.invitationId, store)
  const id = membershipId(classroom.id, userId)
  const existing = await store.get<Membership>('memberships', id)
  if (existing) {
    if (existing.teamId !== team.id) throw new RequestError('You already belong to another team in this class.', 409)
    return true
  }
  await claimPaidSeat(store, userId, invite, input.verifiedProductId)
  if (!invite.teamId && !await store.get<Team>('teams', team.id)) await store.create('teams', team.id, team)
  await store.create('memberships', id, { classId: classroom.id, userId, teamId: team.id, role: 'learner', name: input.name, email: input.email, reminders: false })
  return true
}
