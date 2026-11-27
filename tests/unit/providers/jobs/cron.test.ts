import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { classRecords } from '../../../support/records'
import { runTask } from '@/providers/mail/cron'

const mail = vi.hoisted(() => ({ sendMailOnce: vi.fn(), pendingReminders: vi.fn() }))
vi.mock('deepspace/worker', () => ({ RECORD_NOT_FOUND: 'missing' }))
vi.mock('@/providers/jobs/ledger', () => mail)
vi.mock('@/providers/mail/mail', () => mail)
const day = 86400000
beforeEach(() => {
  vi.resetAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-01-01'))
  mail.pendingReminders.mockImplementation(async (_env, keys) => keys)
  mail.sendMailOnce.mockResolvedValue({ delivery: 'sent' })
})
afterEach(() => vi.useRealTimers())
function setup(count: number) {
  const app = classRecords()
  const assignment = app.central('assignments').get(app.ref.assignmentId)!
  assignment.dueAt = new Date(Date.now() + day).toISOString()
  assignment.sessionAt = new Date(Date.now() + 1).toISOString()
  const members = app.central('memberships')
  members.clear()
  for (let index = 0; index < count; index++) {
    members.set(app.classId + ':u' + index, {
      classId: app.classId,
      userId: 'u' + index,
      reminders: 1,
      email: index + '@example.org',
      role: 'learner',
    })
  }
  return { ...app, members, assignment }
}
it('sends upcoming deadlines and sessions, excluding elapsed, missing and distant dates', async () => {
  const app = setup(1)
  await runTask('unknown', app.env)
  expect(mail.pendingReminders).not.toHaveBeenCalled()
  await runTask('assignment-reminders', app.env)
  expect(mail.sendMailOnce.mock.calls.map((call) => call[4].subject)).toEqual([
    'Revision Room · Upcoming deadline',
    'Revision Room · Upcoming session',
  ])
  mail.sendMailOnce.mockClear()
  app.assignment.dueAt = new Date(Date.now() + day + 1).toISOString()
  app.assignment.sessionAt = new Date().toISOString()
  await runTask('assignment-reminders', app.env)
  app.assignment.sessionAt = null
  await runTask('assignment-reminders', app.env)
  expect(mail.sendMailOnce).not.toHaveBeenCalled()
})
it('rechecks enrollment and opt-in after reading the pending recipients', async () => {
  const app = setup(4)
  app.assignment.sessionAt = null
  mail.pendingReminders.mockImplementationOnce(async (_env, keys) => {
    app.members.delete(app.classId + ':u0')
    app.members.get(app.classId + ':u1')!.reminders = 0
    app.members.get(app.classId + ':u2')!.email = ''
    app.members.get(app.classId + ':u3')!.role = 'instructor'
    return [...keys, 'unrecognized']
  })
  await runTask('assignment-reminders', app.env)
  expect(mail.sendMailOnce).not.toHaveBeenCalled()
})
it('caps real attempts and reports unconfirmed deliveries', async () => {
  const app = setup(16)
  mail.sendMailOnce
    .mockResolvedValueOnce({ delivery: 'limited' })
    .mockResolvedValueOnce({ delivery: 'unconfirmed' })
  await expect(runTask('assignment-reminders', app.env)).rejects.toThrow('1 reminder delivery')
  expect(mail.sendMailOnce).toHaveBeenCalledTimes(13)
})
