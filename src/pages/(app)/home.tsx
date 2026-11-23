import { Alert, Avatar, Button, Group, Loader, Menu, NativeSelect, Paper, Stack, Text } from '@mantine/core'
import { AuthOverlay, RecordProvider, RecordScope, signOut, useAuthUser } from 'deepspace'
import { ArrowLeft, ChevronRight, ClipboardCheck, GraduationCap, LayoutGrid, Presentation, Shapes, Users } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { call } from '../../client'
import LearnerWorkspace from '../../learner/workspace'
import { Enrollment, InstructorDesk, InstructorReview, Takeaways, TeamQuestions } from '../../review'
import { schemas } from '../../schemas'
import type { Dashboard, RoomRef, Workspace } from '../../shared'
import '../../studio.css'

type View = 'workspace' | 'slides' | 'board' | 'class' | 'instructor' | 'review' | 'takeaways'
const inviteKey = 'revision-room-invite'
const views = new Set<View>(['workspace', 'slides', 'board', 'class', 'instructor', 'review', 'takeaways'])
const links = [
  { id: 'workspace', label: 'Learning room', icon: GraduationCap },
  { id: 'slides', label: 'Team slides', icon: Presentation },
  { id: 'board', label: 'Planning board', icon: Shapes },
  { id: 'class', label: 'Class details', icon: LayoutGrid },
  { id: 'instructor', label: 'Instructor desk', icon: Users },
  { id: 'takeaways', label: 'Takeaways', icon: ClipboardCheck },
] as const

export default function Home() {
  const auth = useAuthUser()
  const [search, setSearch] = useSearchParams()
  const invite = search.get('invite')
  const [showAuth, setShowAuth] = useState(false)
  const restored = useRef(false)

  useEffect(() => {
    try {
      if (invite && /^[a-f0-9]{64}$/.test(invite)) sessionStorage.setItem(inviteKey, invite)
      else if (!restored.current && !invite) {
        const saved = sessionStorage.getItem(inviteKey)
        if (saved) setSearch((current) => {
          const next = new URLSearchParams(current)
          next.set('invite', saved)
          next.set('view', 'class')
          return next
        }, { replace: true })
      }
    } catch { /* Browser storage may be disabled. The current invitation URL still works. */ }
    finally { restored.current = true }
  }, [invite, setSearch])

  return <div className="rr-studio" data-testid="dynamic-home">
    <title>Revision Room</title>
    {!auth.isLoaded ? <div className="rr-centered"><Loader aria-label="Loading account" /></div>
      : auth.user ? <SignedIn key={auth.user.id} user={{ id: auth.user.id, name: auth.user.fullName || auth.user.firstName || 'Member' }} />
      : <>
        <Header />
        <main className="rr-centered">
          <Paper className="rr-signed-out" withBorder p="xl" radius="lg">
            <Stack align="start">
              <h1>{invite ? 'Join your class' : 'Welcome to Revision Room'}</h1>
              <Text c="dimmed">{invite ? 'Sign in with the email address on your invitation.' : 'Sign in to open your classes or set up an assignment.'}</Text>
              <Button onClick={() => setShowAuth(true)}>Sign in with DeepSpace</Button>
            </Stack>
          </Paper>
        </main>
        {showAuth && <AuthOverlay onClose={() => setShowAuth(false)} />}
      </>}
  </div>
}

function Header({ user, title }: { user?: { name: string }; title?: string }) {
  const [signOutError, setSignOutError] = useState('')
  return <header className="rr-header">
    <Link to="/" className="rr-brand"><span className="rr-brand-icon"><GraduationCap size={19} /></span>Revision Room</Link>
    {title && <div className="rr-breadcrumb"><span>Workspace</span><ChevronRight size={13} /><strong>{title}</strong></div>}
    {user && <Menu position="bottom-end">
      <Menu.Target><button type="button" className="rr-account" aria-label={`Account for ${user.name}`}><Avatar size={31} color="iris" radius="xl">{user.name.split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase()}</Avatar></button></Menu.Target>
      <Menu.Dropdown><Menu.Label>{user.name}</Menu.Label>
        <Menu.Item onClick={() => { void signOut().catch(() => setSignOutError('Sign-out failed. Try again.')) }}>Sign out</Menu.Item>
        {signOutError && <Menu.Label>{signOutError}</Menu.Label>}
      </Menu.Dropdown>
    </Menu>}
  </header>
}

