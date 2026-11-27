export type TemplateId = 'research' | 'proposal' | 'teaching'
export type Role = 'instructor' | 'learner'
export type DraftProgress = 'planning' | 'drafting' | 'submitted' | 'revising'

export interface Classroom {
  id: string
  title: string
  description: string
  instructorId: string
}

export interface Team {
  id: string
  classId: string
  name: string
}

export interface Assignment {
  id: string
  classId: string
  title: string
  subject: string
  instructions: string
  rubric: string
  template: TemplateId
  dueAt: string | null
  sessionAt: string | null
}

export interface RoomRef {
  assignmentId: string
  teamId: string
}

export type SubmissionRef = RoomRef & { submissionId: string }

export interface Workspace {
  assignment: Assignment
  team: Team
  classroom: Classroom
  scopeId: string
  role: Role
}

export interface Dashboard {
  classes: Classroom[]
  teams: Team[]
  assignments: Assignment[]
  instructorClassIds: string[]
  canTeach: boolean
}

export interface Draft {
  order: string[]
  progress: DraftProgress
}

export interface Slide {
  id: string
  title: string
  body: string
  kind: string
  speakerNotes?: string
}

export interface Submission {
  id: string
  version: number
  submittedAt: string
  submittedBy: string
  slides: Slide[]
  teamNotes: string
}

export type Feedback = {
  submissionId: string
  text: string
  publishedAt: string
  checklist?: string[]
  checklistApprovedAt?: string | null
}

export const scopeFor = (assignmentId: string, teamId: string) => `revision:${assignmentId}:${teamId}`
