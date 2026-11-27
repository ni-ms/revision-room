// @vitest-environment jsdom
import { act, fireEvent, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { renderApp } from '../../../support/render'
import { AudioFeedback } from '@/providers/audio/audio-feedback'

const sdk = vi.hoisted(() => ({
  call: vi.fn(),
  connect: vi.fn(),
  disconnect: vi.fn(),
  mic: vi.fn(),
  startAudio: vi.fn(),
}))
vi.mock('@/app/client', () => ({ call: sdk.call }))
const eventNames = {
  TrackSubscribed: 'track',
  TrackUnsubscribed: 'removed',
  ParticipantConnected: 'joined',
  ParticipantDisconnected: 'left',
  AudioPlaybackStatusChanged: 'playback',
  Disconnected: 'disconnect',
}
const peers = new Set<string>()
const listeners = new Map<string, (arg?: unknown) => void>()
vi.mock('livekit-client', () => ({
  RoomEvent: eventNames,
  Room: class {
    remoteParticipants = peers
    localParticipant = { setMicrophoneEnabled: sdk.mic }
    canPlaybackAudio = false
    connect = sdk.connect
    disconnect = sdk.disconnect
    startAudio = sdk.startAudio
    on(type: string, listener: (arg?: unknown) => void) {
      listeners.set(type, listener)
    }
  },
}))
const button = (name: string) => screen.getByRole('button', { name })
const mount = () => renderApp(<AudioFeedback assignmentId="work" teamId="team" submissionId="v1" />)
beforeEach(() => {
  vi.resetAllMocks()
  listeners.clear()
  peers.clear()
  sdk.call.mockResolvedValue({ url: 'wss://test.invalid', token: 'local' })
  sdk.disconnect.mockImplementation(() => listeners.get('disconnect')?.())
})
it('joins the version-specific room, tracks participants, toggles the mic, and detaches audio on leaving', async () => {
  const view = mount()
  fireEvent.click(button('Join spoken feedback'))
  await screen.findByText(/1 participant$/)
  expect(sdk.connect).toHaveBeenCalledWith('wss://test.invalid', 'local')
  peers.add('other')
  act(() => listeners.get('joined')!())
  expect(screen.getByText(/2 participants$/)).toBeTruthy()
  const node = document.createElement('audio')
  const track = { kind: 'audio', attach: () => node, detach: vi.fn(() => node) }
  act(() => listeners.get('track')!(track))
  expect(view.container.contains(node)).toBe(true)
  act(() => listeners.get('removed')!(track))
  expect(view.container.contains(node)).toBe(false)
  fireEvent.click(button('Enable microphone'))
  fireEvent.click(await screen.findByRole('button', { name: 'Mute microphone' }))
  expect(sdk.mic.mock.calls).toEqual([[true], [false]])
  sdk.startAudio.mockRejectedValueOnce(new Error('blocked'))
  fireEvent.click(button('Enable playback'))
  await screen.findByText('Allow audio playback in your browser.')
  fireEvent.click(button('Leave audio room'))
  expect(button('Join spoken feedback')).toBeTruthy()
})
it('recovers from a failed connection and reports denied microphone permissions', async () => {
  sdk.connect.mockRejectedValueOnce(new Error('Offline'))
  mount()
  fireEvent.click(button('Join spoken feedback'))
  await screen.findByText('Offline')
  fireEvent.click(button('Join spoken feedback'))
  await screen.findByText(/1 participant$/)
  sdk.mic.mockRejectedValueOnce(new Error('denied'))
  fireEvent.click(button('Enable microphone'))
  await screen.findByText(/Allow microphone access/)
  expect(button('Enable microphone')).toBeTruthy()
})
