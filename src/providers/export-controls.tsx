import { Alert, Button, Stack } from '@mantine/core'
import { Download } from 'lucide-react'
import { useState } from 'react'
import type { RoomRef } from '../shared'
import type { SubmissionRef } from './audio-connection'
import { errorMessage } from './control-errors'
import { downloadResponse, fileRequest } from './file-client'

export function ReviewedExport({ assignmentId, teamId, submissionId }: SubmissionRef) {
  return <ExportButton path={`/api/revision/exports/${assignmentId}/${teamId}/${submissionId}`}
    title="Download submitted deck" fallbackName="reviewed-deck.html" />
}

export function DraftExport({ assignmentId, teamId, beforeExport, disabled }: RoomRef & {
  beforeExport?: () => Promise<void>
  disabled?: boolean
}) {
  return <ExportButton path={`/api/revision/exports/${assignmentId}/${teamId}`}
    title="Download draft" fallbackName="draft-deck.html" beforeExport={beforeExport} disabled={disabled} />
}

function ExportButton({ path, title, fallbackName, beforeExport, disabled }: {
  path: string
  title: string
  fallbackName: string
  beforeExport?: () => Promise<void>
  disabled?: boolean
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function download() {
    setBusy(true)
    setError('')
    try {
      await beforeExport?.()
      const response = await fileRequest(path, { method: 'POST' })
      await downloadResponse(response, fallbackName)
    } catch (error) {
      setError(errorMessage(error, 'The deck could not be exported. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  return <Stack gap="xs" align="flex-start">
    <Button leftSection={<Download size={15} />} loading={busy} disabled={disabled} variant="light" onClick={() => void download()}>{title}</Button>
    {error && <Alert color="yellow">{error}</Alert>}
  </Stack>
}
