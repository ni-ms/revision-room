import type { RemoteTrack, Room } from 'livekit-client'
import { call } from '../client'
import type { RoomRef } from '../shared'

export type SubmissionRef = RoomRef & { submissionId: string }

type RoomEventType = typeof import('livekit-client').RoomEvent

type AudioEvents = {
  getAudioContainer: () => HTMLElement | null
  onParticipants: (total: number) => void
  onPlayback: (allowed: boolean) => void
  onDisconnect: () => void
}

export async function prepareAudioRoom(ref: SubmissionRef) {
  const [sdk, credentials] = await Promise.all([
    import('livekit-client'),
    call<{ token: string; url: string }>('audio.token', ref),
  ])
  return { room: new sdk.Room(), credentials, events: sdk.RoomEvent }
}

export function observeAudioRoom(room: Room, events: RoomEventType, handlers: AudioEvents) {
  const attached = new Map<RemoteTrack, HTMLMediaElement>()
  const updateParticipants = () => handlers.onParticipants(room.remoteParticipants.size + 1)
  room.on(events.TrackSubscribed, (track) => {
    const container = handlers.getAudioContainer()
    if (track.kind !== 'audio' || !container) return
    const audio = track.attach()
    attached.set(track, audio)
    container.appendChild(audio)
  })
  room.on(events.TrackUnsubscribed, (track) => {
    const audio = attached.get(track)
    if (audio) track.detach(audio).remove()
    attached.delete(track)
  })
  room.on(events.ParticipantConnected, updateParticipants)
  room.on(events.ParticipantDisconnected, updateParticipants)
  room.on(events.AudioPlaybackStatusChanged, () => handlers.onPlayback(room.canPlaybackAudio))
  room.on(events.Disconnected, () => {
    for (const [track, audio] of attached) track.detach(audio).remove()
    attached.clear()
    handlers.onDisconnect()
  })
}
