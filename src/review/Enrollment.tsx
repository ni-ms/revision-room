import { Badge, Button, Group, Stack, Text, TextInput } from '@mantine/core'
import { GraduationCap, Ticket } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { call } from '../client'
import { PaidInviteSeat } from '../providers/controls'
import { isProductId } from '../providers/products'
import type { Classroom, Team } from '../shared'
import { FormError, Panel, useRequest } from './ui'

type InviteDetails = { classroom: Classroom; team: Team | null; paid: boolean; productId?: string }
const inviteStorageKey = 'revision-room-invite'

function extractToken(input: string) {
  const value = input.trim()
  try { return new URL(value).searchParams.get('invite')?.trim() ?? '' } catch { return value }
}

export function Enrollment({ onRefresh }: { onRefresh: () => void | Promise<void> }) {
  const [search, setSearch] = useSearchParams()
  const invite = search.get('invite') ?? ''
  const [input, setInput] = useState(invite)
  const [preview, setPreview] = useState<{ token: string; details: InviteDetails } | null>(null)
  const [joined, setJoined] = useState<InviteDetails | null>(null)
  const previewRequest = useRequest()
  const joinRequest = useRequest()

  async function load(token: string) {
    setJoined(null)
    setPreview(null)
    await previewRequest.run(async () => {
      if (!token) throw new Error('Enter the invitation code or link from your instructor.')
      const details = await call<InviteDetails>('invite-preview', { token })
      if (details.paid) {
        try { window.sessionStorage.setItem(inviteStorageKey, token) } catch { /* Link entry remains available after checkout. */ }
      }
      setPreview({ token, details })
    })
  }

  useEffect(() => {
    if (!invite) return
    setInput(invite)
    void load(invite)
  }, [invite])

  async function claim() {
    if (!preview) return
    const details = await call<InviteDetails>('invite-redeem', { token: preview.token })
    setJoined(details)
    setPreview(null)
    setInput('')
    try { window.sessionStorage.removeItem(inviteStorageKey) } catch { /* Joining is already confirmed. */ }
    setSearch((current) => { current.delete('invite'); return current }, { replace: true })
    await onRefresh()
  }

  return <>
    <section className="page-heading"><div><h1>Class enrollment</h1><p>Open an invitation from your instructor to join a class.</p></div></section>
    <Panel title="Join with an invitation" icon={Ticket}>
      <Stack gap="md">
        {joined && <Text c="teal.9" size="sm" role="status">You joined {joined.classroom.title}{joined.team && ` · ${joined.team.name}`}.</Text>}
        <form onSubmit={(event) => { event.preventDefault(); void load(extractToken(input)) }}>
          <Group align="end" gap="sm">
            <TextInput label="Invitation link or code" placeholder="Paste the invitation from your instructor" value={input} onChange={(event) => setInput(event.currentTarget.value)} required maxLength={1024} className="review-invite-input" />
            <Button type="submit" variant="default" loading={previewRequest.pending}>Open invitation</Button>
          </Group>
        </form>
        <FormError error={previewRequest.error} />
        {preview && <div className="checkout-card review-enrollment-card">
          <div>
            <Group gap="xs"><strong>{preview.details.classroom.title}</strong><Badge variant="light">{preview.details.paid ? 'Paid seat' : 'Class invitation'}</Badge></Group>
            {preview.details.team && <small>Team · {preview.details.team.name}</small>}
            {preview.details.classroom.description && <Text size="sm" mt="xs" className="recap-copy">{preview.details.classroom.description}</Text>}
          </div>
          {preview.details.paid ? (isProductId(preview.details.productId) ? <PaidInviteSeat productId={preview.details.productId} token={preview.token} onClaim={claim} /> :
            <FormError error="This paid seat is unavailable. Ask your instructor for a new invitation." />) :
            <Button leftSection={<GraduationCap size={16} />} loading={joinRequest.pending} onClick={() => { void joinRequest.run(claim) }}>Join class</Button>}
          <FormError error={joinRequest.error} />
        </div>}
      </Stack>
    </Panel>
  </>
}
