import { useState, type ReactNode } from 'react'
import { Alert, Avatar, Button, Group, Stack, Tabs, Text, Tooltip } from '@mantine/core'
import { usePresenceRoom } from 'deepspace'
import { GraduationCap, Presentation, Shapes } from 'lucide-react'
import type { Workspace } from '../shared'
import { PlanningBoard } from './board/board'
import { LearnerOverview } from './learner-overview'
import { SpeakerNoteBinding } from './draft/notes'
import { SlidesWorkspace } from './slides/slides-workspace'
import { useTeamDraft, type TeamDraft } from './draft/team-draft'
import './workspace.css'

type View = 'workspace' | 'slides' | 'board'
type LearnerWorkspaceProps = {
  workspace: Workspace
  user: { id: string; name: string }
  view?: View
  onViewChange?: (view: View) => void
  questions?: ReactNode
}

const headings: Record<View, string> = { workspace: 'Learning room', slides: 'Team slides', board: 'Planning board' }

function TeamPresence({ roomId, user }: { roomId: string; user: LearnerWorkspaceProps['user'] }) {
  const { peers, connected } = usePresenceRoom(roomId)
  const members = [{ userId: user.id, userName: user.name }, ...peers]
  return (
    <Group gap="xs" className="rr-learner-presence" aria-label="Team presence">
      <Avatar.Group spacing="sm">
        {members.slice(0, 6).map(({ userId, userName }) => (
          <Tooltip key={userId} label={userId === user.id ? userName + ' (you)' : userName}>
            <Avatar size={28} color="violet" name={userName} className="rr-learner-presence-avatar" />
          </Tooltip>
        ))}
      </Avatar.Group>
      <Text size="sm" c="dimmed" aria-live="polite">
        {connected ? members.length + ' in the room' : 'Connecting to teammates…'}
      </Text>
    </Group>
  )
}

function DraftAlerts({ teamDraft }: { teamDraft: TeamDraft }) {
  const { notice, closeNotice, error, closeError, records, edits, editing } = teamDraft
  return <>
    {notice && <Alert color="teal" withCloseButton onClose={closeNotice}>{notice}</Alert>}
    {error && <Alert color="red" title="Could not update the draft" withCloseButton onClose={closeError}>{error}</Alert>}
    {edits.removedSlide && <Alert color="yellow" withCloseButton onClose={edits.dismissRemoval}>
      A slide was removed from the team deck before your changes to it could be saved.
    </Alert>}
    {edits.error && (
      <Alert color="red" title="Changes are waiting to be saved">
        <Group justify="space-between">
          <Text size="sm">{edits.error}</Text>
          <Button size="xs" variant="default" disabled={!editing} onClick={() => { void edits.flush().catch(() => undefined) }}>Retry save</Button>
        </Group>
      </Alert>
    )}
    {records.unavailable && <Alert color="red" title="Draft unavailable">Reconnect or reload to open your shared draft.</Alert>}
  </>
}

function WorkspaceTabs({ active, onChange }: { active: View; onChange: (view: View) => void }) {
  return (
    <Tabs value={active} onChange={(view) => {
      if (view === 'workspace' || view === 'slides' || view === 'board') onChange(view)
    }}>
      <Tabs.List>
        <Tabs.Tab value="workspace" leftSection={<GraduationCap size={16} />}>Learning room</Tabs.Tab>
        <Tabs.Tab value="slides" leftSection={<Presentation size={16} />}>Team slides</Tabs.Tab>
        <Tabs.Tab value="board" leftSection={<Shapes size={16} />}>Planning board</Tabs.Tab>
      </Tabs.List>
    </Tabs>
  )
}

export default function LearnerWorkspace({ workspace, user, view, onViewChange, questions }: LearnerWorkspaceProps) {
  const [localView, setLocalView] = useState<View>('workspace')
  const active = view ?? localView
  const changeView = onViewChange ?? setLocalView
  const teamDraft = useTeamDraft(workspace, user.id)
  const { assignment, team, classroom, scopeId } = workspace
  const description = active === 'workspace' ? classroom.title + ' · ' + team.name : assignment.title

  function openView(next: View) {
    changeView(next)
    if (next === 'slides' && teamDraft.records.draft?.progress === 'planning') {
      void teamDraft.structure.changeProgress('drafting')
    }
  }

  return (
    <Stack className="rr-learner-workspace" gap="lg">
      <Group justify="space-between" align="center" gap="md">
        <div className="rr-learner-heading">
          <Text component="h1" className="rr-learner-title" fw={790}>{headings[active]}</Text>
          <Text c="dimmed" size="sm">{description}</Text>
        </div>
        <TeamPresence roomId={scopeId} user={user} />
      </Group>
      {!onViewChange && <WorkspaceTabs active={active} onChange={openView} />}
      <DraftAlerts teamDraft={teamDraft} />
      {active === 'workspace' && <LearnerOverview workspace={workspace} teamDraft={teamDraft} questions={questions} openSlides={() => openView('slides')} openBoard={() => openView('board')} />}
      {active === 'slides' && <SlidesWorkspace teamDraft={teamDraft} />}
      {active === 'board' && <PlanningBoard roomId={scopeId} />}
      {teamDraft.slides.map(({ id }) => <SpeakerNoteBinding key={id} slideId={id} report={teamDraft.notes.reportSpeaker} />)}
    </Stack>
  )
}
