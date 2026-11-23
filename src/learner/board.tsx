import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { ActionIcon, Alert, Badge, Button, Group, Modal, NativeSelect, Paper, Stack, Text, Textarea, Tooltip } from '@mantine/core'
import { useCanvas } from 'deepspace'
import { Link2, Move, Pencil, Plus, Redo2, Shapes, Trash2, Undo2 } from 'lucide-react'
import './workspace.css'

type CanvasShape = ReturnType<typeof useCanvas>['shapes'][number]
type CardKind = 'idea' | 'evidence'
type Position = { x: number; y: number }
type OptimisticCard = {
  position?: { before: Position; after: Position }
  text?: { before: string; after: string }
}
type Drag = { id: string; pointer: number; origin: Position; initial: Position; next: Position }
type Editor = { id?: string; kind: CardKind; text: string }

const cardWidth = 180
const cardHeight = 104
const boardWidth = 960
const boardHeight = 524
const margin = 16

function cardText(shape: CanvasShape) {
  return typeof shape.props.text === 'string' ? shape.props.text : ''
}

function samePosition(a: Position, b: Position) {
  return a.x === b.x && a.y === b.y
}

function boundedPosition(x: number, y: number): Position {
  return {
    x: Math.max(margin, Math.min(boardWidth - cardWidth - margin, x)),
    y: Math.max(margin, Math.min(boardHeight - cardHeight - margin, y)),
  }
}

function connectorStyle(from: CanvasShape, to: CanvasShape): CSSProperties {
  const x = from.x + from.width / 2
  const y = from.y + from.height / 2
  const dx = to.x + to.width / 2 - x
  const dy = to.y + to.height / 2 - y
  return { left: x, top: y, width: Math.hypot(dx, dy), transform: 'rotate(' + Math.atan2(dy, dx) + 'rad)' }
}

