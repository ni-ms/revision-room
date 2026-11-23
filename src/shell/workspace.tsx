import { Loader } from '@mantine/core'
import { useSearchParams } from 'react-router-dom'
import { call } from '../client'
import { InstructorDesk } from '../review'
import type { Dashboard } from '../shared'
import { ClassDetails } from './class-details'
import { Header, type Account } from './header'
import { LoadAlert, useActionData } from './load-action'
import { activeView, inviteKey, links, targetFor, viewSearch, visibleLinks, type ChangeView, type View } from './navigation'
import { TeamRoom } from './team-room'

const loadDashboard = () => call<Dashboard>('dashboard')

export function SignedInWorkspace({ user }: { user: Account }) {
  const { data: dashboard, error, refresh } = useActionData(loadDashboard, 'Could not open your classes.')
  if (!dashboard) return <><Header user={user} /><main className="rr-main">
    {error ? <LoadAlert title="Could not load your classes" error={error} retry={refresh} /> : <Loader aria-label="Loading classes" />}
  </main></>
  return <WorkspaceLayout user={user} dashboard={dashboard} error={error} refresh={refresh} />
}

function WorkspaceLayout({ user, dashboard, error, refresh }: {
  user: Account
  dashboard: Dashboard
  error: string
  refresh: () => Promise<void>
}) {
  const [search, setSearch] = useSearchParams()
  const view = activeView(search, dashboard)
  const activeNav = view === 'review' ? 'instructor' : view
  const navigate: ChangeView = (next, ref) => {
    if (next !== 'class' && search.has('invite')) clearSavedInvitation()
    setSearch((current) => viewSearch(current, next, ref))
    window.scrollTo({ top: 0 })
  }

  return <>
    <Header user={user} title={links.find(({ id }) => id === activeNav)?.label} />
    <div className="rr-app-grid">
      <WorkspaceSidebar dashboard={dashboard} current={activeNav} navigate={navigate} />
      <main className="rr-main">
        {error && <LoadAlert title="Could not load your classes" error={error} retry={refresh} />}
        <WorkspacePage view={view} search={search} user={user} dashboard={dashboard} refresh={refresh} navigate={navigate} />
      </main>
    </div>
  </>
}

function clearSavedInvitation() {
  try { sessionStorage.removeItem(inviteKey) } catch { /* Storage is optional. */ }
}

function WorkspaceSidebar({ dashboard, current, navigate }: { dashboard: Dashboard; current: View; navigate: ChangeView }) {
  return <aside className="rr-sidebar"><nav className="rr-side-nav" aria-label="Workspace">
    {visibleLinks(dashboard).map(({ id, label, icon: Icon }) => <button type="button" key={id} className="rr-nav-item"
      aria-current={current === id ? 'page' : undefined} onClick={() => navigate(id)}><Icon size={18} />{label}</button>)}
  </nav></aside>
}

function WorkspacePage({ view, search, user, dashboard, refresh, navigate }: {
  view: View
  search: URLSearchParams
  user: Account
  dashboard: Dashboard
  refresh: () => Promise<void>
  navigate: ChangeView
}) {
  if (view === 'instructor') return <InstructorDesk dashboard={dashboard} onRefresh={refresh} onOpenWorkspace={(ref) => navigate('review', ref)} />
  if (view === 'class') return <ClassDetails dashboard={dashboard} refresh={refresh} navigate={navigate} />
  return <TeamRoom target={targetFor(view, search, dashboard)} view={view} user={user} dashboard={dashboard} navigate={navigate} />
}
