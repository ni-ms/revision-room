import { useCallback, useEffect, useRef, useState } from 'react'
import { call } from '../client'
import type { Slide } from '../shared'

type Patch = Partial<Pick<Slide, 'title' | 'body'>>

export function useSlideEdits(assignmentId: string, teamId: string) {
  const pending = useRef(new Map<string, Patch>())
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inFlight = useRef<Promise<void> | null>(null)
  const [preview, setPreview] = useState<Record<string, Patch>>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const flush = useCallback((): Promise<void> => {
    if (timer.current) {
      clearTimeout(timer.current)
      timer.current = null
    }
    if (inFlight.current) return inFlight.current
    if (!pending.current.size) return Promise.resolve()

    const drain = async () => {
      setSaving(true)
      setError(null)
      for (const [slideId, patch] of pending.current) {
        pending.current.delete(slideId)
        try {
          await call('draft-slide-save', { assignmentId, teamId, slideId, ...patch })
        } catch (failure) {
          pending.current.set(slideId, { ...patch, ...pending.current.get(slideId) })
          const message = failure instanceof Error ? failure.message : 'Your changes could not be saved.'
          setError(message)
          throw failure
        }
        setPreview((current) => {
          const remaining = pending.current.get(slideId)
          if (remaining) return { ...current, [slideId]: remaining }
          const next = { ...current }
          delete next[slideId]
          return next
        })
      }
    }
    inFlight.current = drain().finally(() => {
      inFlight.current = null
      setSaving(false)
    })
    return inFlight.current
  }, [assignmentId, teamId])

  function edit(slideId: string, field: keyof Patch, value: string) {
    const patch = { ...pending.current.get(slideId), [field]: value }
    pending.current.set(slideId, patch)
    setPreview((current) => ({ ...current, [slideId]: { ...current[slideId], [field]: value } }))
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => { void flush().catch(() => undefined) }, 420)
  }

  useEffect(() => () => {
    void flush().catch(() => undefined)
  }, [flush])

  return { preview, saving, error, edit, flush }
}
