import { Alert, Button, CopyButton, Group, Select, Stack, Text, TextInput } from '@mantine/core'
import { useRef, useState } from 'react'
import { call } from '../../app/client'
import type { Team } from '../../shared'
import { errorMessage } from '../../lib/error-message'
import type { InvitationDelivery } from '../mail/mail'
import { oneTimeProducts } from './products'

type InviteResult = { link: string; delivery: InvitationDelivery; message?: string }

export function InvitePanel({ classId, teams }: { classId: string; teams: Team[] }) {
  const [email, setEmail] = useState('')
  const [teamId, setTeamId] = useState<string | null>(null)
  const [productId, setProductId] = useState('free')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<InviteResult>()
  const [error, setError] = useState('')
  const requestId = useRef<string | undefined>(undefined)

  async function invite(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    try {
      const result = await call<InviteResult>('invitations.create', {
        classId, teamId, email: email.trim(), productId: productId === 'free' ? undefined : productId,
        requestId: requestId.current ??= crypto.randomUUID(),
      })
      setResult(result)
      setEmail('')
      requestId.current = undefined
    } catch (error) {
      setError(errorMessage(error, 'This invitation could not be created. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  return <Stack gap="sm">
    <form onSubmit={invite}>
      <Stack gap="sm">
        <TextInput type="email" label="Learner email" value={email} onChange={(event) => setEmail(event.currentTarget.value)} required disabled={busy} maxLength={254} />
        <Group align="flex-end" grow>
          <Select label="Enrollment" value={teamId ?? 'class'} onChange={(value) => setTeamId(value === 'class' ? null : value)}
            data={[{ value: 'class', label: 'Class invitation' }, ...teams.map((team) => ({ value: team.id, label: team.name }))]} allowDeselect={false} disabled={busy} />
          <Select label="Seat" value={productId} onChange={(value) => setProductId(value ?? 'free')} allowDeselect={false} disabled={busy}
            data={[
              { value: 'free', label: 'Free invitation' },
              ...oneTimeProducts.map((product) => ({ value: product.productId, label: `${product.productId === 'workshop-seat' ? 'Workshop' : 'Tutoring'} · $${(product.amountCents / 100).toFixed(2)}` })),
            ]} />
        </Group>
        {productId !== 'free' && <Text size="sm" c="dimmed">Paid seats require Stripe Connect in the app owner’s DeepSpace Earnings dashboard.</Text>}
        <Group><Button type="submit" loading={busy}>Create invitation</Button></Group>
      </Stack>
    </form>
    {result && <Alert color={result.delivery === 'sent' ? 'teal' : 'yellow'} title={result.delivery === 'sent' ? 'Invitation emailed' : 'Invitation link ready'}>
      <Stack gap="xs">
        {result.message && <Text size="sm">{result.message}</Text>}
        <Group><CopyButton value={result.link}>{({ copied, copy }) => <Button size="xs" variant="light" onClick={copy}>{copied ? 'Link copied' : 'Copy invitation link'}</Button>}</CopyButton></Group>
      </Stack>
    </Alert>}
    {error && <Alert color="red">{error}</Alert>}
  </Stack>
}

