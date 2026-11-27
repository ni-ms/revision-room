// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { renderApp } from '../../support/render'
import { ErrorScreen } from '@/components/ErrorScreen'

it.each([
  ['Minified React error #310', 'A component changed how many hooks it runs', 310],
  ['See https://react.dev/errors/301', 'Too many re-renders', 301],
  ['Details?invariant=999', 'React error #999', 999],
] as const)('explains %s and links to the decoded error', (message, title, code) => {
  const reset = vi.fn()
  renderApp(<ErrorScreen error={new Error(message)} onReset={reset} />)
  expect(screen.getByRole('heading').textContent).toBe(title)
  expect(screen.getByRole('link').getAttribute('href')).toBe('https://react.dev/errors/' + code)
  expect(screen.getByText('Show stack trace')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Reload' }))
  expect(reset).toHaveBeenCalledOnce()
})
it('shows raw string errors and handles thrown non-error objects', () => {
  const view = renderApp(<ErrorScreen error="Offline" />)
  expect(screen.getByText('Offline')).toBeTruthy()
  expect(screen.queryByRole('link')).toBeNull()
  view.rerender(<ErrorScreen error={{}} />)
  expect(screen.getByRole('heading').textContent).toBe('Something went wrong')
  expect(screen.queryByText('Show stack trace')).toBeNull()
})
