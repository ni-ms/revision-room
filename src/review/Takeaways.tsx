import { Button, Group, Loader, Modal, NativeSelect, Stack, Text } from '@mantine/core'
import { useQuery } from 'deepspace'
import { BookOpen, ClipboardCheck, MessageSquare, Presentation } from 'lucide-react'
import { useState } from 'react'
import { DeckViewer, PresentDeck } from '../learner/deck'
import { AudioFeedback, ReviewedExport } from '../providers/controls'
import type { Submission, Workspace } from '../shared'
import type { Feedback } from './InstructorReview'
import { dateTime, FormError, Panel } from './ui'

export function Takeaways({ workspace }: { workspace: Workspace }) {
  const submissions = useQuery<Omit<Submission, 'id'>>('submissions', { orderBy: 'version', orderDir: 'desc' })
  const feedback = useQuery<Feedback>('feedback')
  const [selectedId, setSelectedId] = useState('')
  const [preview, setPreview] = useState(false)
  const reviewed = submissions.records.flatMap(({ recordId, data }) => {
    const review = feedback.records.find((item) => item.data.submissionId === recordId)?.data
    return review ? [{ ...data, id: recordId, review }] : []
  })
  const selected = reviewed.find((item) => item.id === selectedId) ?? reviewed[0]
  const ready = submissions.status === 'ready' && feedback.status === 'ready'

  return <>
    <section className="page-heading">
      <div><h1>Your takeaways</h1><p>{workspace.assignment.title} · {workspace.team.name}</p></div>
      {selected && <NativeSelect label="Reviewed version" value={selected.id} data={reviewed.map((entry) => ({ value: entry.id, label: `Version ${entry.version}` }))} onChange={(event) => setSelectedId(event.currentTarget.value)} />}
    </section>
    {!ready && (submissions.status === 'error' || feedback.status === 'error' ? <FormError error={submissions.error ?? feedback.error ?? 'Takeaways could not load. Reopen this workspace to retry.'} /> :
      <Group><Loader size="xs" /><Text size="sm">Loading reviewed versions…</Text></Group>)}
    {ready && !selected && <Panel title="Your reviewed deck" icon={Presentation}><p className="empty-copy">Your reviewed deck, instructor feedback, and practice checklist will appear here as they become available.</p></Panel>}
    {ready && selected && <>
      <div className="takeaway-grid">
        <Stack gap="md">
          <DeckViewer key={selected.id} slides={selected.slides} onPresent={() => setPreview(true)} />
          <Panel title="Reviewed work" icon={BookOpen}>
            <Stack gap="sm">
              <Text size="sm" c="dimmed">Version {selected.version} submitted {dateTime(selected.submittedAt)}</Text>
              {selected.teamNotes && <details className="reference-brief"><summary>Submitted team notes</summary><p>{selected.teamNotes}</p></details>}
              <ReviewedExport key={selected.id} assignmentId={workspace.assignment.id} teamId={workspace.team.id} submissionId={selected.id} />
            </Stack>
          </Panel>
        </Stack>
        <Stack gap="md">
          <Panel title="Instructor feedback" icon={MessageSquare}>
            <Text size="sm" c="dimmed" mb="xs">Published {dateTime(selected.review.publishedAt)}</Text>
            <article className="critique"><p className="recap-copy">{selected.review.text}</p></article>
          </Panel>
          <Panel title="Practice checklist" icon={ClipboardCheck}>
            {selected.review.checklistApprovedAt && selected.review.checklist?.length ? <>
              <Text size="sm" c="dimmed" mb="xs">Approved for version {selected.version}</Text>
              <ol className="review-checklist">{selected.review.checklist.map((item, index) => <li key={index}>{item}</li>)}</ol>
            </> : <p className="empty-copy">The instructor’s approved checklist will appear here.</p>}
          </Panel>
          <Panel title="Spoken feedback" icon={MessageSquare}>
            <AudioFeedback key={selected.id} assignmentId={workspace.assignment.id} teamId={workspace.team.id} submissionId={selected.id} />
          </Panel>
        </Stack>
      </div>
      <Modal opened={preview} onClose={() => setPreview(false)} centered title={`Present version ${selected.version}`} size="xl">
        <PresentDeck key={selected.id} slides={selected.slides} />
      </Modal>
    </>}
  </>
}
