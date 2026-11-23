import { Badge, Button, Group, Loader, Modal, Stack, Text, Textarea } from '@mantine/core'
import { useQuery } from 'deepspace'
import { BookOpen, Check, ClipboardCheck, Clock3, Layers3, MessageSquare, Send, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { call } from '../client'
import { DeckViewer, PresentDeck } from '../learner/deck'
import { AudioFeedback, MaterialsPanel } from '../providers/controls'
import type { DraftProgress, RoomRef, Submission, Workspace } from '../shared'
import { TeamQuestions } from './TeamQuestions'
import { dateTime, FormError, formText, Panel, progressLabel, useRequest } from './ui'

export type Feedback = {
  submissionId: string
  text: string
  publishedAt: string
  checklist?: string[]
  checklistApprovedAt?: string | null
}

type PracticeJob = { status: 'queued' | 'running' | 'ready' | 'failed'; items: string[]; error?: string }

export function InstructorReview({ workspace }: { workspace: Workspace }) {
  const submissions = useQuery<Omit<Submission, 'id'>>('submissions', { orderBy: 'version', orderDir: 'desc' })
  const feedback = useQuery<Feedback>('feedback')
  const drafts = useQuery<{ progress: DraftProgress }>('drafts')
  const progress = drafts.records.find((item) => item.recordId === 'draft')?.data.progress
  const stage = progressLabel(progress)
  if (workspace.role !== 'instructor') return <FormError error="Only the class instructor can review this team." />
  return <>
    <section className="page-heading">
      <div>
        <div className="heading-line"><h1>Review a submission</h1>{stage && <Badge variant="light">{stage}</Badge>}</div>
        <p>{workspace.team.name} · {workspace.assignment.title}</p>
      </div>
    </section>
    {submissions.status === 'loading' && <Group><Loader size="xs" /><Text size="sm">Loading submitted versions…</Text></Group>}
    {submissions.status === 'error' && <FormError error={submissions.error ?? 'Submissions could not load. Reopen this workspace to retry.'} />}
    {feedback.status === 'error' && <FormError error={feedback.error ?? 'Feedback could not load. Reopen this workspace to retry.'} />}
    {submissions.status === 'ready' && (submissions.records.length ? <SubmissionReview key={workspace.scopeId}
      workspace={workspace} submissions={submissions.records.map(({ recordId, data }) => ({ ...data, id: recordId }))}
      feedback={feedback.records.map(({ data }) => data)} feedbackReady={feedback.status === 'ready'} /> :
      <Panel title="No submissions yet" icon={Layers3}><p className="empty-copy">Submitted work from {workspace.team.name} will appear here.</p></Panel>)}
    <div className="dashboard-grid review-team-resources">
      <TeamQuestions workspace={workspace} />
      <Panel title="Teaching materials" icon={BookOpen}><MaterialsPanel assignmentId={workspace.assignment.id} teamId={workspace.team.id} canUpload /></Panel>
    </div>
  </>
}

function SubmissionReview({ workspace, submissions, feedback, feedbackReady }: {
  workspace: Workspace
  submissions: Submission[]
  feedback: Feedback[]
  feedbackReady: boolean
}) {
  const [versionId, setVersionId] = useState(submissions[0].id)
  const [preview, setPreview] = useState(false)
  const selected = submissions.find((submission) => submission.id === versionId) ?? submissions[0]
  const published = feedback.find((entry) => entry.submissionId === selected.id)
  const ref = { assignmentId: workspace.assignment.id, teamId: workspace.team.id, submissionId: selected.id }
  return <>
    <div className="workspace-grid review-grid">
      <Stack gap="md">
        <DeckViewer key={selected.id} slides={selected.slides} onPresent={() => setPreview(true)} />
        <Panel title="Submitted team notes" icon={BookOpen}>
          <p className="recap-copy">{selected.teamNotes || 'This version has no team notes.'}</p>
        </Panel>
      </Stack>
      <div className="review-side">
        <Panel title="Submission versions" icon={Layers3} className="review-versions">
          {submissions.map((submission) => {
            const reviewed = feedback.some((item) => item.submissionId === submission.id)
            return <button className={`version-row${selected.id === submission.id ? ' selected' : ''}`} type="button" key={submission.id} aria-pressed={selected.id === submission.id} onClick={() => setVersionId(submission.id)}>
              <span><strong>Version {submission.version}</strong><small>{dateTime(submission.submittedAt)}</small></span>
              {reviewed ? <Check size={17} aria-label="Reviewed" /> : <Clock3 size={16} aria-label="Awaiting feedback" />}
            </button>
          })}
        </Panel>
        {feedbackReady && <FeedbackForm key={selected.id} refIds={ref} feedback={published} />}
        {published && <PracticeChecklist key={selected.id} refIds={ref} feedback={published} />}
        <Panel title="Spoken feedback" icon={MessageSquare}><AudioFeedback key={selected.id} {...ref} /></Panel>
      </div>
    </div>
    <Modal opened={preview} onClose={() => setPreview(false)} title={`Present version ${selected.version}`} size="xl" centered>
      <PresentDeck key={selected.id} slides={selected.slides} />
    </Modal>
  </>
}

function FeedbackForm({ refIds, feedback }: { refIds: RoomRef & { submissionId: string }; feedback?: Feedback }) {
  const request = useRequest()
  const [saved, setSaved] = useState(false)
  return <Panel title="Written feedback" icon={MessageSquare} className="review-feedback">
    <form onSubmit={(event) => {
      event.preventDefault()
      const text = formText(new FormData(event.currentTarget), 'feedback')
      setSaved(false)
      void request.run(async () => {
        await call('feedback-publish', { ...refIds, text })
        setSaved(true)
      })
    }}>
      <Textarea name="feedback" aria-label="Feedback for version" placeholder="What’s working? What could the team try next?" minRows={4} autosize required maxLength={5000} defaultValue={feedback?.text} onChange={() => setSaved(false)} />
      <FormError error={request.error} />
      {saved && <Text c="teal.9" size="sm" role="status">Feedback published.</Text>}
      <Button type="submit" fullWidth loading={request.pending} leftSection={<Send size={16} />}>{feedback ? 'Update feedback' : 'Publish feedback'}</Button>
    </form>
  </Panel>
}

function PracticeChecklist({ refIds, feedback }: { refIds: RoomRef & { submissionId: string }; feedback: Feedback }) {
  const { assignmentId, teamId, submissionId } = refIds
  const [job, setJob] = useState<PracticeJob | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [statusSequence, setStatusSequence] = useState(0)
  const [text, setText] = useState<string>()
  const [saved, setSaved] = useState(false)
  const generation = useRequest()
  const approval = useRequest()
  const generationPending = job?.status === 'queued' || job?.status === 'running'
  useEffect(() => {
    let active = true
    let timer: number | undefined
    async function refresh() {
      try {
        const status = await call<PracticeJob | null>('practice.status', { assignmentId, teamId, submissionId })
        if (!active) return
        setJob(status)
        setStatusError(null)
        if (status?.status === 'queued' || status?.status === 'running') timer = window.setTimeout(() => { void refresh() }, 2500)
      } catch (error) {
        if (active) setStatusError(error instanceof Error ? error.message : 'Checklist status is unavailable.')
      }
    }
    void refresh()
    return () => { active = false; window.clearTimeout(timer) }
  }, [assignmentId, teamId, submissionId, feedback.publishedAt, statusSequence])

  const approved = Boolean(feedback.checklistApprovedAt)
  const generated = job?.status === 'ready' ? job.items.join('\n') : undefined
  const value = text ?? (approved ? feedback.checklist?.join('\n') ?? '' : generated ?? '')
  return <Panel title="Practice checklist" icon={ClipboardCheck}>
    <Stack gap="xs">
      <Text size="sm" c="dimmed">One action per line. The team can see the checklist after you approve it.</Text>
      <Button variant="light" size="xs" leftSection={<Sparkles size={14} />} loading={generation.pending || generationPending} onClick={() => void generation.run(async () => {
        await call('practice.request', refIds)
        setStatusSequence((current) => current + 1)
      })} disabled={Boolean(generated)}>{job?.status === 'failed' ? 'Retry checklist draft' : 'Generate checklist draft'}</Button>
      {job && <Text size="sm" role="status">{{ queued: 'Checklist draft queued', running: 'Drafting practice steps…', ready: 'Draft ready for review', failed: 'Checklist generation failed' }[job.status]}</Text>}
      <FormError error={generation.error ?? job?.error ?? statusError ?? null} />
      {statusError && <Button size="xs" variant="subtle" onClick={() => setStatusSequence((current) => current + 1)}>Refresh job status</Button>}
      {generated && value !== generated && <Button variant="subtle" size="xs" onClick={() => { setText(generated); setSaved(false) }}>Use generated draft</Button>}
      <form className="recap-form" onSubmit={(event) => {
        event.preventDefault()
        const checklist = value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
        setSaved(false)
        void approval.run(async () => {
          if (checklist.length > 20 || checklist.some((line) => line.length > 500)) throw new Error('Use up to 20 steps, with 500 characters per step.')
          await call('checklist-approve', { ...refIds, checklist })
          setSaved(true)
        })
      }}>
        <Textarea label={approved ? 'Approved checklist' : 'Checklist draft'} value={value} onChange={(event) => { setText(event.currentTarget.value); setSaved(false) }} autosize minRows={3} maxRows={12} maxLength={10020} />
        <FormError error={approval.error} />
        {saved && <Text c="teal.9" size="sm" role="status">Checklist shared with the team.</Text>}
        <Button type="submit" size="xs" loading={approval.pending} disabled={!value.trim()}>{approved ? 'Update approved checklist' : 'Approve and share'}</Button>
      </form>
    </Stack>
  </Panel>
}
