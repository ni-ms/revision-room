import type { ReactNode } from 'react'
import { Badge, Button, Group, Stack, Text, Textarea } from '@mantine/core'
import { BookOpen, ClipboardCheck, Clock3, FileText, GraduationCap, Presentation, Shapes, Users } from 'lucide-react'
import { MaterialsPanel, ReminderPreference } from '../providers/controls'
import type { Slide as SlideData, Workspace } from '../shared'
import { Slide } from './slides/deck'
import { learnerDate, progressLabels } from './draft/draft-records'
import { LearnerPanel } from './learner-panel'
import type { TeamDraft } from './draft/team-draft'

type OverviewProps = {
  workspace: Workspace
  teamDraft: TeamDraft
  questions?: ReactNode
  openSlides: () => void
  openBoard: () => void
}

function AssignmentHero({ workspace, slide, hasSubmitted, onOpen }: {
  workspace: Workspace
  slide?: SlideData
  hasSubmitted: boolean
  onOpen: () => void
}) {
  const { assignment, team } = workspace
  return (
    <section className="rr-learner-hero">
      <div className="rr-learner-hero-copy">
        <span className="rr-learner-kicker"><GraduationCap size={17} /> {assignment.subject}</span>
        <h2>{assignment.title}</h2>
        <p>{assignment.instructions}</p>
        <Group gap="md" className="rr-learner-hero-actions">
          <Button variant="white" leftSection={<Presentation size={17} />} onClick={onOpen}>
            {hasSubmitted ? 'Revise team slides' : 'Open team slides'}
          </Button>
          <span><Users size={16} /> {team.name}</span>
        </Group>
      </div>
      {slide && <div className="rr-learner-hero-preview"><Slide slide={slide} /></div>}
    </section>
  )
}

function PlanningNotes({ teamDraft, onOpen }: { teamDraft: TeamDraft; onOpen: () => void }) {
  const { notes, submission } = teamDraft
  return (
    <LearnerPanel title="Team planning" icon={<BookOpen size={18} />}>
      <Stack gap="sm" align="stretch">
        <Textarea
          label="Shared team notes"
          placeholder="Add ideas, sources, or questions for your team…"
          description={!notes.team.synced ? 'Connecting to shared notes…' : undefined}
          value={notes.team.text}
          disabled={!notes.team.synced || submission.submitting}
          readOnly={!notes.team.canWrite}
          onChange={(event) => notes.editTeam(event.currentTarget.value)}
          maxLength={100_000}
          autosize
          minRows={5}
          maxRows={12}
        />
        <Group>
          <Button variant="light" leftSection={<Shapes size={15} />} onClick={onOpen}>Open planning board</Button>
        </Group>
      </Stack>
    </LearnerPanel>
  )
}

function Feedback({ records }: { records: TeamDraft['records'] }) {
  const { draft, newest, review } = records
  return (
    <LearnerPanel title="Feedback and next steps" icon={<ClipboardCheck size={18} />}>
      <Stack gap="sm">
        {draft && <Badge variant="light" size="md">{progressLabels[draft.progress]}</Badge>}
        {!newest && <Text c="dimmed" size="sm">Submit your work when you’re ready for instructor feedback.</Text>}
        {newest && !review && <Text c="dimmed" size="sm">Version {newest.version} is waiting for instructor feedback.</Text>}
        {review && <div className="rr-learner-feedback">
          <Text size="sm" fw={700}>Version {review.submission.version} feedback</Text>
          <Text size="sm" className="rr-learner-copy">{review.feedback.text}</Text>
        </div>}
        {review && newest && newest.id !== review.submission.id && <Text size="sm" c="dimmed">Version {newest.version} is awaiting review.</Text>}
      </Stack>
    </LearnerPanel>
  )
}

function Schedule({ workspace }: { workspace: Workspace }) {
  const { assignment, classroom } = workspace
  return (
    <LearnerPanel title="Schedule" icon={<Clock3 size={18} />}>
      <Stack gap="xs">
        {assignment.sessionAt && <Text size="sm"><strong>Live session</strong><br />{learnerDate(assignment.sessionAt)}</Text>}
        {assignment.dueAt && <Text size="sm"><strong>Due date</strong><br />{learnerDate(assignment.dueAt)}</Text>}
        {!assignment.sessionAt && !assignment.dueAt && <Text size="sm" c="dimmed">The instructor has not scheduled a session or deadline.</Text>}
        <ReminderPreference classId={classroom.id} />
      </Stack>
    </LearnerPanel>
  )
}

export function LearnerOverview({ workspace, teamDraft, questions, openSlides, openBoard }: OverviewProps) {
  const { assignment, team } = workspace
  return (
    <div className="rr-learner-layout">
      <AssignmentHero workspace={workspace} slide={teamDraft.slides[0]} hasSubmitted={Boolean(teamDraft.records.newest)} onOpen={openSlides} />
      <Stack className="rr-learner-main">
        <PlanningNotes teamDraft={teamDraft} onOpen={openBoard} />
        {questions}
      </Stack>
      <Stack className="rr-learner-aside">
        <Feedback records={teamDraft.records} />
        <Schedule workspace={workspace} />
        <LearnerPanel title="Rubric" icon={<ClipboardCheck size={18} />}>
          <Text size="sm" className="rr-learner-copy">{assignment.rubric || 'The instructor has not added a rubric.'}</Text>
        </LearnerPanel>
        <LearnerPanel title="Teaching materials" icon={<FileText size={18} />}>
          <MaterialsPanel assignmentId={assignment.id} teamId={team.id} />
        </LearnerPanel>
      </Stack>
    </div>
  )
}
