import { Alert, Button, Loader, NativeSelect, Paper, Stack, Text } from '@mantine/core'
import { RecordProvider, RecordScope } from 'deepspace'
import { ArrowLeft } from 'lucide-react'
import { useCallback } from 'react'
import { call } from '../../app/client'
import LearnerWorkspace from '../../learner/workspace'
import { InstructorReview, Takeaways, TeamQuestions } from '../../review'
import { schemas } from '../../schemas'
import type { Dashboard, RoomRef, Workspace } from '../../shared'
import type { Account } from '../navigation/header'
import { LoadAlert, useActionData } from '../load-action'
import { learnerAssignments, refForAssignment, type ChangeView, type RoomView } from '../navigation/navigation'

export function TeamRoom({ target, view, user, dashboard, navigate }: {
  target?: RoomRef
  view: RoomView
  user: Account
  dashboard: Dashboard
  navigate: ChangeView
}) {
  if (!target) return <Paper className="panel" p="xl"><Stack align="start">
    <h2 className="rr-section-heading">No assignment is open</h2>
    <Text c="dimmed">Open a class invitation or select an assignment for your team.</Text>
    <Button onClick={() => navigate('class')}>Class details</Button>
  </Stack></Paper>

  return <>
    <RoomPicker dashboard={dashboard} selected={target.assignmentId} view={view} navigate={navigate} />
    <RoomContent key={`${target.assignmentId}:${target.teamId}`} refIds={target} user={user} view={view} onViewChange={navigate} />
  </>
}

function RoomPicker({ dashboard, selected, view, navigate }: { dashboard: Dashboard; selected: string; view: RoomView; navigate: ChangeView }) {
  if (view === 'review') return <Button mb="md" variant="subtle" leftSection={<ArrowLeft size={16} />} onClick={() => navigate('instructor')}>Instructor desk</Button>
  const assignments = learnerAssignments(dashboard)
  if (assignments.length < 2) return null
  return <NativeSelect className="rr-assignment-select" label="Assignment" mb="lg"
    data={assignments.map(({ id, title }) => ({ label: title, value: id }))} value={selected} onChange={(event) => {
      const ref = refForAssignment(event.currentTarget.value, dashboard)
      if (ref) navigate(view, ref)
    }} />
}

function RoomContent({ refIds, user, view, onViewChange }: {
  refIds: RoomRef
  user: Account
  view: RoomView
  onViewChange: ChangeView
}) {
  const { assignmentId, teamId } = refIds
  const load = useCallback(() => call<Workspace>('room-open', { assignmentId, teamId }), [assignmentId, teamId])
  const { data: workspace, error, refresh } = useActionData(load, 'Could not open this assignment.')
  if (error) return <LoadAlert title="Could not open the workspace" error={error} retry={refresh} />
  if (!workspace) return <Loader aria-label="Opening workspace" />
  if (view === 'review' && workspace.role !== 'instructor') return <Alert color="red">Only the class instructor can open this review.</Alert>
  return <RecordProvider><RecordScope roomId={workspace.scopeId} schemas={schemas}>
    <RoomBody view={view} workspace={workspace} user={user} onViewChange={onViewChange} />
  </RecordScope></RecordProvider>
}

function RoomBody({ view, workspace, user, onViewChange }: { view: RoomView; workspace: Workspace; user: Account; onViewChange: ChangeView }) {
  if (view === 'review') return <InstructorReview workspace={workspace} />
  if (view === 'takeaways') return <Takeaways workspace={workspace} />
  return <LearnerWorkspace workspace={workspace} user={user} view={view} onViewChange={onViewChange} questions={<TeamQuestions workspace={workspace} />} />
}
