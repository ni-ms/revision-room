import { Badge, Button, Group, Modal, NativeSelect, SimpleGrid, Stack, Text, Textarea, TextInput } from '@mantine/core'
import { BookOpen, CalendarDays, ClipboardCheck, FileText, Layers3, Plus, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { call } from '../client'
import { InvitePanel, MaterialsPanel } from '../providers/controls'
import type { Assignment, Classroom, Dashboard, DraftProgress, RoomRef, Team } from '../shared'
import { dateTime, FormError, formText, Panel, progressLabel, useRequest } from './ui'

type TeamStatus = { teamId: string; teamName: string; progress: DraftProgress; latestVersion: number | null; reviewed: boolean }
type Dialog = 'class' | 'team' | 'assignment' | 'edit' | null

const templateOptions = [
  { value: 'research', label: 'Research presentation' },
  { value: 'proposal', label: 'Project proposal' },
  { value: 'teaching', label: 'Peer teaching' },
]

export function InstructorDesk({ dashboard, onRefresh, onOpenWorkspace }: {
  dashboard: Dashboard
  onRefresh: () => void | Promise<void>
  onOpenWorkspace: (ref: RoomRef) => void
}) {
  const classes = dashboard.classes.filter((item) => dashboard.instructorClassIds.includes(item.id))
  const [classId, setClassId] = useState('')
  const [assignmentId, setAssignmentId] = useState('')
  const [dialog, setDialog] = useState<Dialog>(null)
  const classroom = classes.find((item) => item.id === classId) ?? classes[0]
  const assignments = dashboard.assignments.filter((item) => item.classId === classroom?.id)
  const assignment = assignments.find((item) => item.id === assignmentId) ?? assignments[0]
  const teams = dashboard.teams.filter((item) => item.classId === classroom?.id)

  return <>
    <section className="page-heading">
      <div><h1>Instructor desk</h1><p>Follow each team from first draft to feedback and revision.</p></div>
      <div className="page-actions">
        {dashboard.canTeach && <Button variant="default" leftSection={<Plus size={16} />} onClick={() => setDialog('class')}>New class</Button>}
        {classroom && <Button leftSection={<Plus size={16} />} onClick={() => setDialog('assignment')}>New assignment</Button>}
      </div>
    </section>
    {!classroom && <Panel title="Your classes" icon={BookOpen}>
      <p className="empty-copy">{dashboard.canTeach ? 'Create a class to publish assignments and invite your learners.' : 'The Instructor desk is available to instructors with class access.'}</p>
    </Panel>}
    {classroom && <>
      <Group justify="space-between" align="end" mb="md">
        <NativeSelect label="Class" data={classes.map((item) => ({ value: item.id, label: item.title }))} value={classroom.id} onChange={(event) => { setClassId(event.currentTarget.value); setAssignmentId('') }} />
        <Button variant="default" leftSection={<Users size={16} />} onClick={() => setDialog('team')}>New team</Button>
      </Group>
      {assignments.length > 0 && <section className="assignment-picker" aria-label="Assignments">
        <h2>Assignments</h2>
        <div className="assignment-options">{assignments.map((item) => <button type="button" key={item.id} className={`assignment-option${assignment.id === item.id ? ' selected' : ''}`} aria-pressed={assignment.id === item.id} onClick={() => setAssignmentId(item.id)}>
          <span className="assignment-option-icon"><FileText size={17} /></span><span><strong>{item.title}</strong><small>{item.subject}</small></span>
        </button>)}</div>
      </section>}
      <div className="dashboard-grid">
        {assignment ? <>
          <section className="instructor-hero">
            <div className="instructor-hero-content">
              <span className="dash-kicker"><BookOpen size={15} /> {assignment.subject}</span>
              <h2>{assignment.title}</h2>
              <p className="recap-copy">{assignment.instructions}</p>
              <Button variant="white" onClick={() => setDialog('edit')}>Edit assignment</Button>
            </div>
            <div className="hero-lesson-summary" aria-label="Assignment schedule">
              <div><CalendarDays size={18} /><span>Deadline <small>{assignment.dueAt ? dateTime(assignment.dueAt) : 'Not scheduled'}</small></span></div>
              <div><CalendarDays size={18} /><span>Live session <small>{assignment.sessionAt ? dateTime(assignment.sessionAt) : 'Not scheduled'}</small></span></div>
              <div><Layers3 size={18} /><span>{templateOptions.find((item) => item.value === assignment.template)?.label}</span></div>
            </div>
          </section>
          <ClassProgress key={assignment.id} assignment={assignment} teams={teams} onOpenWorkspace={onOpenWorkspace} />
        </> : <Panel title="Assignments" icon={ClipboardCheck}><p className="empty-copy">Create an assignment to give your teams a brief and a starting deck.</p></Panel>}
        <Panel title="Enrollment" icon={Users}><InvitePanel key={classroom.id} classId={classroom.id} teams={teams} /></Panel>
        {assignment && <Panel title="Teaching materials" icon={FileText}><MaterialsPanel key={assignment.id} assignmentId={assignment.id} canUpload /></Panel>}
      </div>
    </>}
    <Modal opened={dialog !== null} onClose={() => setDialog(null)} title={dialog === 'class' ? 'New class' : dialog === 'team' ? 'New team' : dialog === 'edit' ? 'Edit assignment' : 'New assignment'} centered size="lg">
      {dialog === 'class' && <ClassForm onSaved={async (created) => { await onRefresh(); setClassId(created.id); setAssignmentId(''); setDialog(null) }} />}
      {dialog === 'team' && classroom && <TeamForm classId={classroom.id} onSaved={async () => { await onRefresh(); setDialog(null) }} />}
      {(dialog === 'assignment' || dialog === 'edit') && classroom && <AssignmentForm classId={classroom.id} assignment={dialog === 'edit' ? assignment : undefined} onSaved={async (saved) => { await onRefresh(); setAssignmentId(saved.id); setDialog(null) }} />}
    </Modal>
  </>
}

function ClassProgress({ assignment, teams, onOpenWorkspace }: { assignment: Assignment; teams: Team[]; onOpenWorkspace: (ref: RoomRef) => void }) {
  const [progress, setProgress] = useState<TeamStatus[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const teamIds = teams.map((team) => team.id).sort().join(',')
  useEffect(() => {
    let active = true
    let timer: number | undefined
    async function refresh() {
      try {
        const result = await call<TeamStatus[]>('assignment-overview', { assignmentId: assignment.id })
        if (active) { setProgress(result); setError(null) }
      } catch (error) {
        if (active) setError(error instanceof Error ? error.message : 'Could not load team progress.')
      } finally {
        if (active) {
          setLoaded(true)
          timer = window.setTimeout(() => { void refresh() }, 15_000)
        }
      }
    }
    void refresh()
    return () => { active = false; window.clearTimeout(timer) }
  }, [assignment.id, teamIds])

  const displayedTeams = new Map(teams.map((team) => [team.id, team.name]))
  progress.forEach((team) => displayedTeams.set(team.teamId, team.teamName))
  return <Panel title="Learner progress" icon={Users}>
    <FormError error={error} />
    {!displayedTeams.size && !error ? <p className="empty-copy">{loaded ? 'Invite learners to the class or add a team to follow their progress.' : 'Loading progress…'}</p> : <>
      {[...displayedTeams].map(([teamId, teamName]) => {
        const status = progress.find((item) => item.teamId === teamId)
        const stage = progressLabel(status?.progress)
        return <div className="submission-row" key={teamId}>
          <div>
            <strong>{teamName}</strong>
            <small>{stage ?? (loaded ? 'Progress unavailable' : 'Loading progress…')}</small>
            {status?.latestVersion && <small>Version {status.latestVersion} · {status.reviewed ? 'Reviewed' : 'Awaiting review'}</small>}
          </div>
          <Button size="xs" variant="light" onClick={() => onOpenWorkspace({ assignmentId: assignment.id, teamId })}>{status?.latestVersion ? 'Open review' : 'View team'}</Button>
        </div>
      })}
    </>}
  </Panel>
}

function ClassForm({ onSaved }: { onSaved: (value: Classroom) => Promise<void> }) {
  const request = useRequest()
  return <form onSubmit={(event) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void request.run(async () => {
      const classroom = await call<Classroom>('class-create', { title: formText(form, 'title'), description: formText(form, 'description') })
      await onSaved(classroom)
    })
  }}><Stack gap="sm">
    <TextInput name="title" label="Class name" placeholder="Environmental science, section B" maxLength={140} required />
    <Textarea name="description" label="Description" maxLength={3000} minRows={2} autosize />
    <FormError error={request.error} />
    <Button type="submit" loading={request.pending} className="review-form-button">Create class</Button>
  </Stack></form>
}

function TeamForm({ classId, onSaved }: { classId: string; onSaved: () => Promise<void> }) {
  const request = useRequest()
  return <form onSubmit={(event) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void request.run(async () => {
      await call('team-create', { classId, name: formText(form, 'name') })
      await onSaved()
    })
  }}><Stack gap="sm">
    <TextInput name="name" label="Team name" placeholder="Team Indigo" maxLength={80} required />
    <FormError error={request.error} />
    <Button type="submit" loading={request.pending} className="review-form-button">Create team</Button>
  </Stack></form>
}

