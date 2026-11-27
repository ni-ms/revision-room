// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { renderApp } from '../../tests/support/render'
import { workspace } from '../../tests/support/workspace'
import Home from '../pages/(app)/home'
import type { Dashboard } from '../shared'

const sdk = vi.hoisted(() => ({
  call: vi.fn(),
  signOut: vi.fn(),
  isLoaded: true,
  user: null as { id: string; fullName?: string; firstName?: string } | null,
  checkout: {
    owned: false,
    isLoading: false,
    errorCode: '',
    error: '',
    refresh: vi.fn(),
    chargeOnce: vi.fn(),
  },
}))
vi.mock('../client', () => ({ call: sdk.call }))
vi.mock('../schemas', () => ({ schemas: [] }))
vi.mock('deepspace', () => ({
  useAuthUser: () => sdk,
  signOut: sdk.signOut,
  useCheckout: () => sdk.checkout,
  AuthOverlay: ({ onClose }: { onClose: () => void }) => <button onClick={onClose}>Close sign-in</button>,
  RecordProvider: ({ children }: React.PropsWithChildren) => children,
  RecordScope: ({ children }: React.PropsWithChildren) => children,
  useQuery: () => ({ status: 'ready', records: [] }),
}))

const token = 'a'.repeat(64)
const dashboard: Dashboard = {
  classes: [workspace.classroom],
  teams: [workspace.team],
  assignments: [workspace.assignment],
  canTeach: true,
  instructorClassIds: [workspace.classroom.id],
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const mount = (path = '/home') =>
  renderApp(
    <MemoryRouter initialEntries={[path]}>
      <Home />
    </MemoryRouter>,
  )
beforeEach(() => {
  sessionStorage.clear()
  sdk.isLoaded = true
  sdk.user = { id: 'teacher', firstName: 'Pat' }
  vi.resetAllMocks()
  vi.stubGlobal('scrollTo', vi.fn())
  Object.assign(sdk.checkout, { owned: false, errorCode: '', error: '' })
  sdk.call.mockImplementation(async (action, input) => {
    switch (action) {
      case 'dashboard':
        return dashboard
      case 'assignment-overview':
        return [
          {
            teamId: workspace.team.id,
            teamName: 'Team A',
            progress: 'submitted',
            latestVersion: 1,
            reviewed: false,
          },
        ]
      case 'room-open':
        return { ...workspace, role: 'instructor' }
      case 'materials.list':
        return []
      case 'class-create':
        return workspace.classroom
      case 'assignment-create':
      case 'assignment-update':
        return { ...workspace.assignment, ...input }
      case 'team-create':
        return workspace.team
      default:
        throw new Error('Unexpected action ' + action)
    }
  })
})

it('restores an invitation across sign-in and closes the authentication overlay', () => {
  sdk.user = null
  sdk.isLoaded = false
  sessionStorage.setItem('revision-room-invite', token)
  const view = mount()
  expect(screen.getByLabelText('Loading account')).toBeTruthy()
  sdk.isLoaded = true
  view.rerender(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  )
  expect(screen.getByText('Join your class')).toBeTruthy()
  fireEvent.click(button('Sign in with DeepSpace'))
  fireEvent.click(button('Close sign-in'))
  expect(screen.queryByText('Close sign-in')).toBeNull()
})

it('recovers from a failed dashboard load and opens a team review from instructor progress', async () => {
  sdk.call.mockRejectedValueOnce(new Error('Disconnected'))
  mount()
  await screen.findByText('Disconnected')
  fireEvent.click(button('Retry'))
  fireEvent.click(await screen.findByRole('button', { name: 'Open review' }))
  await screen.findByText('No submissions yet')
  expect(sdk.call).toHaveBeenCalledWith('room-open', { assignmentId: 'work', teamId: 'team' })
  fireEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'Instructor desk' }))
  expect(await screen.findByText('Version 1 · Awaiting review')).toBeTruthy()
})

