import { Alert, Button, Group, Stack, Text } from '@mantine/core'
import { Mic, MicOff } from 'lucide-react'
import type { SubmissionRef } from '../../shared'
import type { Room } from 'livekit-client'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { observeAudioRoom, prepareAudioRoom } from './audio-connection'
import { errorMessage } from '../../lib/error-message'

type AudioStatus = {
  state: 'idle' | 'joining' | 'connected'
  muted: boolean
  playbackAllowed: boolean
  participants: number
  error: string
}

type Session = {
  connection: RefObject<Room | null>
  container: RefObject<HTMLDivElement | null>
  mounted: RefObject<boolean>
  update: (changes: Partial<AudioStatus>) => void
}

const initialStatus: AudioStatus = { state: 'idle', muted: true, playbackAllowed: true, participants: 1, error: '' }

export function AudioFeedback(ref: SubmissionRef) {
  return <AudioSession key={`${ref.assignmentId}:${ref.teamId}:${ref.submissionId}`} {...ref} />
}

function AudioSession(ref: SubmissionRef) {
  const audio = useFeedbackRoom(ref)
  return <Stack gap="xs">
    <div ref={audio.container} aria-hidden="true" />
    {audio.state === 'connected' ? <AudioControls audio={audio} />
      : <Group><Button leftSection={<Mic size={15} />} variant="light" loading={audio.state === 'joining'} onClick={() => void audio.join()}>Join spoken feedback</Button></Group>}
    {audio.error && <Alert color="yellow">{audio.error}</Alert>}
  </Stack>
}

function AudioControls({ audio }: { audio: ReturnType<typeof useFeedbackRoom> }) {
  const MicIcon = audio.muted ? MicOff : Mic
  return <Stack gap="xs">
    <Text size="sm" role="status">Audio room connected · {audio.participants} {audio.participants === 1 ? 'participant' : 'participants'}</Text>
    <Group gap="xs">
      <Button size="xs" leftSection={<MicIcon size={14} />} variant="light" onClick={() => void audio.toggleMic()}>{audio.muted ? 'Enable microphone' : 'Mute microphone'}</Button>
      {!audio.playbackAllowed && <Button size="xs" onClick={() => void audio.startPlayback()}>Enable playback</Button>}
      <Button size="xs" variant="subtle" onClick={audio.leave}>Leave audio room</Button>
    </Group>
  </Stack>
}

function useFeedbackRoom(ref: SubmissionRef) {
  const connection = useRef<Room>(null)
  const container = useRef<HTMLDivElement>(null)
  const mounted = useRef(false)
  const [status, setStatus] = useState(initialStatus)
  const session: Session = {
    connection, container, mounted,
    update: (changes) => setStatus((current) => ({ ...current, ...changes })),
  }
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      const room = connection.current
      connection.current = null
      void room?.disconnect()
    }
  }, [])
  return {
    ...status, container,
    join: () => joinRoom(ref, session),
    toggleMic: () => toggleMicrophone(session, status.muted),
    startPlayback: () => startPlayback(session),
    leave: () => { void connection.current?.disconnect() },
  }
}

function watchRoom(session: Session, room: Room, events: Parameters<typeof observeAudioRoom>[1]) {
  const { connection, container, mounted, update } = session
  const current = () => mounted.current && connection.current === room
  function updateCurrent(changes: Partial<AudioStatus>) {
    if (current()) update(changes)
  }
  observeAudioRoom(room, events, {
    getAudioContainer: () => current() ? container.current : null,
    onParticipants: (participants) => updateCurrent({ participants }),
    onPlayback: (playbackAllowed) => updateCurrent({ playbackAllowed }),
    onDisconnect: () => {
      if (!current()) return
      connection.current = null
      update({ state: 'idle', muted: true })
    },
  })
}

async function joinRoom(ref: SubmissionRef, session: Session) {
  const { connection, mounted, update } = session
  update({ state: 'joining', error: '' })
  try {
    const { room, credentials, events } = await prepareAudioRoom(ref)
    if (!mounted.current) return
    connection.current = room
    watchRoom(session, room, events)
    await room.connect(credentials.url, credentials.token)
    if (!mounted.current) { await room.disconnect(); return }
    update({ state: 'connected', playbackAllowed: room.canPlaybackAudio, participants: room.remoteParticipants.size + 1 })
  } catch (error) {
    void connection.current?.disconnect()
    if (mounted.current) update({ state: 'idle', error: errorMessage(error, 'Audio could not connect. Try again or continue with written feedback.') })
  }
}

async function toggleMicrophone({ connection, update }: Session, muted: boolean) {
  const room = connection.current
  if (!room) return
  update({ error: '' })
  try {
    await room.localParticipant.setMicrophoneEnabled(muted)
    if (connection.current === room) update({ muted: !muted })
  } catch {
    update({ error: 'Allow microphone access in your browser to speak. You can still listen.' })
  }
}

async function startPlayback({ connection, update }: Session) {
  try { await connection.current?.startAudio() }
  catch { update({ error: 'Allow audio playback in your browser.' }) }
}
