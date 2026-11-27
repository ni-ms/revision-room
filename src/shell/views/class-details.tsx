import { Button, Group, Paper, Stack, Text } from '@mantine/core'
import { ArrowUpRight, BookOpen } from 'lucide-react'
import { Enrollment } from '../../review'
import type { Assignment, Classroom, Dashboard } from '../../shared'
import { learnerAssignments, learnerClasses, refForAssignment, type ChangeView } from '../navigation/navigation'

export function ClassDetails({ dashboard, refresh, navigate }: {
  dashboard: Dashboard
  refresh: () => Promise<void>
  navigate: ChangeView
}) {
  const classes = learnerClasses(dashboard)
  const assignments = learnerAssignments(dashboard)
  function open(assignmentId: string) {
    const ref = refForAssignment(assignmentId, dashboard)
    if (ref) navigate('workspace', ref)
  }
  return <Stack gap="xl">
    <Enrollment onRefresh={refresh} />
    {classes.length > 0 && <section>
      <h2 className="rr-section-heading">Your classes</h2>
      <div className="rr-class-grid">{classes.map((room) => <ClassCard key={room.id} classroom={room} assignments={assignments.filter((item) => item.classId === room.id)} open={open} />)}</div>
    </section>}
  </Stack>
}

function ClassCard({ classroom, assignments, open }: { classroom: Classroom; assignments: Assignment[]; open: (id: string) => void }) {
  return <Paper className="panel" p="lg"><Stack>
    <Group gap="sm" wrap="nowrap"><span className="brief-icon"><BookOpen size={17} /></span><Text fw={730}>{classroom.title}</Text></Group>
    {classroom.description && <Text size="sm" c="dimmed" className="recap-copy">{classroom.description}</Text>}
    <Group gap="xs">{assignments.map((item) => <Button key={item.id} variant="light" size="xs" rightSection={<ArrowUpRight size={13} />} onClick={() => open(item.id)}>{item.title}</Button>)}</Group>
  </Stack></Paper>
}
