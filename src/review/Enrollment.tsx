import { Badge, Button, Group, Stack, Text, TextInput } from '@mantine/core'
import { CheckCircle2, GraduationCap, Ticket } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { call } from '../client'
import { PaidInviteSeat } from '../providers/controls'
import { isProductId } from '../providers/products'
import type { Classroom, Team } from '../shared'
import { FormError, Panel, useRequest } from './ui'

type InviteDetails = { classroom: Classroom; team: Team | null; paid: boolean; productId?: string }
type InvitePreview = { token: string; details: InviteDetails }
const inviteStorageKey = 'revision-room-invite'

function extractToken(input: string) {
  const value = input.trim()
  try {
    return new URL(value).searchParams.get('invite')?.trim() ?? ''
  } catch {
    return value
  }
}

export function Enrollment({ onRefresh }: { onRefresh: () => void | Promise<void> }) {
  const [search, setSearch] = useSearchParams()
  const invite = search.get('invite') ?? ''
  const [input, setInput] = useState(invite)
  const [preview, setPreview] = useState<InvitePreview | null>(null)
  const [joined, setJoined] = useState<InviteDetails | null>(null)
  const { run: runPreview, pending, error } = useRequest()

  const load = useCallback(async (token: string) => {
    setJoined(null)
    setPreview(null)
    await runPreview(async () => {
      if (!token) throw new Error('Enter the invitation code or link from your instructor.')
      const details = await call<InviteDetails>('invite-preview', { token })
      if (details.paid) saveCheckoutInvite(token)
      setPreview({ token, details })
    })
  }, [runPreview])

  useEffect(() => {
    if (!invite) return
    setInput(invite)
    void load(invite)
  }, [invite, load])

  async function claim(token: string) {
    setJoined(await call<InviteDetails>('invite-redeem', { token }))
    setPreview(null)
    setInput('')
    saveCheckoutInvite(null)
    setSearch((current) => {
      const next = new URLSearchParams(current)
      next.delete('invite')
      return next
    }, { replace: true })
    await onRefresh()
  }

  return <>
    <header className="page-heading"><div><h1>Class enrollment</h1><p>Open an invitation from your instructor to join a class.</p></div></header>
    <Panel title="Join with an invitation" icon={Ticket} className="enrollment-panel">
      <Stack gap="md">
        {joined && <EnrollmentConfirmation joined={joined} />}
        <form className="enrollment-form" onSubmit={(event) => { event.preventDefault(); void load(extractToken(input)) }}>
          <TextInput label="Invitation link or code" placeholder="Paste an invitation link or code" value={input}
            onChange={(event) => setInput(event.currentTarget.value)} required maxLength={1024} />
          <Button type="submit" loading={pending}>Open invitation</Button>
        </form>
        <FormError error={error} />
        {preview && <InvitationSummary preview={preview} onClaim={() => claim(preview.token)} />}
      </Stack>
    </Panel>
  </>
}

function saveCheckoutInvite(token: string | null) {
  try {
    if (token) window.sessionStorage.setItem(inviteStorageKey, token)
    else window.sessionStorage.removeItem(inviteStorageKey)
  } catch { /* A learner can still reopen the invitation link. */ }
}

function EnrollmentConfirmation({ joined }: { joined: InviteDetails }) {
  return <div className="enrollment-confirmation" role="status">
    <CheckCircle2 size={18} aria-hidden="true" />
    <span>You joined <strong>{joined.classroom.title}</strong>{joined.team && ` · ${joined.team.name}`}.</span>
  </div>
}

function InvitationSummary({ preview: { token, details }, onClaim }: { preview: InvitePreview; onClaim: () => Promise<void> }) {
  const request = useRequest()
  return <div className="review-enrollment-card">
    <Group gap="xs" align="center"><strong>{details.classroom.title}</strong><Badge variant="light">{details.paid ? 'Paid seat' : 'Class invitation'}</Badge></Group>
    {details.team && <Text size="sm" c="dimmed">{details.team.name}</Text>}
    {details.classroom.description && <Text size="sm" className="recap-copy">{details.classroom.description}</Text>}
    {details.paid ? <PaidInvitation token={token} productId={details.productId} onClaim={onClaim} /> : <Group>
      <Button leftSection={<GraduationCap size={16} />} loading={request.pending} onClick={() => { void request.run(onClaim) }}>Join class</Button>
    </Group>}
    <FormError error={request.error} />
  </div>
}

function PaidInvitation({ token, productId, onClaim }: { token: string; productId?: string; onClaim: () => Promise<void> }) {
  if (!isProductId(productId)) return <FormError error="This paid seat is unavailable. Ask your instructor for a new invitation." />
  return <PaidInviteSeat productId={productId} token={token} onClaim={onClaim} />
}
