import { expect, it, vi } from 'vitest'
import { recordService } from '../../tests/support/records'
import type { Assignment, Classroom, Team } from '../shared'
import { scopeFor } from '../shared'
import { coreActions } from '../server/core-actions'
import { reviewActions } from './actions'

vi.mock('deepspace/worker', () => ({ RECORD_NOT_FOUND: 'missing' }))

async function classroom() {
  const service = recordService()
  const teacher = (name: string, params: Record<string, unknown>) =>
    reviewActions[name](service.context('teacher', params))
  const group = (await teacher('class-create', { title: ' Seminar ', description: '' })) as Classroom
  const team = (await teacher('team-create', { classId: group.id, name: 'A' })) as Team
  const work = (await teacher('assignment-create', {
    classId: group.id,
    title: 'Research',
    subject: 'History',
    instructions: 'Explain',
    rubric: '',
    template: 'research',
  })) as Assignment
  const ref = { assignmentId: work.id, teamId: team.id }
  service
    .central('memberships')
    .set(group.id + ':learner', { classId: group.id, userId: 'learner', teamId: team.id })
  const learner = (name: string, params: Record<string, unknown>) =>
    reviewActions[name](service.context('learner', params))
  const room = (name: string) => service.collection(scopeFor(work.id, team.id), name)
  return { ...service, group, team, work, teacher, learner, ref, room }
}

it('builds instructor and learner dashboards from enrolled classes and assigned teams', async () => {
  const app = await classroom()
  await app.teacher('team-create', { classId: app.group.id, name: 'B' })
  const dashboard = (user: string) => coreActions.dashboard(app.context(user))
  expect(await dashboard('teacher')).toMatchObject({
    classes: [{ title: 'Seminar' }],
    instructorClassIds: [app.group.id],
    canTeach: true,
  })
  expect(await dashboard('learner')).toMatchObject({
    teams: [app.team],
    assignments: [app.work],
    instructorClassIds: [],
  })
  expect(await dashboard('visitor')).toMatchObject({
    classes: [],
    teams: [],
    assignments: [],
    canTeach: false,
  })
  const updated = await app.teacher('assignment-update', {
    ...app.work,
    assignmentId: app.work.id,
    title: 'New title',
  })
  expect(updated).toMatchObject({ title: 'New title', template: 'research', dueAt: null })
  await expect(
    app.teacher('assignment-update', { ...app.work, assignmentId: crypto.randomUUID() }),
  ).rejects.toMatchObject({ status: 404 })
})

it('asks and answers a question inside the selected room', async () => {
  const app = await classroom()
  const { questionId } = (await app.learner('question-ask', { ...app.ref, text: '  Which source? ' })) as {
    questionId: string
  }
  expect(app.room('questions').get(questionId)).toMatchObject({
    author: 'learner',
    text: 'Which source?',
    answeredAt: null,
  })
  await app.teacher('question-answer', { ...app.ref, questionId, reply: 'The journal' })
  expect(app.room('questions').get(questionId)).toMatchObject({
    reply: 'The journal',
    answeredAt: expect.any(String),
  })
  await expect(
    app.teacher('question-answer', { ...app.ref, questionId: crypto.randomUUID(), reply: 'Answer' }),
  ).rejects.toMatchObject({ status: 404 })
})

it('shows progress for the latest version and requires published feedback before checklist approval', async () => {
  const app = await classroom()
  const overview = () => app.teacher('assignment-overview', { assignmentId: app.work.id })
  expect(await overview()).toMatchObject([{ progress: 'planning', latestVersion: null, reviewed: false }])
  const submissionId = crypto.randomUUID()
  const ref = { ...app.ref, submissionId }
  await expect(app.teacher('feedback-publish', { ...ref, text: 'Good' })).rejects.toMatchObject({
    status: 404,
  })
  app.room('submissions').set(submissionId, { version: 2 })
  app.room('submissions').set(crypto.randomUUID(), { version: 1 })
  app.room('drafts').set('draft', { progress: 'submitted' })
  await expect(app.teacher('checklist-approve', { ...ref, checklist: ['Revise'] })).rejects.toMatchObject({
    status: 409,
  })
  await app.teacher('feedback-publish', { ...ref, text: 'Cite evidence' })
  await app.teacher('checklist-approve', { ...ref, checklist: [' Revise '] })
  expect(app.room('feedback').get(submissionId)).toMatchObject({
    text: 'Cite evidence',
    checklist: ['Revise'],
  })
  expect(await overview()).toMatchObject([{ progress: 'submitted', latestVersion: 2, reviewed: true }])
  app.room('submissions').set(crypto.randomUUID(), { version: 3 })
  expect(await overview()).toMatchObject([{ latestVersion: 3, reviewed: false }])
})
