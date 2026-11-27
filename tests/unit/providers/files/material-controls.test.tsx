// @vitest-environment jsdom
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { renderApp } from '../../../support/render'
import { MaterialsPanel } from '@/providers/files/material-controls'
import { DraftExport, ReviewedExport } from '@/providers/files/export-controls'
import { ReminderPreference } from '@/providers/mail/reminder-preference'

const service = vi.hoisted(() => ({ call: vi.fn(), fileRequest: vi.fn(), downloadResponse: vi.fn() }))
vi.mock('@/app/client', () => ({ call: service.call }))
vi.mock('@/providers/files/file-client', () => service)
beforeEach(() => vi.resetAllMocks())
const button = (name: string) => screen.getByRole('button', { name })
it('uploads a team file, refreshes the list, and retries a failed download', async () => {
  const file = new File(['Reference'], 'source.txt')
  const row = { id: 'file', name: file.name, teamId: 'team' }
  service.call
    .mockRejectedValueOnce(new Error('List unavailable'))
    .mockResolvedValueOnce([])
    .mockResolvedValue([row])
  const view = renderApp(<MaterialsPanel assignmentId="work" teamId="team" canUpload />)
  await screen.findByText('List unavailable')
  fireEvent.click(button('Refresh'))
  await screen.findByText('No teaching materials yet.')
  fireEvent.change(view.container.querySelector('input[type=file]')!, { target: { files: [file] } })
  fireEvent.click(button('Upload'))
  await screen.findByRole('button', { name: 'Download' })
  const [url, request] = service.fileRequest.mock.calls[0]
  expect(url).toBe('/api/revision/materials?assignmentId=work&teamId=team')
  expect(request.body.get('file').name).toBe('source.txt')
  service.fileRequest.mockRejectedValueOnce(new Error('File offline'))
  fireEvent.click(button('Download'))
  await screen.findByText('File offline')
  const response = new Response('contents')
  service.fileRequest.mockResolvedValueOnce(response)
  fireEvent.click(button('Download'))
  await waitFor(() => expect(service.downloadResponse).toHaveBeenCalledWith(response, 'source.txt'))
})
it('flushes draft changes before export and keeps reviewed downloads version-specific', async () => {
  const flush = vi.fn().mockRejectedValueOnce(new Error('Unsaved slide')).mockResolvedValue(undefined)
  const view = renderApp(<DraftExport assignmentId="work" teamId="team" beforeExport={flush} />)
  fireEvent.click(button('Download draft'))
  await screen.findByText('Unsaved slide')
  expect(service.fileRequest).not.toHaveBeenCalled()
  fireEvent.click(button('Download draft'))
  await waitFor(() =>
    expect(service.fileRequest).toHaveBeenCalledWith('/api/revision/exports/work/team', { method: 'POST' }),
  )
  view.rerender(<ReviewedExport assignmentId="work" teamId="team" submissionId="version1" />)
  fireEvent.click(button('Download submitted deck'))
  await waitFor(() =>
    expect(service.fileRequest).toHaveBeenCalledWith('/api/revision/exports/work/team/version1', {
      method: 'POST',
    }),
  )
})
it('shows the saved reminder preference and restores the previous state after a failed change', async () => {
  service.call
    .mockRejectedValueOnce('unavailable')
    .mockResolvedValueOnce({ enabled: true })
    .mockRejectedValueOnce(new Error('Save failed'))
    .mockResolvedValueOnce({ enabled: false })
  renderApp(<ReminderPreference classId="class" />)
  await screen.findByText(/preference could not be loaded/)
  fireEvent.click(button('Retry'))
  const toggle = screen.getByRole('switch') as HTMLInputElement
  await waitFor(() => expect(toggle.checked).toBe(true))
  fireEvent.click(toggle)
  await screen.findByText('Save failed')
  expect(toggle.checked).toBe(true)
  fireEvent.click(toggle)
  await waitFor(() => expect(toggle.checked).toBe(false))
})
