// @vitest-environment jsdom
import { act, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { renderApp } from '../../../support/render'
import { ToastProvider, useToast } from '@/components/ui/display/Toast'

function Notifications() {
  const notifications = useToast()
  return (
    <>
      <button onClick={() => notifications.success('Saved', 'Your draft is ready')}>Save</button>
      <button onClick={() => notifications.error('Failed')}>Fail</button>
      <button onClick={() => notifications.toast({ type: 'info', title: 'Pinned', duration: 0 })}>Pin</button>
      <button onClick={notifications.dismissAll}>Clear</button>
    </>
  )
}
afterEach(() => vi.useRealTimers())
it('limits the visible queue and keeps persistent notifications after temporary ones expire', () => {
  vi.useFakeTimers()
  renderApp(
    <ToastProvider maxToasts={2}>
      <Notifications />
    </ToastProvider>,
  )
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
  click('Save')
  expect(screen.getByRole('alert').textContent).toContain('Your draft is ready')
  click('Pin')
  click('Fail')
  expect(screen.queryByText('Saved')).toBeNull()
  act(() => vi.advanceTimersByTime(5000))
  expect(screen.getByRole('alert').textContent).toContain('Pinned')
  click('Clear')
  expect(screen.queryByRole('alert')).toBeNull()
})
it('dismisses a single notification without removing its neighbor', () => {
  vi.useFakeTimers()
  renderApp(
    <ToastProvider>
      <Notifications />
    </ToastProvider>,
  )
  fireEvent.click(screen.getByText('Save'))
  fireEvent.click(screen.getByText('Fail'))
  fireEvent.click(within(screen.getAllByRole('alert')[0]).getByRole('button', { name: 'Dismiss' }))
  act(() => vi.advanceTimersByTime(150))
  expect(screen.getAllByRole('alert')).toHaveLength(1)
  expect(screen.getByRole('alert').textContent).toContain('Failed')
})
