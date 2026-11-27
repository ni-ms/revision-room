import { useState } from 'react'
import { Alert, Paper, Stack } from '@mantine/core'
import { BoardLinks, BoardTools, EditBoardCard } from './board-controls'
import { cardText, useBoardCanvas, type BoardCard, type CardEditor } from './board-data'
import { useBoardDrag } from './board-drag'
import { BoardSurface } from './board-surface'
import '../workspace.css'

export function PlanningBoard({ roomId }: { roomId: string }) {
  const board = useBoardCanvas(roomId)
  const { cards, links, connected, writable, savePosition } = board
  const [editor, setEditor] = useState<CardEditor | null>(null)
  const [selected, setSelected] = useState('')
  const [target, setTarget] = useState('')
  const current = cards.find((card) => card.id === selected)
  const drag = useBoardDrag({ writable, onSelect: select, savePosition })

  function select(id: string) {
    setSelected(id)
    setTarget('')
  }

  function edit(card: BoardCard) {
    select(card.id)
    setEditor({ id: card.id, kind: card.type, text: cardText(card) })
  }

  function remove() {
    if (!writable) return
    board.removeCard(selected)
    select('')
  }

  function save(next: CardEditor) {
    const text = next.text.trim()
    if (!writable || !text) return
    if (next.id) board.updateCard(next.id, text)
    else board.addCard(next.kind, text)
    setEditor(null)
  }

  return (
    <Paper withBorder radius="lg" className="rr-board">
      <Stack gap="md">
        <BoardTools writable={writable} undo={board.undo} redo={board.redo} onAdd={(kind) => setEditor({ kind, text: '' })} />
        {!connected && <Alert color="gray" title="Connecting to the shared board">Board editing will resume when the connection returns.</Alert>}
        <BoardSurface cards={cards} links={links} selected={selected} connected={connected} actions={{ writable, drag, savePosition, onSelect: select, onEdit: edit }} />
        {current && <BoardLinks board={board} current={current} target={target} setTarget={setTarget} removeCard={remove} />}
      </Stack>
      <EditBoardCard editor={editor} writable={writable} onChange={setEditor} onClose={() => setEditor(null)} onSave={save} />
    </Paper>
  )
}
