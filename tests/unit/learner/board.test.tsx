// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { renderApp } from '../../support/render'
import { PlanningBoard } from '@/learner/board/board'

const canvas = vi.hoisted(() => ({
  connected: true,
  canWrite: true,
  shapes: [] as ReturnType<typeof shape>[],
  moveShape: vi.fn(),
  updateShape: vi.fn(),
  addShape: vi.fn(),
  deleteShape: vi.fn(),
  undo: vi.fn(),
  redo: vi.fn(),
}))
vi.mock('deepspace', () => ({ useCanvas: () => canvas }))
function shape(id: string, type: string, props: object) {
  return { id, type, props, x: 16, y: 16, width: 180, height: 104 }
}
const idea = shape('idea1', 'idea', { text: 'My idea' })
const evidence = shape('source', 'evidence', { text: 'Source' })
const link = shape('link1', 'connection', { from: 'source', to: 'idea1' })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
beforeEach(() => {
  vi.clearAllMocks()
  Object.assign(canvas, { connected: true, canWrite: true, shapes: [idea, evidence] })
})

it('edits card text optimistically and reconciles it when a teammate changes the card', () => {
  const view = renderApp(<PlanningBoard roomId="team" />)
  fireEvent.click(button('Edit My idea'))
  const dialog = within(screen.getByRole('dialog'))
  fireEvent.change(dialog.getByRole('textbox'), { target: { value: ' Revised idea ' } })
  fireEvent.click(dialog.getByRole('button', { name: 'Save card' }))
  expect(canvas.updateShape).toHaveBeenCalledWith('idea1', { text: 'Revised idea' })
  expect(button('Revised idea')).toBeTruthy()
  canvas.shapes = [{ ...idea, props: { text: 'Team revision' } }, evidence]
  view.rerender(<PlanningBoard roomId="team" />)
  expect(button('Team revision')).toBeTruthy()
})

it('adds an evidence card and enables creating a connection only between distinct unlinked cards', () => {
  const view = renderApp(<PlanningBoard roomId="team" />)
  fireEvent.click(button('Evidence'))
  fireEvent.change(screen.getByRole('textbox', { name: /Evidence and source/ }), {
    target: { value: ' Citation ' },
  })
  fireEvent.click(button('Save card'))
  expect(canvas.addShape).toHaveBeenCalledWith(
    expect.objectContaining({ type: 'evidence', props: { text: 'Citation' } }),
  )
  fireEvent.click(button('My idea'))
  const target = screen.getByLabelText('Connect selected card to')
  expect((button('Connect') as HTMLButtonElement).disabled).toBe(true)
  fireEvent.change(target, { target: { value: 'source' } })
  fireEvent.click(button('Connect'))
  expect(canvas.addShape).toHaveBeenLastCalledWith(
    expect.objectContaining({ type: 'connection', props: { from: 'idea1', to: 'source' } }),
  )
  canvas.shapes = [idea, evidence, link, shape('dangling', 'connection', { from: 'missing', to: 'source' })]
  view.rerender(<PlanningBoard roomId="team" />)
  fireEvent.change(target, { target: { value: 'source' } })
  expect((button('Already connected') as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(button('Unlink Source'))
  expect(canvas.deleteShape).toHaveBeenCalledWith('link1')
  fireEvent.click(button('Remove card'))
  expect(canvas.deleteShape.mock.calls.slice(-2)).toEqual([['link1'], ['idea1']])
})

it('moves cards within the board bounds and clears local changes on undo or redo', () => {
  renderApp(<PlanningBoard roomId="team" />)
  const move = button(/^Move My idea/)
  fireEvent.keyDown(move, { key: 'Enter' })
  expect(canvas.moveShape).not.toHaveBeenCalled()
  fireEvent.keyDown(move, { key: 'ArrowLeft' })
  expect(canvas.moveShape).toHaveBeenLastCalledWith('idea1', 16, 16)
  fireEvent.keyDown(move, { key: 'ArrowDown' })
  expect(canvas.moveShape).toHaveBeenLastCalledWith('idea1', 16, 32)
  fireEvent.click(button('Undo board change'))
  fireEvent.click(button('Redo board change'))
  expect(canvas.undo).toHaveBeenCalledOnce()
  expect(canvas.redo).toHaveBeenCalledOnce()
})

it('distinguishes an empty board from a disconnected one', () => {
  canvas.shapes = []
  const view = renderApp(<PlanningBoard roomId="team" />)
  expect(screen.getByText(/Add the first idea/)).toBeTruthy()
  canvas.connected = false
  view.rerender(<PlanningBoard roomId="team" />)
  expect(screen.getByText('Connecting to the shared board')).toBeTruthy()
  expect((button('Idea') as HTMLButtonElement).disabled).toBe(true)
  expect(screen.queryByText(/Add the first idea/)).toBeNull()
})

it('previews a pointer drag, ignores another pointer, and only persists a completed move', () => {
  renderApp(<PlanningBoard roomId="team" />)
  const move = button(/^Move My idea/)
  Object.defineProperty(move, 'setPointerCapture', { value: vi.fn() })
  const point = (type: string, pointerId: number, clientX: number, clientY: number) => {
    const event = new MouseEvent(type, { bubbles: true, button: 0, clientX, clientY })
    Object.defineProperty(event, 'pointerId', { value: pointerId })
    fireEvent(move, event)
  }
  point('pointerdown', 1, 10, 10)
  point('pointermove', 2, 200, 200)
  point('pointerup', 2, 200, 200)
  expect(move.closest('article')?.style.left).toBe('16px')
  point('pointermove', 1, 30, 60)
  expect(move.closest('article')?.style.top).toBe('66px')
  point('pointercancel', 1, 30, 60)
  expect(canvas.moveShape).not.toHaveBeenCalled()
  point('pointerdown', 1, 0, 0)
  point('pointermove', 1, 2000, 2000)
  point('pointerup', 1, 2000, 2000)
  expect(canvas.moveShape).toHaveBeenCalledWith('idea1', 764, 404)
})
