// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { renderApp } from '../../support/render'
import { workspace } from '../../support/workspace'
import { InstructorReview } from '@/review/feedback/InstructorReview'
import { Takeaways } from '@/review/feedback/Takeaways'
import { TeamQuestions } from '@/review/classroom/TeamQuestions'

const sdk = vi.hoisted(() => ({
  call: vi.fn(),
  status: 'ready',
  records: {} as Record<string, { recordId: string; data: object }[]>,
}))
vi.mock('deepspace', () => ({
  useQuery: (name: string) => ({ records: sdk.records[name] ?? [], status: sdk.status }),
}))
vi.mock('@/app/client', () => ({ call: sdk.call }))
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const instructor = { ...workspace, role: 'instructor' as const }
const ref = { assignmentId: workspace.assignment.id, teamId: workspace.team.id }
const date = '2026-01-10T00:00:00Z'
const versions = [2, 1].map((version) => ({
  recordId: 'v' + version,
  data: {
    version,
    submittedAt: date,
    teamNotes: version === 2 ? '' : 'Earlier draft',
    slides: [
      {
        id: 'a',
        kind: 'Claim',
        title: 'Version ' + version + ' claim',
        body: 'Content',
        speakerNotes: 'Notes',
      },
    ],
  },
}))
const review = { submissionId: 'v1', text: 'Explain sources', publishedAt: date }
beforeEach(() => {
  sdk.status = 'ready'
  sdk.records = { submissions: versions, feedback: [{ recordId: 'v1', data: review }] }
  sdk.call.mockReset().mockImplementation(async (action) => (action === 'materials.list' ? [] : null))
})

it('publishes feedback on the selected version and approves edited checklist suggestions', async () => {
  sdk.call.mockImplementation(async (action) => {
    if (action === 'materials.list') return []
    if (action === 'practice.status') return { status: 'ready', items: ['Name the source'] }
    return true
  })
  renderApp(<InstructorReview workspace={instructor} />)
  expect(screen.getByText('This version has no team notes.')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('Feedback for version'), { target: { value: '  Include dates  ' } })
  fireEvent.click(button('Publish feedback'))
  await screen.findByText('Feedback published.')
  expect(sdk.call).toHaveBeenCalledWith('feedback-publish', {
    ...ref,
    submissionId: 'v2',
    text: 'Include dates',
  })
  fireEvent.click(button(/^Version 1/))
  expect(screen.getByText('Earlier draft')).toBeTruthy()
  await screen.findByText('Draft ready for review')
  const checklist = screen.getByRole('textbox', { name: /Checklist draft/ })
  fireEvent.change(checklist, { target: { value: 'x'.repeat(501) } })
  fireEvent.click(button('Approve and share'))
  await screen.findByText(/Use up to 20 steps/)
  expect(sdk.call.mock.calls.some(([action]) => action === 'checklist-approve')).toBe(false)
  fireEvent.click(button('Use generated draft'))
  expect((checklist as HTMLTextAreaElement).value).toBe('Name the source')
  fireEvent.change(checklist, { target: { value: '  Date the source\n\nExplain its relevance ' } })
  fireEvent.click(button('Approve and share'))
  await screen.findByText('Checklist shared with the team.')
  expect(sdk.call).toHaveBeenCalledWith('checklist-approve', {
    ...ref,
    submissionId: 'v1',
    checklist: ['Date the source', 'Explain its relevance'],
  })
})

it('shows only reviewed submissions and only approved checklist items to learners', () => {
  const view = renderApp(<Takeaways workspace={workspace} />)
  expect(screen.getAllByRole('option').map((item) => item.textContent)).toEqual(['Version 1'])
  expect(screen.getByText(/approved checklist will appear/)).toBeTruthy()
  sdk.records.feedback.push({
    recordId: 'v2',
    data: { ...review, submissionId: 'v2', checklistApprovedAt: date, checklist: ['Read the source'] },
  })
  view.rerender(<Takeaways workspace={workspace} />)
  fireEvent.change(screen.getByLabelText('Reviewed version'), { target: { value: 'v2' } })
  expect(screen.getByRole('listitem').textContent).toBe('Read the source')
  fireEvent.click(button('Present preview'))
  expect(within(screen.getByRole('dialog')).getByText('Version 2 claim')).toBeTruthy()
})

it('preserves a failed question and clears it after a successful retry', async () => {
  sdk.call.mockRejectedValueOnce(new Error('Offline')).mockResolvedValueOnce({ questionId: 'q' })
  renderApp(<TeamQuestions workspace={workspace} />)
  const field = screen.getByRole('textbox', { name: /Ask the instructor/ }) as HTMLTextAreaElement
  fireEvent.change(field, { target: { value: 'Which source?' } })
  fireEvent.click(button('Send question'))
  await screen.findByText('Offline')
  expect(field.value).toBe('Which source?')
  fireEvent.click(button('Send question'))
  await screen.findByDisplayValue('')
  expect(sdk.call).toHaveBeenLastCalledWith('question-ask', { ...ref, text: 'Which source?' })
})

it('lets the instructor revise an existing answer', async () => {
  sdk.records.questions = [
    {
      recordId: 'q',
      data: { author: 'Lee', askedAt: date, text: 'Which source?', reply: 'The journal', answeredAt: date },
    },
  ]
  renderApp(<TeamQuestions workspace={instructor} />)
  fireEvent.click(button('Edit reply'))
  fireEvent.change(screen.getByLabelText('Reply to learner'), { target: { value: '  Week two  ' } })
  fireEvent.click(button('Reply'))
  await screen.findByRole('button', { name: 'Edit reply' })
  expect(sdk.call).toHaveBeenCalledWith('question-answer', { ...ref, questionId: 'q', reply: 'Week two' })
})

it('explains empty, loading, and failed review states', () => {
  sdk.records = {}
  const view = renderApp(<Takeaways workspace={workspace} />)
  expect(screen.getByText('Your reviewed deck')).toBeTruthy()
  sdk.status = 'loading'
  view.rerender(<Takeaways workspace={workspace} />)
  expect(screen.getByText('Loading reviewed versions…')).toBeTruthy()
  sdk.status = 'error'
  view.rerender(<Takeaways workspace={workspace} />)
  expect(screen.getByRole('alert').textContent).toContain('Takeaways could not load')
  view.rerender(<InstructorReview workspace={workspace} />)
  expect(screen.getByRole('alert').textContent).toContain('Only the class instructor')
})
