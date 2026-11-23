import type { CronTask } from 'deepspace/worker'
import type { Env } from '../../worker'
import { central, type Membership, membershipId } from '../server/domain'
import type { Assignment } from '../shared'
import { sendMailOnce } from './mail'
import { pendingReminders } from './ledger'

const DAY = 24 * 60 * 60 * 1000
const TASK = 'assignment-reminders'
const MAX_ATTEMPTS = 12
const CHECK_BATCH = 75
export const tasks: CronTask[] = [{ name: TASK, intervalMinutes: 10 }]

export async function runTask(name: string, env: Env): Promise<void> {
  if (name !== TASK) return
  const now = Date.now()
  const store = central(env, env.OWNER_USER_ID)
  const assignments = await store.list<Assignment>('assignments')
  const audiences = new Map<string, Array<Membership & { id: string }>>()
  const appUrl = `https://${env.APP_NAME}.app.space/home`
  let attempted = 0
  let unconfirmed = 0

  for (const assignment of assignments) {
    if (attempted >= MAX_ATTEMPTS) break
    const events = [
      { kind: 'deadline', at: assignment.dueAt },
      { kind: 'session', at: assignment.sessionAt },
    ] as const
    for (const event of events) {
      const msUntil = event.at ? Date.parse(event.at) - now : 0
      if (!(msUntil > 0 && msUntil <= DAY)) continue
      let members = audiences.get(assignment.classId)
      if (!members) {
        // RecordRoom binds equality filters directly to SQLite's numeric booleans.
        members = await store.list<Membership>('memberships', { classId: assignment.classId, reminders: 1 })
        audiences.set(assignment.classId, members)
      }
      for (let offset = 0; offset < members.length && attempted < MAX_ATTEMPTS; offset += CHECK_BATCH) {
        const candidates = new Map(members.slice(offset, offset + CHECK_BATCH).map((member) => [
          JSON.stringify([assignment.id, event.kind, event.at, member.userId]), member,
        ]))
        const due = await pendingReminders(env, [...candidates.keys()])
        for (const key of due) {
          if (attempted >= MAX_ATTEMPTS) break
          const member = candidates.get(key)
          if (!member) continue
          const latest = await store.get<Membership>('memberships', membershipId(member.classId, member.userId))
          if (!latest?.reminders || !latest.email || latest.role !== 'learner') continue
          const result = await sendMailOnce(env, 'reminder-email', latest.userId, key, {
            to: latest.email,
            subject: `Revision Room · Upcoming ${event.kind}`,
            text: `${assignment.title} has a ${event.kind} within the next 24 hours. Open Revision Room to see the scheduled time or change your email preferences.\n\n${appUrl}`,
          })
          if (result.delivery === 'sent' || result.delivery === 'unconfirmed') attempted++
          if (result.delivery === 'unconfirmed') unconfirmed++
        }
      }
    }
  }
  if (unconfirmed > 0) throw new Error(`${unconfirmed} reminder delivery attempts could not be confirmed. Check DeepSpace credits and email availability.`)
}
