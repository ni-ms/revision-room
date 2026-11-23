import { Alert, Button, CopyButton, FileInput, Group, Select, Stack, Switch, Text, TextInput } from '@mantine/core'
import { getAuthToken, useCheckout } from 'deepspace'
import type { Room, RemoteTrack } from 'livekit-client'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { call } from '../client'
import type { RoomRef, Team } from '../shared'
import type { Material } from './files'
import type { InvitationDelivery } from './mail'
import { oneTimeProducts, type ProductId } from './products'

type SubmissionRef = RoomRef & { submissionId: string }
type FileItem = Omit<Material, 'key'> & { id: string }
type InviteResult = { link: string; delivery: InvitationDelivery; message?: string }

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

async function fileRequest(path: string, init?: RequestInit) {
  const token = await getAuthToken()
  if (!token) throw new Error('Sign in to access files.')
  const response = await fetch(path, { ...init, headers: { Authorization: `Bearer ${token}` } })
  if (!response.ok) {
    const failure = await response.json().catch(() => ({})) as { error?: string }
    throw new Error(failure.error ?? 'Files are unavailable right now. Try again shortly.')
  }
  return response
}

async function downloadResponse(response: Response, fallback: string) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(await response.blob())
  const filename = response.headers.get('Content-Disposition')?.match(/filename\*=UTF-8''([^;]+)/)?.[1]
  link.href = url
  link.download = filename ? decodeURIComponent(filename) : fallback
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}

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

export function PaidInviteSeat({ productId, token, onClaim }: { productId: ProductId; token: string; onClaim: () => Promise<void> }) {
  const checkout = useCheckout({ productId })
  const [busy, setBusy] = useState(false)
  const [localError, setLocalError] = useState('')
  const offer = oneTimeProducts.find((product) => product.productId === productId)
  const [search] = useSearchParams()
  const returnedFromCheckout = search.get('checkout') === 'returned'
  const pendingConnect = checkout.errorCode === 'owner_connect_not_ready'

  async function proceedWithSeat() {
    setBusy(true)
    setLocalError('')
    try {
      if (checkout.owned) await onClaim()
      else {
        const returnUrl = new URL('/home', window.location.origin)
        returnUrl.searchParams.set('invite', token)
        await checkout.chargeOnce({ productId, returnUrl: returnUrl.href, cancelUrl: returnUrl.href })
      }
    } catch (error) {
      if (checkout.owned) setLocalError(errorMessage(error, 'The seat could not be claimed. Try again.'))
      // The checkout hook exposes its own typed error and human message.
    } finally {
      setBusy(false)
    }
  }

  return <Stack gap="sm">
    {offer && <Text size="sm" fw={600}>{offer.name} · US${(offer.amountCents / 100).toFixed(2)}</Text>}
    <Group>
      <Button onClick={() => void proceedWithSeat()} loading={busy || checkout.isLoading} disabled={pendingConnect || (returnedFromCheckout && !checkout.owned)}>
        {checkout.owned ? 'Claim paid seat' : 'Continue to Stripe Checkout'}
      </Button>
      <Button onClick={() => void checkout.refresh()} variant="subtle" disabled={busy || checkout.isLoading}>Refresh payment status</Button>
    </Group>
    {returnedFromCheckout && !checkout.isLoading && !checkout.owned && !checkout.error &&
      <Alert color="blue">Stripe is confirming your purchase. Refresh payment status in a moment to claim your seat.</Alert>}
    {pendingConnect ? <Alert color="yellow" title="Stripe Connect setup pending">Ask the app owner to complete Stripe Connect in the DeepSpace Earnings dashboard and enable both charges and payouts.</Alert>
      : (checkout.error || localError) && <Alert color="red">{localError || checkout.error}</Alert>}
  </Stack>
}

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

type MaterialsProps = { assignmentId: string; teamId?: string; canUpload?: boolean }

export function MaterialsPanel(props: MaterialsProps) {
  return <ScopedMaterials key={`${props.assignmentId}:${props.teamId ?? ''}`} {...props} />
}

