import type { CSSProperties, KeyboardEvent } from 'react'
import { ActionIcon, Badge, Group, Text } from '@mantine/core'
import { Move, Pencil } from 'lucide-react'
import {
  boardHeight, boardWidth, boundedPosition, cardText, type BoardCard, type Connection, type Position,
} from './board-data'
import type { useBoardDrag } from './board-drag'

const keySteps: Record<string, Position> = {
  ArrowLeft: { x: -16, y: 0 }, ArrowRight: { x: 16, y: 0 },
  ArrowUp: { x: 0, y: -16 }, ArrowDown: { x: 0, y: 16 },
}

function connectorStyle(from: BoardCard, to: BoardCard): CSSProperties {
  const x = from.x + from.width / 2
  const y = from.y + from.height / 2
  const dx = to.x + to.width / 2 - x
  const dy = to.y + to.height / 2 - y
  return { left: x, top: y, width: Math.hypot(dx, dy), transform: 'rotate(' + Math.atan2(dy, dx) + 'rad)' }
}

type CardActions = {
  writable: boolean
  drag: ReturnType<typeof useBoardDrag>
  onSelect: (id: string) => void
  onEdit: (card: BoardCard) => void
  savePosition: (id: string, position: Position) => void
}

function Card({ card, selected, actions }: { card: BoardCard; selected: boolean; actions: CardActions }) {
  const { writable, drag, onSelect, onEdit, savePosition } = actions
  const title = cardText(card)
  function moveByKey(event: KeyboardEvent<HTMLButtonElement>) {
    const step = keySteps[event.key]
    if (!step) return
    event.preventDefault()
    savePosition(card.id, boundedPosition(card.x + step.x, card.y + step.y))
  }
  return (
    <article className="rr-board-card" data-kind={card.type} data-selected={selected}
      style={{ left: card.x, top: card.y, width: card.width, height: card.height }}>
      <Group justify="space-between" gap={4} wrap="nowrap">
        <Badge size="xs" color={card.type === 'evidence' ? 'teal' : 'violet'} variant="light">{card.type}</Badge>
        <Group gap={3} wrap="nowrap">
          <ActionIcon
            variant="subtle"
            size="sm"
            className="rr-board-move"
            aria-label={'Move ' + title.slice(0, 50) + '. Use arrow keys to move.'}
            disabled={!writable}
            onPointerDown={(event) => drag.start(event, card)}
            onPointerMove={drag.move}
            onPointerUp={(event) => drag.end(event)}
            onPointerCancel={(event) => drag.end(event, true)}
            onLostPointerCapture={(event) => drag.end(event, true)}
            onKeyDown={moveByKey}
          ><Move size={14} /></ActionIcon>
          <ActionIcon size="sm" variant="subtle" aria-label={'Edit ' + title.slice(0, 50)} disabled={!writable} onClick={() => onEdit(card)}><Pencil size={14} /></ActionIcon>
        </Group>
      </Group>
      <button type="button" className="rr-board-card-text" aria-pressed={selected} onClick={() => onSelect(card.id)}>{title}</button>
    </article>
  )
}

type SurfaceProps = { cards: BoardCard[]; links: Connection[]; selected: string; connected: boolean; actions: CardActions }

export function BoardSurface({ cards, links, selected, connected, actions }: SurfaceProps) {
  const { display } = actions.drag
  return (
    <div className="rr-board-scroll" tabIndex={0} aria-label="Shared board. Scroll to see the full surface.">
      <div className="rr-board-surface" style={{ width: boardWidth, height: boardHeight }}>
        {cards.length === 0 && connected && <Text className="rr-board-empty" size="sm" c="dimmed">Add the first idea or source to start your board.</Text>}
        {links.map(({ id, from, to }) => <span className="rr-board-connector" style={connectorStyle(display(from), display(to))} key={id} aria-hidden="true" />)}
        {cards.map((card) => <Card key={card.id} card={display(card)} selected={card.id === selected} actions={actions} />)}
      </div>
    </div>
  )
}