it('creates a class and team and edits an assignment through the desk forms', async () => {
  mount()
  await screen.findByText('Version 1 · Awaiting review')
  for (const [open, field, value, submit, action] of [
    ['New class', /Class name/, 'New seminar', 'Create class', 'class-create'],
    ['New team', /Team name/, 'Team B', 'Create team', 'team-create'],
    ['Edit assignment', /Title/, 'Revised title', 'Save changes', 'assignment-update'],
  ] as const) {
    fireEvent.click(button(open))
    const dialog = within(screen.getByRole('dialog'))
    fireEvent.change(dialog.getByRole('textbox', { name: field }), { target: { value } })
    fireEvent.click(dialog.getByRole('button', { name: submit }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(
      sdk.call.mock.calls.some(([name, input]) => name === action && Object.values(input).includes(value)),
    ).toBe(true)
  }
  fireEvent.click(button('New assignment'))
  const dialog = within(screen.getByRole('dialog'))
  for (const [field, value] of [
    ['Title', 'Essay'],
    ['Subject', 'Writing'],
    ['Instructions', 'Explain'],
  ]) {
    fireEvent.change(dialog.getByRole('textbox', { name: new RegExp(field) }), { target: { value } })
  }
  fireEvent.change(dialog.getByLabelText('Deadline'), { target: { value: '2026-11-20T10:00' } })
  fireEvent.click(dialog.getByRole('button', { name: 'Publish assignment' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(sdk.call).toHaveBeenCalledWith(
    'assignment-create',
    expect.objectContaining({
      title: 'Essay',
      template: 'research',
      dueAt: new Date('2026-11-20T10:00').toISOString(),
      sessionAt: null,
    }),
  )
})

it.each([false, true])('joins a class from a free or purchased invitation (paid=%s)', async (paid) => {
  const empty = { classes: [], teams: [], assignments: [], canTeach: false, instructorClassIds: [] }
  const details = { classroom: workspace.classroom, team: workspace.team, paid, productId: 'workshop-seat' }
  sdk.call.mockImplementation(async (action) => (action === 'dashboard' ? empty : details))
  mount('/home?invite=' + token)
  await screen.findByText(workspace.classroom.title)
  expect(sessionStorage.getItem('revision-room-invite')).toBe(token)
  if (paid) {
    fireEvent.click(button('Continue to Stripe Checkout'))
    expect(sdk.checkout.chargeOnce).toHaveBeenCalledWith(
      expect.objectContaining({ productId: 'workshop-seat', returnUrl: expect.stringContaining(token) }),
    )
    sdk.checkout.owned = true
    fireEvent.click(button('Open invitation'))
    fireEvent.click(await screen.findByRole('button', { name: 'Claim paid seat' }))
  } else fireEvent.click(button('Join class'))
  await screen.findByText(/You joined/)
  expect(sdk.call).toHaveBeenCalledWith('invite-redeem', { token })
  expect(sessionStorage.getItem('revision-room-invite')).toBeNull()
})

it('explains pending payments and refreshes purchase status without starting another checkout', async () => {
  sdk.call.mockImplementation(async (action) =>
    action === 'dashboard'
      ? dashboard
      : { classroom: workspace.classroom, team: null, paid: true, productId: 'tutoring-seat' },
  )
  mount('/home?checkout=returned&invite=' + token)
  await screen.findByText(/Stripe is confirming/)
  expect((button('Continue to Stripe Checkout') as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(button('Refresh payment status'))
  expect(sdk.checkout.refresh).toHaveBeenCalledOnce()
  expect(sdk.checkout.chargeOnce).not.toHaveBeenCalled()
})

it('retains the invitation request ID after a delivery error', async () => {
  mount()
  await screen.findByText('Version 1 · Awaiting review')
  fireEvent.change(screen.getByRole('textbox', { name: /Learner email/ }), {
    target: { value: 'learner@example.org' },
  })
  sdk.call.mockRejectedValueOnce(new Error('Queue unavailable'))
  fireEvent.click(button('Create invitation'))
  await screen.findByText('Queue unavailable')
  sdk.call.mockResolvedValueOnce({
    link: 'https://class.example.org/home',
    delivery: 'unconfirmed',
    message: 'Share this link',
  })
  fireEvent.click(button('Create invitation'))
  await screen.findByText('Share this link')
  const invites = sdk.call.mock.calls.filter(([name]) => name === 'invitations.create')
  expect(invites).toHaveLength(2)
  expect(invites[1][1]).toEqual({ ...invites[0][1], email: 'learner@example.org', teamId: null })
})

it('opens enrolled classes and their reviewed work, and recovers from a failed room load', async () => {
  const learnerDashboard: Dashboard = {
    ...dashboard,
    canTeach: false,
    instructorClassIds: [],
    assignments: [workspace.assignment, { ...workspace.assignment, id: 'second', title: 'Second project' }],
  }
  let roomAttempts = 0
  sdk.call.mockImplementation(async (action) => {
    if (action === 'dashboard') return learnerDashboard
    if (action === 'room-open') {
      if (++roomAttempts === 1) throw new Error('Connection lost')
      return workspace
    }
    throw new Error('Unexpected action ' + action)
  })
  mount('/home?view=class')
  await screen.findByText('Your classes')
  expect(button('Second project')).toBeTruthy()
  fireEvent.click(button('Takeaways'))
  await screen.findByText('Connection lost')
  fireEvent.click(button('Retry'))
  await screen.findByText('Your reviewed deck')
  fireEvent.change(screen.getByLabelText('Assignment'), { target: { value: 'second' } })
  await waitFor(() =>
    expect(sdk.call).toHaveBeenCalledWith('room-open', { assignmentId: 'second', teamId: 'team' }),
  )
})

it('explains a review link without a team and rejects a learner-only workspace for review', async () => {
  const missing = mount('/home?view=review')
  await screen.findByText('No assignment is open')
  fireEvent.click(within(screen.getByRole('main')).getByRole('button', { name: 'Class details' }))
  expect(await screen.findByText('Class enrollment')).toBeTruthy()
  missing.unmount()
  sdk.call.mockImplementation(async (action) => (action === 'dashboard' ? dashboard : workspace))
  mount('/home?view=review&assignment=work&team=team')
  await screen.findByText('Only the class instructor can open this review.')
})
