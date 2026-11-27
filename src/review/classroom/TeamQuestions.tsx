import { Button, Stack, Text, Textarea } from '@mantine/core'
import { useQuery } from 'deepspace'
import { MessageSquare, Send } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { call } from '../../app/client'
import type { Workspace } from '../../shared'
import { dateTime, FormError, formText, Panel, useRequest } from '../ui'

type Question = {
  text: string
  author: string
  askedAt: string
  reply: string
  answeredAt: string | null
}

export function TeamQuestions({ workspace }: { workspace: Workspace }) {
  const { records, status, error } = useQuery<Question>('questions', { orderBy: 'askedAt', orderDir: 'desc' })
  const ref = { assignmentId: workspace.assignment.id, teamId: workspace.team.id }
  const isInstructor = workspace.role === 'instructor'
  const request = useRequest()
  const [question, setQuestion] = useState('')

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const result = await request.run(() => call<{ questionId: string }>('question-ask', { ...ref, text: question }))
    if (result) setQuestion('')
  }

  return <Panel title="Private assignment Q&A" icon={MessageSquare}>
    <Text size="sm" c="dimmed" mb="sm">Visible to {workspace.team.name} and the class instructor.</Text>
    {status === 'loading' && <Text size="sm" c="dimmed">Loading questions…</Text>}
    {status === 'error' && <FormError error={error ?? 'Questions are unavailable. Reload this workspace and try again.'} />}
    {status === 'ready' && records.length === 0 && <p className="empty-copy">{isInstructor ? 'Team questions will appear here.' : 'Your team has not asked a question yet.'}</p>}
    {records.map(({ recordId, data }) => <article className="question-thread" key={recordId}>
      <small>{data.author} · {dateTime(data.askedAt)}</small>
      <p>{data.text}</p>
      {data.reply && <div className="thread-reply">
        <small>Instructor{data.answeredAt && ` · ${dateTime(data.answeredAt)}`}</small><p>{data.reply}</p>
      </div>}
      {isInstructor && <QuestionReply key={`${recordId}:${data.answeredAt ?? ''}`} reply={data.reply} onReply={(reply) =>
        call('question-answer', { ...ref, questionId: recordId, reply })} />}
    </article>)}
    {!isInstructor && <form className="recap-form" onSubmit={ask}>
      <Textarea label="Ask the instructor" placeholder="What would help your team move forward?" required maxLength={1800} value={question} onChange={(event) => setQuestion(event.currentTarget.value)} autosize minRows={2} />
      <FormError error={request.error} />
      <Button size="xs" leftSection={<Send size={14} />} loading={request.pending} disabled={!question.trim() || status !== 'ready'} type="submit">Send question</Button>
    </form>}
  </Panel>
}

function QuestionReply({ reply, onReply }: { reply: string, onReply: (text: string) => Promise<unknown> }) {
  const request = useRequest()
  const [editing, setEditing] = useState(!reply)
  if (!editing) return <Button variant="subtle" size="compact-xs" onClick={() => setEditing(true)}>Edit reply</Button>
  return <Stack gap="xs">
    <form className="reply-form" onSubmit={async (event) => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      const saved = await request.run(async () => {
        await onReply(formText(form, 'reply'))
        return true
      })
      if (saved) setEditing(false)
    }}>
      <Textarea name="reply" aria-label="Reply to learner" placeholder="Write a reply" defaultValue={reply} maxLength={3000} required minRows={1} autosize />
      <Button type="submit" size="xs" variant="light" loading={request.pending}>Reply</Button>
    </form>
    <FormError error={request.error} />
  </Stack>
}
