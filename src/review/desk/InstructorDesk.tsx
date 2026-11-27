import { Button, NativeSelect } from '@mantine/core'
import { BookOpen, ClipboardCheck, FileText, Plus, Users } from 'lucide-react'
import { useState } from 'react'
import { InvitePanel, MaterialsPanel } from '../../providers/controls'
import type { Assignment, Classroom, Dashboard, RoomRef, Team } from '../../shared'
import { ClassProgress } from './ClassProgress'
import { DeskDialog, type DeskDialogKind } from './DeskForms'
import { AssignmentHero, AssignmentPicker } from './DeskSections'
import { Panel } from '../ui'

type DeskProps = {
  dashboard: Dashboard
  onRefresh: () => void | Promise<void>
  onOpenWorkspace: (ref: RoomRef) => void
}

export function InstructorDesk({ dashboard, onRefresh, onOpenWorkspace }: DeskProps) {
  const classes = dashboard.classes.filter((item) => dashboard.instructorClassIds.includes(item.id))
  const [classId, setClassId] = useState('')
  const [assignmentId, setAssignmentId] = useState('')
  const [dialog, setDialog] = useState<DeskDialogKind | null>(null)
  const classroom = classes.find((item) => item.id === classId) ?? classes[0]
  const assignments = dashboard.assignments.filter((item) => item.classId === classroom?.id)
  const assignment = assignments.find((item) => item.id === assignmentId) ?? assignments[0]
  const teams = dashboard.teams.filter((item) => item.classId === classroom?.id)

  function selectClass(id: string) {
    setClassId(id)
    setAssignmentId('')
  }

  async function finishDialog(created: { classroom?: Classroom; assignment?: Assignment } = {}) {
    await onRefresh()
    if (created.classroom) selectClass(created.classroom.id)
    if (created.assignment) setAssignmentId(created.assignment.id)
    setDialog(null)
  }

  return <>
    <DeskHeading canTeach={dashboard.canTeach} hasClass={Boolean(classroom)} onOpen={setDialog} />
    {classroom ? <>
      <div className="desk-class-controls">
        <NativeSelect label="Class" data={classes.map((item) => ({ value: item.id, label: item.title }))}
          value={classroom.id} onChange={(event) => selectClass(event.currentTarget.value)} />
        <Button variant="default" leftSection={<Users size={16} />} onClick={() => setDialog('team')}>New team</Button>
      </div>
      <AssignmentPicker assignments={assignments} selectedId={assignment?.id} onSelect={setAssignmentId} />
      {assignment && <AssignmentHero assignment={assignment} onEdit={() => setDialog('edit')} />}
      <DeskPanels classroom={classroom} assignment={assignment} teams={teams} onOpenWorkspace={onOpenWorkspace} />
    </> : <Panel title="Your classes" icon={BookOpen}>
      <p className="empty-copy">{dashboard.canTeach ? 'Create a class to publish assignments and invite your learners.' : 'The Instructor desk is available to instructors with class access.'}</p>
    </Panel>}
    <DeskDialog kind={dialog} classroom={classroom} assignment={assignment}
      onClose={() => setDialog(null)} onSaved={finishDialog} />
  </>
}

function DeskHeading({ canTeach, hasClass, onOpen }: {
  canTeach: boolean
  hasClass: boolean
  onOpen: (kind: DeskDialogKind) => void
}) {
  return <header className="page-heading">
    <div><h1>Instructor desk</h1><p>Track team progress from draft to reviewed submission.</p></div>
    <div className="page-actions">
      {canTeach && <Button variant={hasClass ? 'default' : 'filled'} leftSection={<Plus size={17} />} onClick={() => onOpen('class')}>New class</Button>}
      {hasClass && <Button leftSection={<Plus size={17} />} onClick={() => onOpen('assignment')}>New assignment</Button>}
    </div>
  </header>
}

function DeskPanels({ classroom, assignment, teams, onOpenWorkspace }: {
  classroom: Classroom
  assignment?: Assignment
  teams: Team[]
  onOpenWorkspace: DeskProps['onOpenWorkspace']
}) {
  return <div className="desk-grid">
    <div className="review-card-stack">
      {assignment ? <>
        <ClassProgress key={assignment.id} assignmentId={assignment.id} teams={teams} onOpenWorkspace={onOpenWorkspace} />
        <Panel title="Teaching materials" icon={FileText}>
          <MaterialsPanel key={assignment.id} assignmentId={assignment.id} canUpload />
        </Panel>
      </> : <Panel title="No assignments yet" icon={ClipboardCheck}>
        <p className="empty-copy">Create an assignment to give your teams a brief and a starting deck.</p>
      </Panel>}
    </div>
    <Panel title="Invite learners" icon={Users}><InvitePanel key={classroom.id} classId={classroom.id} teams={teams} /></Panel>
  </div>
}
