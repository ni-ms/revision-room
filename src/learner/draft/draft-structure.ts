import { useState } from 'react'
import { call } from '../../app/client'
import type { RoomRef, Slide } from '../../shared'
import { errorMessage } from '../../lib/error-message'

type Operation = 'add' | 'remove' | 'order' | 'progress'
type StructureOptions = {
  room: RoomRef
  canEdit: boolean
  flush: () => Promise<void>
  onError: (error?: string) => void
}

export function useDraftStructure({ room, canEdit, flush, onError }: StructureOptions) {
  const [operation, setOperation] = useState<Operation | null>(null)

  async function run<T>(kind: Operation, action: () => Promise<T>) {
    if (!canEdit || operation) return
    onError()
    setOperation(kind)
    try {
      await flush()
      return await action()
    } catch (failure) {
      onError(errorMessage(failure))
    } finally {
      setOperation(null)
    }
  }

  return {
    operation,
    add: () => run('add', () => call<Slide>('draft-slide-add', room)),
    remove: (slideId: string) => run('remove', async () => {
      await call('draft-slide-remove', { ...room, slideId })
      return true
    }),
    reorder: (order: string[]) => run('order', () => call('draft-order', { ...room, order })),
    changeProgress: (progress: 'drafting' | 'revising', fromSubmissionId?: string) => run('progress', () => (
      call('draft-progress', { ...room, progress, fromSubmissionId })
    )),
  }
}
