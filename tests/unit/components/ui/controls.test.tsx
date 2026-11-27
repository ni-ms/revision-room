// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { renderApp } from '../../../support/render'
import { Checkbox } from '@/components/ui/forms/Checkbox'
import { ConfirmModal } from '@/components/ui/overlays/Modal'
import { EmptyState } from '@/components/ui/display/EmptyState'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/forms/Select'

it('handles mixed checkboxes in controlled and uncontrolled forms', () => {
  const changed = vi.fn()
  const view = renderApp(<Checkbox defaultChecked="indeterminate" onCheckedChange={changed} />)
  const checkbox = screen.getByRole('checkbox')
  expect(checkbox.getAttribute('aria-checked')).toBe('mixed')
  fireEvent.click(checkbox)
  expect(changed).toHaveBeenCalledWith(true)
  expect(checkbox.getAttribute('aria-checked')).toBe('true')
  view.unmount()
  renderApp(<Checkbox checked="indeterminate" />)
  expect(screen.getByRole('checkbox').getAttribute('aria-checked')).toBe('mixed')
})
it('labels a confirmation dialog and disables actions during an outstanding request', () => {
  const confirm = vi.fn()
  const close = vi.fn()
  const props = { open: true, title: 'Remove slide?', onClose: close, onConfirm: confirm }
  const view = renderApp(<ConfirmModal {...props} description="Speaker notes will also be removed." />)
  const dialog = within(screen.getByRole('dialog', { name: 'Remove slide?' }))
  fireEvent.click(dialog.getByRole('button', { name: 'Confirm' }))
  fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }))
  expect(confirm).toHaveBeenCalledOnce()
  expect(close).toHaveBeenCalledOnce()
  view.rerender(<ConfirmModal {...props} loading confirmText="Remove" />)
  expect((dialog.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(true)
})
it('renders primary and secondary actions when an empty state offers them', () => {
  const create = vi.fn()
  const join = vi.fn()
  const view = renderApp(<EmptyState title="No classes" />)
  expect(screen.queryByRole('button')).toBeNull()
  view.rerender(
    <EmptyState
      title="No classes"
      description="Choose how to begin"
      icon={<span>Class</span>}
      action={{ label: 'Create', onClick: create }}
      secondaryAction={{ label: 'Join', onClick: join }}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Create' }))
  fireEvent.click(screen.getByRole('button', { name: 'Join' }))
  expect(create).toHaveBeenCalledOnce()
  expect(join).toHaveBeenCalledOnce()
})
it('displays the label of a selected option even before the popup mounts', () => {
  function field(value?: string) {
    return (
      <Select value={value}>
        <SelectTrigger>
          <SelectValue placeholder="Choose" />
        </SelectTrigger>
        <SelectContent>
          <>
            <SelectItem value="r">Research</SelectItem>
            <SelectItem value="p">Proposal</SelectItem>
          </>
        </SelectContent>
      </Select>
    )
  }
  const view = renderApp(field('r'))
  expect(screen.getByRole('combobox').textContent).toContain('Research')
  view.rerender(field('p'))
  expect(screen.getByRole('combobox').textContent).toContain('Proposal')
  view.rerender(field(''))
  expect(screen.getByRole('combobox').textContent).toContain('Choose')
})
