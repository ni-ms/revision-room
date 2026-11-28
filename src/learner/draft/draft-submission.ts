import { useRef, useState } from 'react'
import { ActionError, call } from '../../app/client'
import type { RoomRef, Submission } from '../../shared'
import { errorMessage } from '../../lib/error-message'

type SubmitOptions = {
  room: RoomRef
  storageKey: string
  prepare: () => Promise<void>
  onSuccess: (submission: Submission) => void
}

type Expectations = { teamNotes?: string; speakerNotes: Record<string, string> }

function readPendingRequest(key: string) {
  try {
    return window.sessionStorage.getItem(key)
  } catch {
    return null
  }
}

function writePendingRequest(key: string, id: string | null) {
  try {
    if (id) window.sessionStorage.setItem(key, id)
    else window.sessionStorage.removeItem(key)
  } catch {
    // The request ref still handles retries when session storage is unavailable.
  }
}

export function useDraftSubmission({ room, storageKey, prepare, onSuccess }: SubmitOptions) {
  const [open, setOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string>()
  const locked = useRef(false)
  const requestId = useRef<string | null>(null)

  function openDialog() {
    setError(undefined)
    setOpen(true)
  }

  function closeDialog() {
    if (!submitting) setOpen(false)
  }

  function send(id: string, expectedNotes: Expectations) {
    requestId.current = id
    writePendingRequest(storageKey, id)
    return call<Submission>('submit', { ...room, requestId: id, expectedNotes, matchCurrentDraft: true })
  }

  async function submitCurrentDraft(expectedNotes: Expectations) {
    const pending = requestId.current ?? readPendingRequest(storageKey)
    if (pending) {
      try {
        return await send(pending, expectedNotes)
      } catch (failure) {
        if (!(failure instanceof ActionError && failure.status === 412)) throw failure
      }
    }
    return send(crypto.randomUUID(), expectedNotes)
  }

  async function submit(expectedNotes: Expectations) {
    if (locked.current) return
    locked.current = true
    setSubmitting(true)
    setError(undefined)
    try {
      await prepare()
      const result = await submitCurrentDraft(expectedNotes)
      requestId.current = null
      writePendingRequest(storageKey, null)
      setOpen(false)
      onSuccess(result)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      locked.current = false
      setSubmitting(false)
    }
  }

  return { open, submitting, error, openDialog, closeDialog, submit }
}
