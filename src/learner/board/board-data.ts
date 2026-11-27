import { useEffect, useState } from 'react'
import { useCanvas } from 'deepspace'

export type CanvasShape = ReturnType<typeof useCanvas>['shapes'][number]
export type CardKind = 'idea' | 'evidence'
export type Position = { x: number; y: number }
export type BoardCard = CanvasShape & { type: CardKind }
export type Connection = { id: string; from: BoardCard; to: BoardCard }
export type CardEditor = { id?: string; kind: CardKind; text: string }

type Patch<T> = { before: T; after: T }
type OptimisticCard = { position?: Patch<Position>; text?: Patch<string> }

const cardWidth = 180
const cardHeight = 104
export const boardWidth = 960
export const boardHeight = 524
const margin = 16

export function cardText(shape: CanvasShape) {
  return typeof shape.props.text === 'string' ? shape.props.text : ''
}

export function samePosition(a: Position, b: Position) {
  return a.x === b.x && a.y === b.y
}

export function boundedPosition(x: number, y: number): Position {
  return {
    x: Math.max(margin, Math.min(boardWidth - cardWidth - margin, x)),
    y: Math.max(margin, Math.min(boardHeight - cardHeight - margin, y)),
  }
}

function positionPatch(card: CanvasShape, patch?: Patch<Position>) {
  return patch && samePosition(card, patch.before) ? patch : undefined
}

function textPatch(card: CanvasShape, patch?: Patch<string>) {
  return patch && cardText(card) === patch.before ? patch : undefined
}

function settleLocal(previous: Record<string, OptimisticCard>, shapes: CanvasShape[]) {
  const byId = new Map(shapes.map((shape) => [shape.id, shape]))
  const next: Record<string, OptimisticCard> = {}
  let changed = false

  for (const [id, patch] of Object.entries(previous)) {
    const shape = byId.get(id)
    if (!shape) {
      changed = true
      continue
    }
    const position = positionPatch(shape, patch.position)
    const text = textPatch(shape, patch.text)
    if (position !== patch.position || text !== patch.text) changed = true
    if (position || text) next[id] = { position, text }
  }
  return changed ? next : previous
}

function isCard(shape: CanvasShape): shape is BoardCard {
  return shape.type === 'idea' || shape.type === 'evidence'
}

function localCard(card: BoardCard, patch: OptimisticCard = {}): BoardCard {
  const position = positionPatch(card, patch.position)?.after ?? card
  const text = textPatch(card, patch.text)?.after ?? cardText(card)
  return { ...card, x: position.x, y: position.y, props: { ...card.props, text } }
}

function cardConnections(shapes: CanvasShape[], cards: BoardCard[]) {
  const byId = new Map(cards.map((card) => [card.id, card]))
  return shapes.filter(({ type }) => type === 'connection').flatMap((shape): Connection[] => {
    const from = byId.get(String(shape.props.from))
    const to = byId.get(String(shape.props.to))
    return from && to ? [{ id: shape.id, from, to }] : []
  })
}

export function hasConnection(links: Connection[], fromId: string, toId: string) {
  return links.some(({ from, to }) => {
    if (from.id === fromId) return to.id === toId
    return to.id === fromId && from.id === toId
  })
}

export function useBoardCanvas(roomId: string) {
  const canvas = useCanvas(roomId)
  const { shapes, connected, canWrite } = canvas
  const [local, setLocal] = useState<Record<string, OptimisticCard>>({})
  const writable = connected && canWrite

  useEffect(() => {
    setLocal((previous) => settleLocal(previous, connected ? shapes : []))
  }, [connected, shapes])

  const cards = shapes.filter(isCard).map((card) => localCard(card, local[card.id]))
  const links = cardConnections(shapes, cards)

  function updateCard(id: string, text: string) {
    const card = shapes.find((shape) => shape.id === id)
    if (!card) return
    setLocal((previous) => ({ ...previous, [id]: { ...previous[id], text: { before: cardText(card), after: text } } }))
    canvas.updateShape(id, { text })
  }

  function addCard(kind: CardKind, text: string) {
    const position = boundedPosition(28 + (cards.length % 4) * 210, 28 + (Math.floor(cards.length / 4) % 4) * 122)
    canvas.addShape({ type: kind, ...position, width: cardWidth, height: cardHeight, props: { text } })
  }

  function savePosition(id: string, position: Position) {
    if (!writable) return
    const before = shapes.find((shape) => shape.id === id)
    if (!before) return
    setLocal((previous) => ({
      ...previous,
      [id]: { ...previous[id], position: { before: { x: before.x, y: before.y }, after: position } },
    }))
    canvas.moveShape(id, position.x, position.y)
  }

  function connect(from: string, to: string) {
    canvas.addShape({ type: 'connection', x: 0, y: 0, width: 1, height: 1, props: { from, to } })
  }

  function removeCard(id: string) {
    const attached = links.filter(({ from, to }) => from.id === id || to.id === id)
    attached.forEach((link) => canvas.deleteShape(link.id))
    canvas.deleteShape(id)
  }

  function restore(operation: () => void) {
    if (!writable) return
    setLocal({})
    operation()
  }

  return {
    cards, links, writable, connected, addCard, updateCard, savePosition, connect, removeCard,
    removeLink: canvas.deleteShape,
    undo: () => restore(canvas.undo),
    redo: () => restore(canvas.redo),
  }
}
