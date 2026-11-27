import { errorMessage } from '../../lib/error-message'
import { Badge, Button } from '@mantine/core'
import { ArrowRight, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { call } from '../../app/client'
import type { DraftProgress, RoomRef, Team } from '../../shared'
import { pollReviewData } from '../poll'
import { FormError, Panel, progressLabel } from '../ui'

type TeamStatus = { teamId: string; teamName: string; progress: DraftProgress; latestVersion: number | null; reviewed: boolean }
type ListedTeam = Pick<TeamStatus, 'teamId' | 'teamName'> & Partial<TeamStatus>
const stageColor: Record<DraftProgress, string> = { planning: 'gray', drafting: 'iris', submitted: 'teal', revising: 'iris' }

export function ClassProgress({ assignmentId, teams, onOpenWorkspace }: {
  assignmentId: string
  teams: Team[]
  onOpenWorkspace: (ref: RoomRef) => void
}) {
  const teamIds = teams.map((team) => team.id).sort().join(',')
  const { data, error, loading } = useTeamProgress(assignmentId, teamIds)
  const displayedTeams = new Map<string, ListedTeam>(teams.map(({ id, name }) => [id, { teamId: id, teamName: name }]))
  for (const team of data) displayedTeams.set(team.teamId, team)

  return <Panel title="Learner progress" icon={Users}>
    <FormError error={error} />
    <ProgressList teams={[...displayedTeams.values()]} loading={loading}
      openTeam={(teamId) => onOpenWorkspace({ assignmentId, teamId })} />
  </Panel>
}

function useTeamProgress(assignmentId: string, teamIds: string) {
  const [state, setState] = useState<{ data: TeamStatus[]; error: string | null; loading: boolean }>({ data: [], error: null, loading: true })
  useEffect(() => pollReviewData({
    load: () => call<TeamStatus[]>('assignment-overview', { assignmentId }),
    receive: (data) => {
      setState({ data, error: null, loading: false })
      return 15_000
    },
    onError: (error) => {
      const message = errorMessage(error, 'Could not load team progress.')
      setState((current) => ({ ...current, error: message, loading: false }))
      return 15_000
    },
  }), [assignmentId, teamIds])
  return state
}

function ProgressList({ teams, loading, openTeam }: { teams: ListedTeam[]; loading: boolean; openTeam: (id: string) => void }) {
  if (!teams.length) return <p className="empty-copy">{loading ? 'Loading progress…' : 'Add a team or invite learners to see their progress here.'}</p>
  return <ul className="desk-progress-list">
    {teams.map((team) => <TeamProgressRow key={team.teamId} team={team} loading={loading} open={() => openTeam(team.teamId)} />)}
  </ul>
}

function TeamProgressRow({ team, loading, open }: { team: ListedTeam; loading: boolean; open: () => void }) {
  const stage = progressLabel(team.progress) ?? (loading ? 'Loading…' : 'Unavailable')
  return <li className="submission-row">
    <div className="submission-row-details">
      <div className="submission-row-title"><strong>{team.teamName}</strong>
        <Badge variant="light" size="sm" color={team.progress && stageColor[team.progress]}>{stage}</Badge>
      </div>
      {team.latestVersion && <small>Version {team.latestVersion} · {team.reviewed ? 'Reviewed' : 'Awaiting review'}</small>}
    </div>
    <Button size="compact-sm" variant="light" rightSection={<ArrowRight size={14} />} onClick={open}>{team.latestVersion ? 'Open review' : 'View team'}</Button>
  </li>
}
