import type { DraftProgress, TemplateId } from '../shared'
import type { records } from './domain'

export type RecordStore = ReturnType<typeof records>

export interface Draft {
  order: string[]
  progress: DraftProgress
}

export interface SubmitDraft {
  requestId: string
  name: string
  expectedNotes?: { teamNotes?: string; speakerNotes?: Record<string, string> }
}

export interface EnrollLearner {
  invitationId: string
  email: string
  name: string
  verifiedProductId?: string | null
}

interface RoomInputs {
  'initialize-draft': { template: TemplateId }
  'draft-export': Record<string, never>
  save: { slideId: string; title?: string; body?: string }
  add: { kind?: string }
  remove: { slideId: string }
  reorder: { order: string[] }
  progress: { progress: DraftProgress; fromSubmissionId?: string }
  submit: SubmitDraft
  enroll: EnrollLearner
}

export type RoomCommand = {
  [Operation in keyof RoomInputs]: { userId: string; operation: Operation; input: RoomInputs[Operation] }
}[keyof RoomInputs]

export type DraftCommand = Exclude<RoomCommand, { operation: 'enroll' }>
