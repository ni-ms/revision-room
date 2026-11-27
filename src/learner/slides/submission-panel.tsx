import { Alert, Badge, Button, Group, Modal, Stack, Text } from '@mantine/core'
import { Send } from 'lucide-react'
import { DraftExport } from '../../providers/controls'
import { learnerDate, progressLabels } from '../draft/draft-records'
import { LearnerPanel } from '../learner-panel'
import type { TeamDraft } from '../draft/team-draft'

function SubmissionDialog({ teamDraft, disabled }: { teamDraft: TeamDraft; disabled: boolean }) {
  const { submission, notes, slides } = teamDraft
  return (
    <Modal opened={submission.open} onClose={submission.closeDialog} closeOnClickOutside={!submission.submitting} closeOnEscape={!submission.submitting} title="Submit team work">
      <Stack>
        <Text size="sm" c="dimmed">Your instructor will see a saved version of these slides, speaker notes, and team notes. Your team can continue editing the draft after you submit.</Text>
        {submission.error && <Alert color="red" title="Could not submit this version">{submission.error}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" disabled={submission.submitting} onClick={submission.closeDialog}>Cancel</Button>
          <Button loading={submission.submitting} disabled={disabled} leftSection={<Send size={15} />} onClick={() => { void submission.submit(notes.expectedNotes(slides)) }}>
            {submission.error ? 'Retry submission' : 'Submit version'}
          </Button>
        </Group>
      </Stack>
    </Modal>
  )
}

export function SubmissionPanel({ teamDraft }: { teamDraft: TeamDraft }) {
  const { records, structure, submission, notesReady, editing, room, slides, edits } = teamDraft
  const { draft, newest, ready } = records
  const canSubmit = editing && notesReady && slides.length > 0
  return (
    <LearnerPanel title="Submission" icon={<Send size={18} />}>
      <Stack>
        {draft && <Badge variant="light" color={draft.progress === 'submitted' ? 'teal' : 'violet'}>{progressLabels[draft.progress]}</Badge>}
        <Text c="dimmed" size="sm">
          {newest
            ? 'Version ' + newest.version + ' was submitted ' + learnerDate(newest.submittedAt) + '. You can continue working on the shared draft.'
            : 'Send the current deck and notes to your instructor for feedback.'}
        </Text>
        {draft?.progress === 'submitted' && (
          <Button variant="light" disabled={!editing} loading={structure.operation === 'progress'} onClick={() => {
            void structure.changeProgress('revising', newest?.id)
          }}>Start revision</Button>
        )}
        <Button leftSection={<Send size={15} />} disabled={!canSubmit} onClick={submission.openDialog}>Submit for review</Button>
        {ready && slides.length > 0 && !notesReady && <Text size="xs" c="dimmed" role="status">Connecting to shared team and speaker notes…</Text>}
        <DraftExport assignmentId={room.assignmentId} teamId={room.teamId} beforeExport={edits.flush} disabled={!canSubmit} />
      </Stack>
      <SubmissionDialog teamDraft={teamDraft} disabled={!canSubmit} />
    </LearnerPanel>
  )
}
