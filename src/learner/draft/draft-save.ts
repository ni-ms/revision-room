import { errorMessage } from '../../lib/error-message'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActionError, call } from '../../app/client'
import type { RoomRef, Slide } from '../../shared'

type Patch = Partial<Pick<Slide, 'title' | 'body' | 'kind'>>
type Preview = Record<string, Patch>

function clearPreview(current: Preview, slideId: string, remaining?: Patch) {
  if (remaining) return { ...current, [slideId]: remaining }
  const next = { ...current }
  delete next[slideId]
  return next
}

async function savePending(
  room: RoomRef,
  pending: Map<string, Patch>,
  onSaved: (slideId: string, remaining?: Patch) => void,
  onRemoved: () => void,
) {
  for (const [slideId, patch] of pending) {
    pending.delete(slideId)
    try {
      await call('draft-slide-save', { ...room, slideId, ...patch })
    } catch (failure) {
      if (failure instanceof ActionError && failure.status === 410) {
        pending.delete(slideId)
        onSaved(slideId)
        onRemoved()
        continue
      }
      pending.set(slideId, { ...patch, ...pending.get(slideId) })
      throw failure
    }
    onSaved(slideId, pending.get(slideId))
  }
}

export function useSlideEdits(assignmentId: string, teamId: string) {
  const pending = useRef(new Map<string, Patch>())
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inFlight = useRef<Promise<void> | null>(null)
  const [preview, setPreview] = useState<Preview>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [removedSlide, setRemovedSlide] = useState(false)

  const flush = useCallback((): Promise<void> => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    if (inFlight.current) return inFlight.current
    if (!pending.current.size) return Promise.resolve()

    setSaving(true)
    setError(null)
    inFlight.current = savePending({ assignmentId, teamId }, pending.current, (id, remaining) => {
      setPreview((current) => clearPreview(current, id, remaining))
    }, () => setRemovedSlide(true)).catch((failure: unknown) => {
      setError(errorMessage(failure, 'Your changes could not be saved.'))
      throw failure
    }).finally(() => {
      inFlight.current = null
      setSaving(false)
    })
    return inFlight.current
  }, [assignmentId, teamId])

  function edit(slideId: string, field: keyof Patch, value: string) {
    pending.current.set(slideId, { ...pending.current.get(slideId), [field]: value })
    setPreview((current) => ({ ...current, [slideId]: { ...current[slideId], [field]: value } }))
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => { void flush().catch(() => undefined) }, 420)
  }

  useEffect(() => () => {
    void flush().catch(() => undefined)
  }, [flush])

  return { preview, saving, error, edit, flush, removedSlide, dismissRemoval: () => setRemovedSlide(false) }
}
