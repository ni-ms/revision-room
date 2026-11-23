import { ClipboardCheck, GraduationCap, LayoutGrid, Presentation, Shapes, Users } from 'lucide-react'
import type { Dashboard, RoomRef } from '../shared'

export const links = [
  { id: 'instructor', label: 'Instructor desk', icon: Users },
  { id: 'workspace', label: 'Learning room', icon: GraduationCap },
  { id: 'slides', label: 'Team slides', icon: Presentation },
  { id: 'board', label: 'Planning board', icon: Shapes },
  { id: 'takeaways', label: 'Takeaways', icon: ClipboardCheck },
  { id: 'class', label: 'Class details', icon: LayoutGrid },
] as const

export type NavView = typeof links[number]['id']
export type View = NavView | 'review'
export type RoomView = Exclude<View, 'instructor' | 'class'>
export type ChangeView = (view: View, ref?: RoomRef) => void
export const inviteKey = 'revision-room-invite'

export function learnerClasses(dashboard: Dashboard) {
  const instructorClasses = new Set(dashboard.instructorClassIds)
  return dashboard.classes.filter((item) => !instructorClasses.has(item.id))
}

export function learnerAssignments(dashboard: Dashboard) {
  const classIds = new Set(learnerClasses(dashboard).map((item) => item.id))
  return dashboard.assignments.filter((item) => classIds.has(item.classId))
}

export function canOpenDesk(dashboard: Dashboard) {
  return dashboard.canTeach || dashboard.instructorClassIds.length > 0
}

export function activeView(search: URLSearchParams, dashboard: Dashboard): View {
  if (search.has('invite')) return 'class'
  const requested = search.get('view')
  if (requested === 'review') return requested
  const link = links.find(({ id }) => id === requested)
  if (link) return link.id
  if (learnerAssignments(dashboard).length) return 'workspace'
  return canOpenDesk(dashboard) ? 'instructor' : 'class'
}

export function visibleLinks(dashboard: Dashboard) {
  const hasAssignments = learnerAssignments(dashboard).length > 0
  return links.filter(({ id }) => {
    if (id === 'instructor') return canOpenDesk(dashboard)
    return id === 'class' || hasAssignments
  })
}

export function targetFor(view: RoomView, search: URLSearchParams, dashboard: Dashboard): RoomRef | undefined {
  const requested = search.get('assignment')
  if (view === 'review') {
    const teamId = search.get('team')
    return requested && teamId ? { assignmentId: requested, teamId } : undefined
  }
  const assignments = learnerAssignments(dashboard)
  const assignment = assignments.find(({ id }) => id === requested) ?? assignments[0]
  return assignment && refForAssignment(assignment.id, dashboard)
}

export function refForAssignment(assignmentId: string, dashboard: Dashboard): RoomRef | undefined {
  const assignment = dashboard.assignments.find(({ id }) => id === assignmentId)
  const team = dashboard.teams.find(({ classId }) => classId === assignment?.classId)
  return team && { assignmentId, teamId: team.id }
}

export function viewSearch(current: URLSearchParams, view: View, ref?: RoomRef) {
  const updated = new URLSearchParams(current)
  updated.set('view', view)
  if (view !== 'class') updated.delete('invite')
  if (ref) {
    updated.set('assignment', ref.assignmentId)
    updated.set('team', ref.teamId)
  } else if (view === 'instructor' || view === 'class') {
    updated.delete('assignment')
    updated.delete('team')
  }
  return updated
}
