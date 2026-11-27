import { Alert, Button, Stack, Switch } from '@mantine/core'
import { useEffect, useState } from 'react'
import { call } from '../../app/client'
import { errorMessage } from '../../lib/error-message'

export function ReminderPreference({ classId }: { classId: string }) {
  return <ClassReminderPreference key={classId} classId={classId} />
}

function ClassReminderPreference({ classId }: { classId: string }) {
  const [enabled, setEnabled] = useState(false)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    void call<{ enabled: boolean }>('reminders.preference', { classId })
      .then((preference) => { if (active) setEnabled(preference.enabled) })
      .catch((error) => { if (active) setError(errorMessage(error, 'The reminder preference could not be loaded.')) })
      .finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [classId, reload])

  async function change(next: boolean) {
    setBusy(true)
    setError('')
    try {
      const preference = await call<{ enabled: boolean }>('reminders.opt-in', { classId, enabled: next })
      setEnabled(preference.enabled)
    } catch (error) {
      setError(errorMessage(error, 'The reminder preference could not be saved.'))
    } finally {
      setBusy(false)
    }
  }

  return <Stack gap="xs">
    <Switch checked={enabled} disabled={busy} onChange={(event) => void change(event.currentTarget.checked)}
      label="Email reminders" description="Receive a reminder before this class’s assignment deadlines and sessions." />
    {error && <Alert color="yellow">{error} <Button variant="subtle" size="compact-xs" onClick={() => { setBusy(true); setError(''); setReload((value) => value + 1) }}>Retry</Button></Alert>}
  </Stack>
}

