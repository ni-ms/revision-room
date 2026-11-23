import { useCallback, useEffect, useMemo } from 'react'
import { useYjsField } from 'deepspace'

export function useCollaborativeText(collection: string, recordId: string, fieldName: string) {
  const { doc, synced, canWrite } = useYjsField(collection, recordId, fieldName)
  const yText = useMemo(() => doc.getText(fieldName), [doc, fieldName])
  const text = yText.toString()

  const edit = useCallback((value: string) => {
    if (!synced || !canWrite || value === text) return
    // Apply only the changed range so simultaneous edits elsewhere in the Y.Text survive.
    let start = 0
    while (start < text.length && start < value.length && text[start] === value[start]) start += 1
    if (start > 0 && /[\uD800-\uDBFF]/.test(text[start - 1])) start -= 1
    let oldEnd = text.length
    let newEnd = value.length
    while (oldEnd > start && newEnd > start && text[oldEnd - 1] === value[newEnd - 1]) {
      oldEnd -= 1
      newEnd -= 1
    }
    if (oldEnd < text.length && /[\uDC00-\uDFFF]/.test(text[oldEnd])) {
      oldEnd += 1
      newEnd += 1
    }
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
