import { ActionIcon, Button, Group, Modal, NativeSelect, Stack, Text, Textarea, Tooltip } from '@mantine/core'
import { Link2, Plus, Redo2, Shapes, Trash2, Undo2 } from 'lucide-react'
import { cardText, hasConnection, type BoardCard, type CardEditor, type CardKind, type useBoardCanvas } from './board-data'

type Board = ReturnType<typeof useBoardCanvas>

export function BoardTools({ writable, undo, redo, onAdd }: {
  writable: boolean; undo: () => void; redo: () => void; onAdd: (kind: CardKind) => void
}) {
  return (
    <Group justify="space-between" gap="md" align="flex-start" className="rr-board-tools">
      <div>
        <Group gap="xs"><span className="rr-learner-section-icon"><Shapes size={18} /></span><Text component="h2" fw={750} size="lg">Ideas and evidence</Text></Group>
        <Text size="sm" c="dimmed" mt={4}>Arrange ideas and connect the evidence that supports them.</Text>
      </div>
      <Group gap="xs">
        <Button size="xs" variant="light" disabled={!writable} leftSection={<Plus size={15} />} onClick={() => onAdd('idea')}>Idea</Button>
        <Button size="xs" variant="light" color="teal" disabled={!writable} leftSection={<Plus size={15} />} onClick={() => onAdd('evidence')}>Evidence</Button>
        <Tooltip label="Undo your last board change">
          <ActionIcon variant="default" aria-label="Undo board change" disabled={!writable} onClick={undo}><Undo2 size={16} /></ActionIcon>
        </Tooltip>
        <Tooltip label="Redo your last board change">
          <ActionIcon variant="default" aria-label="Redo board change" disabled={!writable} onClick={redo}><Redo2 size={16} /></ActionIcon>
        </Tooltip>
      </Group>
    </Group>
  )
}

type LinkProps = {
  board: Board
  current: BoardCard
  target: string
  setTarget: (id: string) => void
  removeCard: () => void
}

export function BoardLinks({ board, current, target, setTarget, removeCard }: LinkProps) {
  const { writable, cards, links } = board
  const otherCards = cards.filter((card) => card.id !== current.id)
  const other = otherCards.find((card) => card.id === target)
  const alreadyConnected = hasConnection(links, current.id, target)
  const neighbors = links.filter(({ from, to }) => from.id === current.id || to.id === current.id)
  const options = otherCards.map((card) => ({ value: card.id, label: cardText(card).slice(0, 65) }))

  function connect() {
    if (!writable || !other || alreadyConnected) return
    board.connect(current.id, other.id)
    setTarget('')
  }

  return (
    <Group gap="xs" align="end">
      <NativeSelect label="Connect selected card to" value={target} disabled={!writable}
        onChange={(event) => setTarget(event.currentTarget.value)}
        data={[{ value: '', label: 'Choose a card' }, ...options]} />
      <Button variant="light" leftSection={<Link2 size={15} />} disabled={!writable || !other || alreadyConnected} onClick={connect}>{alreadyConnected ? 'Already connected' : 'Connect'}</Button>
      {neighbors.map(({ id, from, to }) => (
        <Button key={id} variant="default" disabled={!writable} onClick={() => board.removeLink(id)}>Unlink {cardText(from.id === current.id ? to : from).slice(0, 22)}</Button>
      ))}
      <Button variant="subtle" color="red" disabled={!writable} leftSection={<Trash2 size={15} />} onClick={removeCard}>Remove card</Button>
    </Group>
  )
}

export function EditBoardCard({ editor, writable, onChange, onClose, onSave }: {
  editor: CardEditor | null
  writable: boolean
  onChange: (editor: CardEditor) => void
  onClose: () => void
  onSave: (editor: CardEditor) => void
}) {
  const title = (editor?.id ? 'Edit ' : 'Add ') + (editor?.kind ?? 'card')
  return (
    <Modal opened={Boolean(editor)} onClose={onClose} title={title}>
      {editor && <form onSubmit={(event) => { event.preventDefault(); onSave(editor) }}>
        <Stack>
          <Textarea label={editor.kind === 'evidence' ? 'Evidence and source' : 'Idea'} value={editor.text}
            onChange={(event) => onChange({ ...editor, text: event.currentTarget.value })} data-autofocus autoComplete="off" maxLength={240} minRows={3} autosize required />
          <Button type="submit" disabled={!writable || !editor.text.trim()}>Save card</Button>
        </Stack>
      </form>}
    </Modal>
  )
}