export function PlanningBoard({ roomId }: { roomId: string }) {
  const {
    shapes, connected, canWrite, addShape, moveShape, updateShape, deleteShape, undo, redo,
  } = useCanvas(roomId)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [selected, setSelected] = useState('')
  const [target, setTarget] = useState('')
  const [local, setLocal] = useState<Record<string, OptimisticCard>>({})
  const [drag, setDrag] = useState<Drag | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const writable = connected && canWrite

  useEffect(() => {
    setLocal((previous) => {
      const next: Record<string, OptimisticCard> = {}
      let changed = false
      for (const [id, patch] of Object.entries(previous)) {
        const shape = connected ? shapes.find((candidate) => candidate.id === id) : undefined
        if (!shape) {
          changed = true
          continue
        }
        const position = patch.position && samePosition(shape, patch.position.before) ? patch.position : undefined
        const text = patch.text && cardText(shape) === patch.text.before ? patch.text : undefined
        if (position !== patch.position || text !== patch.text) changed = true
        if (position || text) next[id] = { position, text }
      }
      return changed ? next : previous
    })
  }, [connected, shapes])

  const cards = shapes.filter((shape) => shape.type === 'idea' || shape.type === 'evidence').map((shape) => {
    const patch = local[shape.id]
    const position = patch?.position && samePosition(shape, patch.position.before) ? patch.position.after : shape
    const text = patch?.text && cardText(shape) === patch.text.before ? patch.text.after : cardText(shape)
    return {
      ...shape,
      x: drag?.id === shape.id ? drag.next.x : position.x,
      y: drag?.id === shape.id ? drag.next.y : position.y,
      props: { ...shape.props, text },
    }
  })
  const cardsById = new Map(cards.map((shape) => [shape.id, shape]))
  const connectors = shapes.filter((shape) => shape.type === 'connection').flatMap((shape) => {
    const from = cardsById.get(String(shape.props.from))
    const to = cardsById.get(String(shape.props.to))
    return from && to ? [{ id: shape.id, from, to }] : []
  })
  const current = cardsById.get(selected)
  const other = cardsById.get(target)
  const alreadyConnected = connectors.some(({ from, to }) => (
    (from.id === selected && to.id === target) || (from.id === target && to.id === selected)
  ))

  function saveCard() {
    if (!writable || !editor?.text.trim()) return
    const text = editor.text.trim()
    if (editor.id) {
      const card = shapes.find((shape) => shape.id === editor.id)
      if (!card) {
        setEditor(null)
        return
      }
      setLocal((previous) => ({ ...previous, [card.id]: { ...previous[card.id], text: { before: cardText(card), after: text } } }))
      updateShape(card.id, { text })
    } else {
      const position = boundedPosition(28 + (cards.length % 4) * 210, 28 + (Math.floor(cards.length / 4) % 4) * 122)
      addShape({ type: editor.kind, ...position, width: cardWidth, height: cardHeight, props: { text } })
    }
    setEditor(null)
  }

  function savePosition(cardId: string, position: Position) {
    if (!writable) return
    const before = shapes.find((shape) => shape.id === cardId)
    if (!before) return
    setLocal((previous) => ({
      ...previous,
      [cardId]: { ...previous[cardId], position: { before: { x: before.x, y: before.y }, after: position } },
    }))
    moveShape(cardId, position.x, position.y)
  }

  function startDrag(event: PointerEvent<HTMLButtonElement>, card: CanvasShape) {
    if (!writable || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const initial = { x: card.x, y: card.y }
    const next = { id: card.id, pointer: event.pointerId, origin: { x: event.clientX, y: event.clientY }, initial, next: initial }
    dragRef.current = next
    setSelected(card.id)
    setTarget('')
    setDrag(next)
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const active = dragRef.current
    if (!active || event.pointerId !== active.pointer) return
    const next = boundedPosition(active.initial.x + event.clientX - active.origin.x, active.initial.y + event.clientY - active.origin.y)
    dragRef.current = { ...active, next }
    setDrag(dragRef.current)
  }

  function endDrag(pointer: number, cancelled = false) {
    const active = dragRef.current
    if (!active || pointer !== active.pointer) return
    dragRef.current = null
    setDrag(null)
    if (!cancelled && !samePosition(active.next, active.initial)) savePosition(active.id, active.next)
  }

  function connectCards() {
    if (!writable || !current || !other || current.id === other.id || alreadyConnected) return
    addShape({ type: 'connection', x: 0, y: 0, width: 1, height: 1, props: { from: current.id, to: other.id } })
    setTarget('')
  }

  function removeCard(id: string) {
    if (!writable) return
    for (const connector of connectors) {
      if (connector.from.id === id || connector.to.id === id) deleteShape(connector.id)
    }
    deleteShape(id)
    setSelected('')
    setTarget('')
  }

  function restore(operation: () => void) {
    if (!writable) return
    setLocal({})
    operation()
  }

  return (
    <Paper withBorder radius="lg" className="rr-board">
      <Stack gap="md">
        <Group justify="space-between" gap="md" align="flex-start">
          <div>
            <Group gap="xs"><Shapes size={19} /><Text component="h2" fw={750} size="lg">Ideas and evidence</Text></Group>
            <Text size="sm" c="dimmed" mt={4}>Arrange ideas and connect the evidence that supports them.</Text>
          </div>
          <Group gap="xs">
            <Button size="xs" variant="light" disabled={!writable} leftSection={<Plus size={15} />} onClick={() => setEditor({ kind: 'idea', text: '' })}>Idea</Button>
            <Button size="xs" variant="light" color="teal" disabled={!writable} leftSection={<Plus size={15} />} onClick={() => setEditor({ kind: 'evidence', text: '' })}>Evidence</Button>
            <Tooltip label="Undo your last board change">
              <ActionIcon variant="default" aria-label="Undo board change" disabled={!writable} onClick={() => restore(undo)}><Undo2 size={16} /></ActionIcon>
            </Tooltip>
            <Tooltip label="Redo your last board change">
              <ActionIcon variant="default" aria-label="Redo board change" disabled={!writable} onClick={() => restore(redo)}><Redo2 size={16} /></ActionIcon>
            </Tooltip>
          </Group>
        </Group>
        {!connected && <Alert color="gray" title="Connecting to the shared board">Board editing will resume when the connection returns.</Alert>}
        <div className="rr-board-scroll" tabIndex={0} aria-label="Shared board. Scroll to see the full surface.">
          <div className="rr-board-surface" style={{ width: boardWidth, height: boardHeight }}>
            {cards.length === 0 && connected && <Text className="rr-board-empty" size="sm" c="dimmed">Add the first idea or source to start your board.</Text>}
            {connectors.map(({ id, from, to }) => <span className="rr-board-connector" style={connectorStyle(from, to)} key={id} aria-hidden="true" />)}
            {cards.map((card) => (
              <article
                key={card.id}
                className="rr-board-card"
                data-kind={card.type}
                data-selected={card.id === selected}
                style={{ left: card.x, top: card.y, width: card.width, height: card.height }}
              >
                <Group justify="space-between" gap={4} wrap="nowrap">
                  <Badge size="xs" color={card.type === 'evidence' ? 'teal' : 'violet'} variant="light">{card.type}</Badge>
                  <Group gap={3} wrap="nowrap">
                    <ActionIcon
                      variant="subtle"
                      size="sm"
                      className="rr-board-move"
                      aria-label={'Move ' + cardText(card).slice(0, 50) + '. Use arrow keys to move.'}
                      disabled={!writable}
                      onPointerDown={(event) => startDrag(event, card)}
                      onPointerMove={moveDrag}
                      onPointerUp={(event) => endDrag(event.pointerId)}
                      onPointerCancel={(event) => endDrag(event.pointerId, true)}
                      onLostPointerCapture={(event) => endDrag(event.pointerId, true)}
                      onKeyDown={(event) => {
                        const steps: Record<string, Position> = {
                          ArrowLeft: { x: -16, y: 0 }, ArrowRight: { x: 16, y: 0 },
                          ArrowUp: { x: 0, y: -16 }, ArrowDown: { x: 0, y: 16 },
                        }
                        const step = steps[event.key]
                        if (!step) return
                        event.preventDefault()
                        savePosition(card.id, boundedPosition(card.x + step.x, card.y + step.y))
                      }}
                    ><Move size={14} /></ActionIcon>
                    <ActionIcon size="sm" variant="subtle" aria-label={'Edit ' + cardText(card).slice(0, 50)} disabled={!writable} onClick={() => {
                      setSelected(card.id)
                      setTarget('')
                      setEditor({ id: card.id, kind: card.type as CardKind, text: cardText(card) })
                    }}><Pencil size={14} /></ActionIcon>
                  </Group>
                </Group>
                <button
                  type="button"
                  className="rr-board-card-text"
                  aria-pressed={card.id === selected}
                  onClick={() => {
                    setSelected(card.id)
                    setTarget('')
                  }}
                >{cardText(card)}</button>
              </article>
            ))}
          </div>
        </div>
        {current && (
          <Group gap="xs" align="end">
            <NativeSelect
              label="Connect selected card to"
              value={target}
              disabled={!writable}
              onChange={(event) => setTarget(event.currentTarget.value)}
              data={[
                { value: '', label: 'Choose a card' },
                ...cards.filter((card) => card.id !== selected).map((card) => ({ value: card.id, label: cardText(card).slice(0, 65) })),
              ]}
            />
            <Button variant="light" leftSection={<Link2 size={15} />} disabled={!writable || !other || alreadyConnected} onClick={connectCards}>{alreadyConnected ? 'Already connected' : 'Connect'}</Button>
            {connectors.filter(({ from, to }) => from.id === selected || to.id === selected).map(({ id, from, to }) => (
              <Button key={id} variant="default" disabled={!writable} onClick={() => deleteShape(id)}>Unlink {cardText(from.id === selected ? to : from).slice(0, 22)}</Button>
            ))}
            <Button variant="subtle" color="red" disabled={!writable} leftSection={<Trash2 size={15} />} onClick={() => removeCard(selected)}>Remove card</Button>
          </Group>
        )}
      </Stack>
      <Modal opened={Boolean(editor)} onClose={() => setEditor(null)} title={(editor?.id ? 'Edit ' : 'Add ') + (editor?.kind ?? 'card')}>
        {editor && <form onSubmit={(event) => { event.preventDefault(); saveCard() }}>
          <Stack>
            <Textarea label={editor.kind === 'evidence' ? 'Evidence and source' : 'Idea'} value={editor.text} onChange={(event) => setEditor({ ...editor, text: event.currentTarget.value })} data-autofocus autoComplete="off" maxLength={240} minRows={3} autosize required />
            <Button type="submit" disabled={!writable || !editor.text.trim()}>Save card</Button>
          </Stack>
        </form>}
      </Modal>
    </Paper>
  )
}
