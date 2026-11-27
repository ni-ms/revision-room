import { Badge, Button, Group, Loader, Modal, Stack, Text, Textarea } from '@mantine/core'
import { useQuery } from 'deepspace'
import { BookOpen, Check, Clock3, Layers3, MessageSquare, Send } from 'lucide-react'
import { useState } from 'react'
import { call } from '../../app/client'
import { DeckViewer, PresentDeck } from '../../learner/slides/deck'
import { AudioFeedback, MaterialsPanel } from '../../providers/controls'
import type { Feedback, SubmissionRef, DraftProgress, Submission, Workspace } from '../../shared'
import { PracticeChecklist } from './PracticeChecklist'
import { TeamQuestions } from '../classroom/TeamQuestions'
import { dateTime, FormError, formText, Panel, progressLabel, useRequest } from '../ui'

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
    <div className="review-resource-grid">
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
    <div className="review-grid">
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
            return <button className="version-row" type="button" key={submission.id} aria-pressed={selected.id === submission.id} onClick={() => setVersionId(submission.id)}>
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

function FeedbackForm({ refIds, feedback }: { refIds: SubmissionRef; feedback?: Feedback }) {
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
