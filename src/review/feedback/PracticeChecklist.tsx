import type { Feedback, SubmissionRef } from '../../shared'
import { errorMessage } from '../../lib/error-message'
import { Button, Group, Stack, Text, Textarea } from '@mantine/core'
import { ClipboardCheck, Sparkles } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { call } from '../../app/client'
import { pollReviewData } from '../poll'
import { FormError, Panel, useRequest } from '../ui'

type PracticeJob = { status: 'queued' | 'running' | 'ready' | 'failed'; items: string[]; error?: string }
const jobLabel: Record<PracticeJob['status'], string> = {
  queued: 'Checklist draft queued', running: 'Drafting practice steps…', ready: 'Draft ready for review', failed: 'Checklist generation failed',
}

export function PracticeChecklist({ refIds, feedback }: { refIds: SubmissionRef; feedback: Feedback }) {
  const { job, error, refresh } = usePracticeJob(refIds, feedback.publishedAt)
  const approved = Boolean(feedback.checklistApprovedAt)
  const published = feedback.checklist?.join('\n') ?? ''
  const generated = job?.status === 'ready' ? job.items.join('\n') : undefined

  return <Panel title="Practice checklist" icon={ClipboardCheck}>
    <Stack gap="sm">
      <ChecklistGeneration refIds={refIds} job={job} statusError={error} refresh={refresh} />
      <ChecklistApproval refIds={refIds} approved={approved} published={published} generated={generated} />
    </Stack>
  </Panel>
}

function usePracticeJob({ assignmentId, teamId, submissionId }: SubmissionRef, publishedAt: string) {
  const [job, setJob] = useState<PracticeJob | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)
  useEffect(() => pollReviewData({
    load: () => call<PracticeJob | null>('practice.status', { assignmentId, teamId, submissionId }),
    receive: (status) => {
      setJob(status)
      setError(null)
      return jobPending(status) ? 2500 : undefined
    },
    onError: (error) => {
      setError(errorMessage(error, 'Checklist status is unavailable.'))
      return undefined
    },
  }), [assignmentId, teamId, submissionId, publishedAt, revision])
  return { job, error, refresh: () => setRevision((current) => current + 1) }
}

function jobPending(job: PracticeJob | null) {
  return job?.status === 'queued' || job?.status === 'running'
}

function ChecklistGeneration({ refIds, job, statusError, refresh }: {
  refIds: SubmissionRef
  job: PracticeJob | null
  statusError: string | null
  refresh: () => void
}) {
  const request = useRequest()
  function generate() {
    void request.run(async () => {
      await call('practice.request', refIds)
      refresh()
    })
  }
  return <Stack gap="xs">
    <Group gap="xs">
      <Button variant="light" size="xs" leftSection={<Sparkles size={14} />} loading={request.pending || jobPending(job)}
        disabled={job?.status === 'ready'} onClick={generate}>{job?.status === 'failed' ? 'Retry checklist draft' : 'Generate checklist draft'}</Button>
      {statusError && <Button size="xs" variant="subtle" onClick={refresh}>Refresh job status</Button>}
    </Group>
    {job && <Text size="sm" role="status">{jobLabel[job.status]}</Text>}
    <FormError error={request.error ?? job?.error ?? statusError} />
  </Stack>
}

function ChecklistApproval({ refIds, approved, published, generated }: {
  refIds: SubmissionRef
  approved: boolean
  published: string
  generated?: string
}) {
  const [edited, setEdited] = useState<string>()
  const [saved, setSaved] = useState(false)
  const request = useRequest()
  const fallback = approved ? published : generated ?? ''
  const value = edited ?? fallback

  function change(text: string) {
    setEdited(text)
    setSaved(false)
  }

  function approve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaved(false)
    void request.run(async () => {
      const checklist = validateChecklist(value)
      await call('checklist-approve', { ...refIds, checklist })
      setSaved(true)
    })
  }

  return <form className="recap-form" onSubmit={approve}>
    <Textarea label={approved ? 'Approved checklist' : 'Checklist draft'} description="Use one action per line. The team sees it after approval."
      value={value} onChange={(event) => change(event.currentTarget.value)} autosize minRows={3} maxRows={12} maxLength={10020} />
    <FormError error={request.error} />
    {saved && <Text c="teal.9" size="sm" role="status">Checklist shared with the team.</Text>}
    <Group gap="xs">
      <Button type="submit" size="xs" loading={request.pending} disabled={!value.trim()}>{approved ? 'Update approved checklist' : 'Approve and share'}</Button>
      {generated && value !== generated && <Button variant="subtle" size="xs" onClick={() => change(generated)}>Use generated draft</Button>}
    </Group>
  </form>
}

function validateChecklist(value: string) {
  const items = value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  if (items.length > 20 || items.some((line) => line.length > 500)) throw new Error('Use up to 20 steps, with 500 characters per step.')
  return items
}
