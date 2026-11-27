import { expect, it } from 'vitest'
import type { Dashboard } from '@/shared'
import { activeView, links, targetFor, viewSearch, visibleLinks } from '@/shell/navigation/navigation'

const classroom = { id: 'class', title: '', description: '', instructorId: 'teacher' }
const team = { id: 'team', classId: classroom.id, name: '' }
const assignment = { id: 'first', classId: classroom.id, title: '', instructions: '', rubric: '', subject: '', template: 'research' as const, dueAt: null, sessionAt: null }
const learner: Dashboard = { classes: [classroom], assignments: [assignment, { ...assignment, id: 'second' }], teams: [team], instructorClassIds: [], canTeach: false }
const instructor = { ...learner, instructorClassIds: [classroom.id] }
const empty = { ...learner, assignments: [], teams: [] }
const query = (value = '') => new URLSearchParams(value)

it('chooses a landing page from enrollment and instructor permissions', () => {
  expect(activeView(query(), learner)).toBe('workspace')
  expect(activeView(query(), instructor)).toBe('instructor')
  expect(activeView(query(), { ...empty, canTeach: true })).toBe('instructor')
  expect(activeView(query('view=missing'), empty)).toBe('class')
  for (const { id } of links) expect(activeView(query('view=' + id), learner)).toBe(id)
  expect(activeView(query('view=review'), instructor)).toBe('review')
  expect(activeView(query('view=review&invite='), instructor)).toBe('class')
  expect(visibleLinks(learner).map(link => link.id)).toEqual(['workspace', 'slides', 'board', 'takeaways', 'class'])
  expect(visibleLinks(instructor).map(link => link.id)).toEqual(['instructor', 'class'])
  expect(visibleLinks(empty).map(link => link.id)).toEqual(['class'])
})

it('resolves learner rooms and instructor review links', () => {
  expect(targetFor('slides', query('assignment=second'), learner)).toEqual({ assignmentId: 'second', teamId: team.id })
  expect(targetFor('board', query('assignment=unknown'), learner)).toEqual({ assignmentId: 'first', teamId: team.id })
  expect(targetFor('workspace', query(), empty)).toBeUndefined()
  expect(targetFor('workspace', query(), { ...learner, teams: [] })).toBeUndefined()
  for (const value of ['assignment=first', 'team=other', '']) expect(targetFor('review', query(value), instructor)).toBeUndefined()
  expect(targetFor('review', query('team=other&assignment=first'), instructor)).toEqual({ assignmentId: 'first', teamId: 'other' })
})

it('updates only the parameters owned by the destination', () => {
  const current = query('invite=code&assignment=first&team=team&extra=keep')
  const next = (view: Parameters<typeof viewSearch>[1]) => Object.fromEntries(viewSearch(current, view))
  expect(next('class')).toEqual({ extra: 'keep', view: 'class', invite: 'code' })
  expect(next('instructor')).toEqual({ extra: 'keep', view: 'instructor' })
  expect(next('slides')).toEqual({ extra: 'keep', view: 'slides', assignment: 'first', team: 'team' })
  expect(Object.fromEntries(viewSearch(current, 'review', { assignmentId: 'second', teamId: 'other' }))).toEqual({ extra: 'keep', view: 'review', assignment: 'second', team: 'other' })
  expect(current.has('view')).toBe(false)
})