function SignedIn({ user }: { user: { id: string; name: string } }) {
  const [search, setSearch] = useSearchParams()
  const [dashboard, setDashboard] = useState<Dashboard>()
  const [loadError, setLoadError] = useState('')
  const refresh = useCallback(async () => {
    setLoadError('')
    try { setDashboard(await call<Dashboard>('dashboard')) }
    catch (error) { setLoadError(error instanceof Error ? error.message : 'Could not open your classes.') }
  }, [])
  useEffect(() => { void refresh() }, [refresh])

  const requested = search.get('view') as View | null
  const learnerClasses = dashboard?.classes.filter((item) => !dashboard.instructorClassIds.includes(item.id)) ?? []
  const learnerClassIds = new Set(learnerClasses.map((item) => item.id))
  const learnerAssignments = dashboard?.assignments.filter((item) => learnerClassIds.has(item.classId)) ?? []
  const view = search.has('invite') ? 'class' : requested && views.has(requested) ? requested
    : learnerAssignments.length ? 'workspace' : dashboard?.canTeach || dashboard?.instructorClassIds.length ? 'instructor' : 'class'
  const assignmentParam = search.get('assignment')
  const teamParam = search.get('team')
  const learnerAssignment = learnerAssignments.find((item) => item.id === assignmentParam) ?? learnerAssignments[0]
  const learnerTeam = dashboard?.teams.find((item) => item.classId === learnerAssignment?.classId)
  const assignmentId = view === 'review' ? assignmentParam : learnerAssignment?.id
  const teamId = view === 'review' ? teamParam : learnerTeam?.id
  const workspaceView = view === 'workspace' || view === 'slides' || view === 'board' || view === 'takeaways' || view === 'review'
  const target = workspaceView && assignmentId && teamId ? { assignmentId, teamId } : null

  function switchView(next: View, ref?: RoomRef) {
    if (next !== 'class' && search.has('invite')) {
      try { sessionStorage.removeItem(inviteKey) } catch { /* Storage is optional. */ }
    }
    setSearch((current) => {
      const updated = new URLSearchParams(current)
      updated.set('view', next)
      if (next !== 'class') updated.delete('invite')
      if (ref) { updated.set('assignment', ref.assignmentId); updated.set('team', ref.teamId) }
      else if (next === 'instructor' || next === 'class') { updated.delete('assignment'); updated.delete('team') }
      return updated
    })
    window.scrollTo({ top: 0 })
  }

  const activeNav = view === 'review' ? 'instructor' : view
  const visible = links.filter(({ id }) => id === 'class' ||
    (id === 'instructor' ? dashboard?.canTeach || dashboard?.instructorClassIds.length : learnerAssignments.length > 0))

  return <>
    <Header user={user} title={links.find(({ id }) => id === activeNav)?.label} />
    <div className="rr-app-grid">
      <aside className="rr-sidebar"><nav className="rr-side-nav" aria-label="Workspace">
        {visible.map(({ id, label, icon: Icon }) => <button type="button" key={id} className="rr-nav-item" aria-current={activeNav === id ? 'page' : undefined} onClick={() => switchView(id)}><Icon size={18} />{label}</button>)}
      </nav></aside>
      <main className="page rr-main">
        {loadError && <Alert color="red" title="Could not load your classes" mb="md"><Group justify="space-between"><Text size="sm">{loadError}</Text><Button size="xs" variant="light" onClick={() => { void refresh() }}>Retry</Button></Group></Alert>}
        {!dashboard && !loadError && <Loader aria-label="Loading classes" />}
        {view === 'instructor' && dashboard && <InstructorDesk dashboard={dashboard} onRefresh={refresh} onOpenWorkspace={(ref) => switchView('review', ref)} />}
        {view === 'class' && <Stack gap="lg">
          <Enrollment onRefresh={refresh} />
          {learnerClasses.length > 0 && <Paper withBorder p="lg" radius="lg"><Stack>
            <h2>Your classes</h2>
            {learnerClasses.map((classroom) => <div key={classroom.id}><Text fw={700}>{classroom.title}</Text><Text size="sm" c="dimmed">{classroom.description}</Text>
              <Group mt="xs">{learnerAssignments.filter((item) => item.classId === classroom.id).map((item) => {
                const team = dashboard?.teams.find((memberTeam) => memberTeam.classId === item.classId)
                return team && <Button key={item.id} variant="light" size="xs" onClick={() => switchView('workspace', { assignmentId: item.id, teamId: team.id })}>{item.title}</Button>
              })}</Group></div>)}
          </Stack></Paper>}
        </Stack>}
        {workspaceView && dashboard && (target ? <>
          {view === 'review' ? <Button mb="md" variant="subtle" leftSection={<ArrowLeft size={16} />} onClick={() => switchView('instructor')}>Instructor desk</Button>
          : learnerAssignments.length > 1 && <NativeSelect className="rr-assignment-select" label="Assignment" mb="lg" data={learnerAssignments.map((item) => ({ label: item.title, value: item.id }))} value={assignmentId ?? ''} onChange={(event) => {
            const selected = learnerAssignments.find((item) => item.id === event.currentTarget.value)
            const team = dashboard.teams.find((item) => item.classId === selected?.classId)
            if (selected && team) switchView(view, { assignmentId: selected.id, teamId: team.id })
          }} />}
          <RoomContent key={`${target.assignmentId}:${target.teamId}`} refIds={target} user={user} view={view} onViewChange={switchView} />
        </> : <Paper withBorder p="xl" radius="lg"><Stack align="start"><h2>No assignment is open</h2><Text c="dimmed">Open a class invitation or select an assignment for your team.</Text><Button onClick={() => switchView('class')}>Class details</Button></Stack></Paper>)}
      </main>
    </div>
  </>
}

