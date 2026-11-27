import { useRef, useState, type PointerEvent } from 'react'
import { boundedPosition, samePosition, type BoardCard, type Position } from './board-data'

type Drag = { id: string; pointer: number; origin: Position; initial: Position; next: Position }
type ButtonPointer = PointerEvent<HTMLButtonElement>
type DragOptions = {
  writable: boolean
  onSelect: (id: string) => void
  savePosition: (id: string, position: Position) => void
}

export function useBoardDrag({ writable, onSelect, savePosition }: DragOptions) {
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)

  function setActive(next: Drag | null) {
    dragRef.current = next
    setDrag(next)
  }

  function start(event: ButtonPointer, card: BoardCard) {
    if (!writable || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const initial = { x: card.x, y: card.y }
    onSelect(card.id)
    setActive({ id: card.id, pointer: event.pointerId, origin: { x: event.clientX, y: event.clientY }, initial, next: initial })
  }

  function move(event: ButtonPointer) {
    const active = dragRef.current
    if (!active || event.pointerId !== active.pointer) return
    const x = active.initial.x + event.clientX - active.origin.x
    const y = active.initial.y + event.clientY - active.origin.y
    setActive({ ...active, next: boundedPosition(x, y) })
  }

  function end(event: ButtonPointer, cancelled = false) {
    const active = dragRef.current
    if (!active || event.pointerId !== active.pointer) return
    setActive(null)
    if (!cancelled && !samePosition(active.next, active.initial)) savePosition(active.id, active.next)
  }

  function display(card: BoardCard) {
    return drag?.id === card.id ? { ...card, ...drag.next } : card
  }

  return { start, move, end, display }
}
