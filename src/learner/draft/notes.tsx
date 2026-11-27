import { useCallback, useEffect, useMemo } from 'react'
import { useYjsField } from 'deepspace'

function changeStart(before: string, after: string) {
  const last = Math.min(before.length, after.length)
  let start = 0
  while (start < last && before[start] === after[start]) start += 1
  const split = start > 0 && /[\uD800-\uDBFF]/.test(before[start - 1])
  return split ? start - 1 : start
}

function changeEnd(before: string, after: string, start: number) {
  let oldEnd = before.length
  let newEnd = after.length
  while (oldEnd > start && newEnd > start && before[oldEnd - 1] === after[newEnd - 1]) {
    oldEnd -= 1
    newEnd -= 1
  }
  if (oldEnd < before.length && /[\uDC00-\uDFFF]/.test(before[oldEnd])) {
    oldEnd += 1
    newEnd += 1
  }
  return { oldEnd, newEnd }
}

export function useCollaborativeText(collection: string, recordId: string, fieldName: string) {
  const { doc, synced, canWrite } = useYjsField(collection, recordId, fieldName)
  const yText = useMemo(() => doc.getText(fieldName), [doc, fieldName])
  const text = yText.toString()

  const edit = useCallback((value: string) => {
    if (!synced || !canWrite || value === text) return
    // Keep simultaneous edits in the unchanged ranges of the shared Y.Text.
    const start = changeStart(text, value)
    const { oldEnd, newEnd } = changeEnd(text, value, start)
    doc.transact(() => {
      if (oldEnd > start) yText.delete(start, oldEnd - start)
      if (newEnd > start) yText.insert(start, value.slice(start, newEnd))
    })
  }, [doc, yText, text, synced, canWrite])

  return { text, edit, synced, canWrite }
}

export type NoteState = ReturnType<typeof useCollaborativeText>

export function SpeakerNoteBinding({
  slideId, report,
}: {
  slideId: string
  report: (slideId: string, note: NoteState | null) => void
}) {
  const { text, edit, synced, canWrite } = useCollaborativeText('slides', slideId, 'speakerNotes')
  useEffect(() => {
    report(slideId, { text, synced, canWrite, edit })
  }, [report, slideId, text, synced, canWrite, edit])
  useEffect(() => () => report(slideId, null), [report, slideId])
  return null
}
