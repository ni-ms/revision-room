import { useQuery, useRecordContext } from 'deepspace'
import type { DraftProgress, Slide, Submission } from '../shared'
import type { NoteState } from './notes'
import type { useSlideEdits } from './draft-save'

export type Draft = { order: string[]; progress: DraftProgress }
type Feedback = { submissionId: string; text: string; publishedAt: string }

export const progressLabels: Record<DraftProgress, string> = {
  planning: 'Planning',
  drafting: 'Draft in progress',
  submitted: 'Submitted for review',
  revising: 'Revision in progress',
}

export function learnerDate(timestamp: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(timestamp))
}

export function draftMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Please try again.'
}

export function useDraftRecords() {
  const { ready } = useRecordContext()
  const drafts = useQuery<Draft>('drafts')
  const slides = useQuery<Omit<Slide, 'id' | 'speakerNotes'>>('slides')
  const versions = useQuery<Omit<Submission, 'id'>>('submissions')
  const feedback = useQuery<Feedback>('feedback')
  const draft = drafts.records.find((record) => record.recordId === 'draft')?.data
  const submissions = versions.records.map(({ recordId, data }) => ({ ...data, id: recordId }))
    .sort((a, b) => b.version - a.version)
  const reviewed = new Map(feedback.records.map(({ data }) => [data.submissionId, data]))
  const newestReviewed = submissions.find(({ id }) => reviewed.has(id))
  const newestFeedback = newestReviewed ? reviewed.get(newestReviewed.id) : undefined

  return {
    draft, ready,
    rows: slides.records,
    newest: submissions[0],
    review: newestReviewed && newestFeedback ? { submission: newestReviewed, feedback: newestFeedback } : undefined,
    loading: drafts.status === 'loading' || slides.status === 'loading',
    unavailable: drafts.status === 'error' || slides.status === 'error',
  }
}

export function orderedSlides(records: ReturnType<typeof useDraftRecords>, preview: ReturnType<typeof useSlideEdits>['preview'], speakerNotes: Record<string, NoteState>) {
  const byId = new Map(records.rows.map(({ recordId, data }) => [recordId, data]))
  return (records.draft?.order ?? []).flatMap((id): Slide[] => {
    const row = byId.get(id)
    return row ? [{ ...row, ...preview[id], id, speakerNotes: speakerNotes[id]?.text }] : []
  })
}
