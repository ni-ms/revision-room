import { useState } from 'react'
import type { Slide, Workspace } from '../../shared'
import { useDraftNotes } from './draft-notes'
import { orderedSlides, useDraftRecords } from './draft-records'
import { useSlideEdits } from './draft-save'
import { useDraftStructure } from './draft-structure'
import { useDraftSubmission } from './draft-submission'

function moveSlideOrder(slides: Slide[], position: number, step: number) {
  const target = position + step
  if (position < 0 || target < 0 || target >= slides.length) return
  const order = slides.map(({ id }) => id)
  const [id] = order.splice(position, 1)
  order.splice(target, 0, id)
  return order
}

export function useTeamDraft(workspace: Workspace, userId: string) {
  const room = { assignmentId: workspace.assignment.id, teamId: workspace.team.id }
  const [selected, selectSlide] = useState<string>()
  const [error, setError] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const records = useDraftRecords()
  const edits = useSlideEdits(room.assignmentId, room.teamId)
  const notes = useDraftNotes({
    room, progress: records.draft?.progress, submissionId: records.newest?.id, onError: setError,
  })
  const slides = orderedSlides(records, edits.preview, notes.speakers)
  const active = slides.find(({ id }) => id === selected) ?? slides[0]
  const position = slides.findIndex(({ id }) => id === active?.id)
  const notesReady = notes.team.synced && slides.every(({ id }) => notes.speakers[id]?.synced)
  const submission = useDraftSubmission({
    room,
    storageKey: 'revision-room:pending-submission:' + workspace.scopeId + ':' + userId,
    prepare: async () => {
      await edits.flush()
      await notes.waitForProgress()
    },
    onSuccess: (result) => {
      notes.resetEdits()
      setNotice('Version ' + result.version + ' was submitted for review.')
    },
  })
  const canEdit = records.ready && workspace.role === 'learner' && !submission.submitting
  const structure = useDraftStructure({ room, canEdit, flush: edits.flush, onError: setError })
  const editing = canEdit && !structure.operation

  async function addSlide() {
    const added = await structure.add()
    if (added) selectSlide(added.id)
  }

  function moveSlide(step: number) {
    const order = moveSlideOrder(slides, position, step)
    if (order) void structure.reorder(order)
  }

  async function removeSlide() {
    if (!active || slides.length < 2) return false
    const removed = await structure.remove(active.id)
    if (removed) notes.forgetSpeaker(active.id)
    return Boolean(removed)
  }

  return {
    records, notes, edits, slides, active, position, notesReady, editing, structure, submission, room,
    error, notice, selectSlide, addSlide, moveSlide, removeSlide,
    closeError: () => setError(undefined),
    closeNotice: () => setNotice(undefined),
  }
}

export type TeamDraft = ReturnType<typeof useTeamDraft>
