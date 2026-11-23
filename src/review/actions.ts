import { z } from 'zod'
import { scopeFor, type Assignment, type Classroom, type DraftProgress, type Submission, type Team } from '../shared'
import { central, id, RequestError, requireClass, requireInstructor, requireWorkspace, room, roomRef, type ActionContext, type Handler } from '../server/domain'

const date = z.iso.datetime().nullish().transform((value) => value ?? null)
const assignmentFields = z.object({
  classId: id,
  title: z.string().trim().min(1, 'Enter the assignment title.').max(140),
  subject: z.string().trim().min(1, 'Enter the assignment subject.').max(100),
  instructions: z.string().trim().min(1, 'Enter instructions for the assignment.').max(8000),
  rubric: z.string().trim().max(5000),
  dueAt: date,
  sessionAt: date,
})

async function createClass(ctx: ActionContext): Promise<Classroom> {
  requireInstructor(ctx)
  const fields = z.object({
    title: z.string().trim().min(1, 'Enter a class name.').max(140),
    description: z.string().trim().max(3000),
  }).parse(ctx.params)
  const classroom: Classroom = { ...fields, id: crypto.randomUUID(), instructorId: ctx.userId }
  await central(ctx.env, ctx.userId).create('classes', classroom.id, classroom)
  return classroom
}

const createTeam: Handler = async ({ env, userId, params }) => {
  const fields = z.object({ classId: id, name: z.string().trim().min(1, 'Enter a team name.').max(80) }).parse(params)
  await requireClass(env, userId, fields.classId, 'instructor')
  const team: Team = { ...fields, id: crypto.randomUUID() }
  await central(env, userId).create('teams', team.id, team)
  return team
}

const createAssignment: Handler = async ({ env, userId, params }) => {
  const fields = assignmentFields.extend({ template: z.enum(['research', 'proposal', 'teaching']) }).parse(params)
  await requireClass(env, userId, fields.classId, 'instructor')
  const assignment: Assignment = { ...fields, id: crypto.randomUUID() }
  await central(env, userId).create('assignments', assignment.id, assignment)
  return assignment
}

const updateAssignment: Handler = async ({ env, userId, params }) => {
  const { assignmentId, ...fields } = assignmentFields.extend({ assignmentId: id }).parse(params)
  await requireClass(env, userId, fields.classId, 'instructor')
  const records = central(env, userId)
  const current = await records.get<Assignment>('assignments', assignmentId)
  if (!current || current.classId !== fields.classId) throw new RequestError('Assignment unavailable in this class.', 404)
  const assignment: Assignment = { ...current, ...fields, id: assignmentId }
  await records.update('assignments', assignmentId, fields)
  return assignment
}

const askQuestion: Handler = async ({ env, userId, name, params }) => {
  const { text, ...ref } = roomRef.extend({ text: z.string().trim().min(1, 'Enter a question for your instructor.').max(1800) }).parse(params)
  const workspace = await requireWorkspace(env, userId, ref, 'learner')
  const questionId = crypto.randomUUID()
  await room(env, userId, workspace.scopeId).create('questions', questionId, {
    text, author: name || 'Learner', askedAt: new Date().toISOString(), reply: '', answeredAt: null,
  })
  return { questionId }
}

const answerQuestion: Handler = async ({ env, userId, params }) => {
  const { questionId, reply, ...ref } = roomRef.extend({
    questionId: id, reply: z.string().trim().min(1, 'Enter a reply to share with the team.').max(3000),
  }).parse(params)
  const workspace = await requireWorkspace(env, userId, ref, 'instructor')
  const records = room(env, userId, workspace.scopeId)
  if (!await records.get('questions', questionId)) throw new RequestError('Question unavailable in this workspace.', 404)
  await records.update('questions', questionId, { reply, answeredAt: new Date().toISOString() })
  return { questionId }
}

const publishFeedback: Handler = async ({ env, userId, params }) => {
  const { submissionId, text, ...ref } = roomRef.extend({
    submissionId: id, text: z.string().trim().min(1, 'Enter written feedback for this version.').max(5000),
  }).parse(params)
  const workspace = await requireWorkspace(env, userId, ref, 'instructor')
  const records = room(env, userId, workspace.scopeId)
  if (!await records.get('submissions', submissionId)) throw new RequestError('Submission unavailable in this workspace.', 404)
  const feedback = { submissionId, text, publishedAt: new Date().toISOString() }
  await records.create('feedback', submissionId, feedback)
  return { submissionId }
}

const approveChecklist: Handler = async ({ env, userId, params }) => {
  const { submissionId, checklist, ...ref } = roomRef.extend({
    submissionId: id, checklist: z.array(z.string().trim().min(1).max(500)).min(1).max(20),
  }).parse(params)
  const workspace = await requireWorkspace(env, userId, ref, 'instructor')
  const records = room(env, userId, workspace.scopeId)
  if (!await records.get('feedback', submissionId)) throw new RequestError('Publish feedback for this version before approving a checklist.', 409)
  await records.update('feedback', submissionId, { checklist, checklistApprovedAt: new Date().toISOString() })
  return { submissionId }
}

const assignmentOverview: Handler = async ({ env, userId, params }) => {
  const { assignmentId } = z.object({ assignmentId: id }).parse(params)
  const records = central(env, userId)
  const assignment = await records.get<Assignment>('assignments', assignmentId)
  if (!assignment) throw new RequestError('Assignment unavailable.', 404)
  await requireClass(env, userId, assignment.classId, 'instructor')
  const teams = await records.list<Team>('teams', { classId: assignment.classId })
  return Promise.all(teams.map(async (team) => {
    const records = room(env, userId, scopeFor(assignmentId, team.id))
    const [draft, submissions, feedback] = await Promise.all([
      records.get<{ progress: DraftProgress }>('drafts', 'draft'),
      records.list<Omit<Submission, 'id'>>('submissions'),
      records.list<{ submissionId: string }>('feedback'),
    ])
    const latest = submissions.reduce<(typeof submissions)[number] | undefined>(
      (latest, submission) => !latest || submission.version > latest.version ? submission : latest,
      undefined,
    )
    return {
      teamId: team.id,
      teamName: team.name,
      progress: draft?.progress ?? 'planning',
      latestVersion: latest?.version ?? null,
      reviewed: Boolean(latest && feedback.some((entry) => entry.submissionId === latest.id)),
    }
  }))
}

export const reviewActions: Record<string, Handler> = {
  'class-create': createClass,
  'team-create': createTeam,
  'assignment-create': createAssignment,
  'assignment-update': updateAssignment,
  'assignment-overview': assignmentOverview,
  'question-ask': askQuestion,
  'question-answer': answerQuestion,
  'feedback-publish': publishFeedback,
  'checklist-approve': approveChecklist,
}
