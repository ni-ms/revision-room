import type { RoomRef } from '../shared'

export type ReviewRef = RoomRef & { submissionId: string }

export type Feedback = {
  submissionId: string
  text: string
  publishedAt: string
  checklist?: string[]
  checklistApprovedAt?: string | null
}
