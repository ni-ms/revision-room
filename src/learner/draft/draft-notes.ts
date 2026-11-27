import { useCallback, useRef, useState } from 'react'
import { call } from '../../app/client'
import type { DraftProgress, RoomRef, Slide } from '../../shared'
import { errorMessage } from '../../lib/error-message'
import { useCollaborativeText, type NoteState } from './notes'

function noteProgressTarget(previous: DraftProgress | undefined, submissionId: string | undefined, speaker: boolean) {
  if (previous === 'submitted' && submissionId) return { key: submissionId, progress: 'revising', fromSubmissionId: submissionId }
  if (previous === 'planning' && speaker) return { key: 'initial-draft', progress: 'drafting' }
  return null
}

type NoteOptions = {
  room: RoomRef
  progress?: DraftProgress
  submissionId?: string
  onError: (error: string) => void
}
type Notes = Record<string, NoteState>

function changeNote(current: Notes, id: string, note: NoteState | null) {
  if (note) return { ...current, [id]: note }
  if (!current[id]) return current
  const next = { ...current }
  delete next[id]
  return next
}

function expectedSpeakerNotes(slides: Slide[], states: Notes, edited: Set<string>) {
  return Object.fromEntries(slides.flatMap(({ id }) => {
    const state = states[id]
    return state?.synced && edited.has(id) ? [[id, state.text]] : []
  }))
}

export function useDraftNotes({ room, progress, submissionId, onError }: NoteOptions) {
  const team = useCollaborativeText('drafts', 'draft', 'teamNotes')
  const [speakers, setSpeakers] = useState<Notes>({})
  const editedTeam = useRef(false)
  const editedSpeakers = useRef(new Set<string>())
  const pendingProgress = useRef<{ key: string; completion: Promise<unknown> } | null>(null)

  const reportSpeaker = useCallback((id: string, note: NoteState | null) => {
    setSpeakers((current) => changeNote(current, id, note))
  }, [])

  function advanceProgress(speaker: boolean) {
    const target = noteProgressTarget(progress, submissionId, speaker)
    if (!target || pendingProgress.current?.key === target.key) return
    const { key, ...params } = target
    const completion = call('draft-progress', { ...room, ...params }).catch((failure: unknown) => {
      if (pendingProgress.current?.key === key) pendingProgress.current = null
      onError(errorMessage(failure))
    })
    pendingProgress.current = { key, completion }
  }

  function editTeam(text: string) {
    if (!team.synced || !team.canWrite) return
    editedTeam.current = true
    team.edit(text)
    advanceProgress(false)
  }

  function editSpeaker(id: string, text: string) {
    const note = speakers[id]
    if (!note?.canWrite) return
    editedSpeakers.current.add(id)
    note.edit(text)
    advanceProgress(true)
  }

  function resetEdits() {
    editedTeam.current = false
    editedSpeakers.current.clear()
  }

  return {
    team, speakers, editTeam, editSpeaker, reportSpeaker, resetEdits,
    forgetSpeaker: (id: string) => editedSpeakers.current.delete(id),
    waitForProgress: () => pendingProgress.current?.completion,
    expectedNotes: (slides: Slide[]) => ({
      teamNotes: editedTeam.current ? team.text : undefined,
      speakerNotes: expectedSpeakerNotes(slides, speakers, editedSpeakers.current),
    }),
  }
}