function RoomContent({ refIds, user, view, onViewChange }: {
  refIds: RoomRef
  user: { id: string; name: string }
  view: View
  onViewChange: (view: View) => void
}) {
  const [workspace, setWorkspace] = useState<Workspace>()
  const [loadError, setLoadError] = useState('')
  const { assignmentId, teamId } = refIds
  const open = useCallback(async () => {
    setLoadError('')
    try { setWorkspace(await call<Workspace>('room-open', { assignmentId, teamId })) }
    catch (error) { setLoadError(error instanceof Error ? error.message : 'Could not open this assignment.') }
  }, [assignmentId, teamId])
  useEffect(() => { void open() }, [open])
  if (loadError) return <Alert color="red" title="Could not open the workspace"><Group><Text size="sm">{loadError}</Text><Button size="xs" variant="light" onClick={() => { void open() }}>Retry</Button></Group></Alert>
  if (!workspace) return <Loader aria-label="Opening workspace" />
  if (view === 'review' && workspace.role !== 'instructor') return <Alert color="red">Only the class instructor can open this review.</Alert>
  const learnerView = view === 'board' || view === 'slides' ? view : 'workspace'
  return <RecordProvider><RecordScope roomId={workspace.scopeId} schemas={schemas}>
    {view === 'review' ? <InstructorReview workspace={workspace} /> : view === 'takeaways' ? <Takeaways workspace={workspace} />
    : <LearnerWorkspace workspace={workspace} user={user} view={learnerView} onViewChange={onViewChange} questions={<TeamQuestions workspace={workspace} />} />}
  </RecordScope></RecordProvider>
}