function ScopedMaterials({ assignmentId, teamId, canUpload = false }: MaterialsProps) {
  const [file, setFile] = useState<File | null>(null)
  const [files, setFiles] = useState<FileItem[]>([])
  const [error, setError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [downloading, setDownloading] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    void call<FileItem[]>('materials.list', { assignmentId, teamId })
      .then((files) => { if (active) setFiles(files) })
      .catch((error) => { if (active) setError(errorMessage(error, 'Teaching materials could not be loaded.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [assignmentId, teamId, reload])

  async function upload() {
    if (!file) return
    setUploading(true)
    setError('')
    try {
      const form = new FormData()
      form.set('file', file)
      const scope = new URLSearchParams({ assignmentId, ...(teamId && { teamId }) })
      await fileRequest(`/api/revision/materials?${scope}`, { method: 'POST', body: form })
      setFile(null)
      setReload((value) => value + 1)
    } catch (error) {
      setError(errorMessage(error, 'The material could not be uploaded.'))
    } finally {
      setUploading(false)
    }
  }

  async function download(material: FileItem) {
    setDownloading(material.id)
    setError('')
    try {
      await downloadResponse(await fileRequest(`/api/revision/materials/${material.id}`), material.name)
    } catch (error) {
      setError(errorMessage(error, 'The material could not be downloaded.'))
    } finally {
      setDownloading(null)
    }
  }

  return <Stack gap="sm">
    {canUpload && <Group align="flex-end" wrap="wrap">
      <FileInput flex={1} label={teamId ? 'Teaching material for this team' : 'Teaching material for the class'}
        placeholder="Choose a file" value={file} onChange={setFile} clearable disabled={uploading} />
      <Button onClick={() => void upload()} loading={uploading} disabled={!file} variant="light">Upload</Button>
    </Group>}
    {loading && <Text size="sm" c="dimmed" role="status">Loading teaching materials…</Text>}
    {!loading && files.length === 0 && !error && <Text size="sm" c="dimmed">No teaching materials yet.</Text>}
    {files.map((material) => <Group key={material.id} gap="sm" justify="space-between">
      <Text size="sm" style={{ overflowWrap: 'anywhere' }}>{material.name} {canUpload && <Text component="span" size="xs" c="dimmed">· {material.teamId ? 'Team' : 'Class'}</Text>}</Text>
      <Button variant="subtle" size="xs" loading={downloading === material.id} disabled={downloading !== null} onClick={() => void download(material)}>Download</Button>
    </Group>)}
    {error && <Alert color="yellow">{error} <Button variant="subtle" size="compact-xs" onClick={() => { setLoading(true); setError(''); setReload((value) => value + 1) }}>Refresh</Button></Alert>}
  </Stack>
}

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
    <Button loading={busy} disabled={disabled} variant="light" onClick={() => void download()}>{title}</Button>
    {error && <Alert color="yellow">{error}</Alert>}
  </Stack>
}

export function AudioFeedback(props: SubmissionRef) {
  return <AudioSession key={`${props.assignmentId}:${props.teamId}:${props.submissionId}`} {...props} />
}

function AudioSession({ assignmentId, teamId, submissionId }: SubmissionRef) {
  const roomRef = useRef<Room>(null)
  const audioRef = useRef<HTMLDivElement>(null)
  const mounted = useRef(false)
  const [state, setState] = useState<'idle' | 'joining' | 'connected'>('idle')
  const [muted, setMuted] = useState(true)
  const [playbackAllowed, setPlaybackAllowed] = useState(true)
  const [participants, setParticipants] = useState(1)
  const [error, setError] = useState('')

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      const room = roomRef.current
      roomRef.current = null
      void room?.disconnect()
    }
  }, [])

  async function join() {
    setState('joining')
    setError('')
    try {
      const [{ Room, RoomEvent, Track }, invite] = await Promise.all([
        import('livekit-client'),
        call<{ token: string; url: string }>('audio.token', { assignmentId, teamId, submissionId }),
      ])
      if (!mounted.current) return
      const room = new Room()
      roomRef.current = room
      const attached = new Map<RemoteTrack, HTMLMediaElement>()
      const updateParticipants = () => { if (mounted.current) setParticipants(room.remoteParticipants.size + 1) }
      room.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind !== Track.Kind.Audio || !audioRef.current) return
        const audio = track.attach()
        attached.set(track, audio)
        audioRef.current.appendChild(audio)
      })
      room.on(RoomEvent.TrackUnsubscribed, (track) => {
        const audio = attached.get(track)
        if (audio) track.detach(audio).remove()
        attached.delete(track)
      })
      room.on(RoomEvent.ParticipantConnected, updateParticipants)
      room.on(RoomEvent.ParticipantDisconnected, updateParticipants)
      room.on(RoomEvent.AudioPlaybackStatusChanged, () => { if (mounted.current) setPlaybackAllowed(room.canPlaybackAudio) })
      room.on(RoomEvent.Disconnected, () => {
        for (const [track, audio] of attached) track.detach(audio).remove()
        attached.clear()
        if (roomRef.current === room) roomRef.current = null
        if (mounted.current) { setState('idle'); setMuted(true) }
      })
      await room.connect(invite.url, invite.token)
      if (!mounted.current) { await room.disconnect(); return }
      setState('connected')
      setPlaybackAllowed(room.canPlaybackAudio)
      updateParticipants()
    } catch (error) {
      void roomRef.current?.disconnect()
      if (!mounted.current) return
      setState('idle')
      setError(errorMessage(error, 'Audio could not connect. Try again or continue with written feedback.'))
    }
  }

  async function microphone() {
    const room = roomRef.current
    if (!room) return
    setError('')
    try {
      await room.localParticipant.setMicrophoneEnabled(muted)
      if (roomRef.current === room) setMuted(!muted)
    } catch {
      setError('Allow microphone access in your browser to speak. You can still listen.')
    }
  }

  return <Stack gap="xs">
    <div ref={audioRef} aria-hidden="true" />
    {state !== 'connected' ? <Group><Button onClick={() => void join()} loading={state === 'joining'} variant="light">Join spoken feedback</Button></Group>
      : <Stack gap="xs">
        <Text size="sm" role="status">Audio room connected · {participants} {participants === 1 ? 'participant' : 'participants'}</Text>
        <Group gap="xs">
          <Button size="xs" onClick={() => void microphone()} variant="light">{muted ? 'Enable microphone' : 'Mute microphone'}</Button>
          {!playbackAllowed && <Button size="xs" onClick={() => void roomRef.current?.startAudio().catch(() => setError('Allow audio playback in your browser.'))}>Enable playback</Button>}
          <Button size="xs" variant="subtle" onClick={() => void roomRef.current?.disconnect()}>Leave audio room</Button>
        </Group>
      </Stack>}
    {error && <Alert color="yellow">{error}</Alert>}
  </Stack>
}