function localDateTime(value: string | null | undefined) {
  if (!value) return ''
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function AssignmentForm({ classId, assignment, onSaved }: { classId: string; assignment?: Assignment; onSaved: (value: Assignment) => Promise<void> }) {
  const request = useRequest()
  return <form onSubmit={(event) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void request.run(async () => {
      const due = formText(form, 'dueAt')
      const session = formText(form, 'sessionAt')
      const values = {
        classId,
        title: formText(form, 'title'), subject: formText(form, 'subject'),
        instructions: formText(form, 'instructions'), rubric: formText(form, 'rubric'),
        dueAt: due ? new Date(due).toISOString() : null,
        sessionAt: session ? new Date(session).toISOString() : null,
      }
      const saved = assignment
        ? await call<Assignment>('assignment-update', { ...values, assignmentId: assignment.id })
        : await call<Assignment>('assignment-create', { ...values, template: formText(form, 'template') })
      await onSaved(saved)
    })
  }}><Stack gap="sm">
    <TextInput name="title" label="Title" defaultValue={assignment?.title} maxLength={140} required />
    <TextInput name="subject" label="Subject" defaultValue={assignment?.subject} maxLength={100} required />
    <Textarea name="instructions" label="Instructions" defaultValue={assignment?.instructions} maxLength={8000} minRows={3} autosize required />
    <Textarea name="rubric" label="Rubric" description="Optional criteria learners can check before submitting." defaultValue={assignment?.rubric} maxLength={5000} minRows={2} autosize />
    <NativeSelect name="template" label="Deliverable template" data={templateOptions} defaultValue={assignment?.template ?? 'research'} disabled={Boolean(assignment)} />
    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
      <TextInput name="dueAt" label="Deadline" type="datetime-local" defaultValue={localDateTime(assignment?.dueAt)} />
      <TextInput name="sessionAt" label="Live session" type="datetime-local" defaultValue={localDateTime(assignment?.sessionAt)} />
    </SimpleGrid>
    <Text c="dimmed" size="xs">Scheduled times use your local time zone.</Text>
    <FormError error={request.error} />
    <Group justify="flex-end"><Button type="submit" loading={request.pending}>{assignment ? 'Save changes' : 'Publish assignment'}</Button></Group>
  </Stack></form>
}
