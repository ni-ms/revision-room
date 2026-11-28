import type { CronTask } from 'deepspace/worker'
import type { Env } from '../../../worker'
import { central, type Membership, membershipId } from '../../server/domain'
import type { Assignment } from '../../shared'
import { sendMailOnce } from './mail'
import { pendingReminders } from '../jobs/ledger'

const DAY = 24 * 60 * 60 * 1000
const TASK = 'assignment-reminders'
const MAX_ATTEMPTS = 12
const CHECK_BATCH = 75
export const tasks: CronTask[] = [{ name: TASK, intervalMinutes: 10 }]

interface ScheduledReminder {
  assignmentId: string
  classId: string
  title: string
  kind: 'deadline' | 'session'
  at: string
}

function upcomingReminders(assignment: Assignment, now: number): ScheduledReminder[] {
  const events = [
    { kind: 'deadline', at: assignment.dueAt },
    { kind: 'session', at: assignment.sessionAt },
  ] as const
  return events.flatMap(({ kind, at }) => {
    if (!at) return []
    const msUntil = Date.parse(at) - now
    if (!(msUntil > 0 && msUntil <= DAY)) return []
    return [{ assignmentId: assignment.id, classId: assignment.classId, title: assignment.title, kind, at }]
  })
}

async function* pendingAudience(env: Env, reminder: ScheduledReminder, members: Membership[]) {
  const { assignmentId, kind, at } = reminder
  for (let offset = 0; offset < members.length; offset += CHECK_BATCH) {
    const candidates = new Map(members.slice(offset, offset + CHECK_BATCH).map((member) => [
      JSON.stringify([assignmentId, kind, at, member.userId]), member,
    ]))
    const due = await pendingReminders(env, [...candidates.keys()])
    for (const key of due) {
      const member = candidates.get(key)
      if (member) yield { key, member }
    }
  }
}

async function sendDueReminders(
  env: Env,
  store: ReturnType<typeof central>,
  reminder: ScheduledReminder,
  members: Membership[],
  tally: { attempted: number; unconfirmed: number },
) {
  const { kind, title } = reminder
  const appUrl = `https://${env.APP_NAME}.app.space/home`
  for await (const { key, member } of pendingAudience(env, reminder, members)) {
    const latest = await store.get<Membership>('memberships', membershipId(member.classId, member.userId))
    if (!latest?.reminders || !latest.email || latest.role !== 'learner') continue
    const { delivery } = await sendMailOnce(env, 'reminder-email', latest.userId, key, {
      to: latest.email,
      subject: `Revision Room · Upcoming ${kind}`,
      text: `${title} has a ${kind} within the next 24 hours. Open Revision Room to see the scheduled time or change your email preferences.\n\n${appUrl}`,
    })
    if (delivery === 'sent' || delivery === 'unconfirmed') tally.attempted++
    if (delivery === 'unconfirmed') tally.unconfirmed++
    if (tally.attempted >= MAX_ATTEMPTS) break
  }
}

export async function runTask(name: string, env: Env): Promise<void> {
  if (name !== TASK) return
  const now = Date.now()
  const store = central(env, env.OWNER_USER_ID)
  const assignments = await store.list<Assignment>('assignments')
  const audiences = new Map<string, Membership[]>()
  const tally = { attempted: 0, unconfirmed: 0 }

  for (const reminder of assignments.flatMap((assignment) => upcomingReminders(assignment, now))) {
    if (tally.attempted >= MAX_ATTEMPTS) break
    // RecordRoom binds equality filters directly to SQLite's numeric booleans.
    const { classId } = reminder
    const members = audiences.get(classId) ?? await store.list<Membership>('memberships', { classId, reminders: 1 })
    audiences.set(classId, members)
    await sendDueReminders(env, store, reminder, members, tally)
  }
  if (tally.unconfirmed > 0) {
    throw new Error(`${tally.unconfirmed} reminder delivery attempts could not be confirmed. Check DeepSpace credits and email availability.`)
  }
}
