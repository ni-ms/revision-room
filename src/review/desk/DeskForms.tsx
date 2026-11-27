import { Button, Modal, NativeSelect, SimpleGrid, Stack, Text, Textarea, TextInput } from '@mantine/core'
import type { FormEvent, ReactNode } from 'react'
import { call } from '../../app/client'
import type { Assignment, Classroom } from '../../shared'
import { templateOptions } from './DeskSections'
import { FormError, formText, useRequest } from '../ui'

const dialogTitles = { class: 'New class', team: 'New team', assignment: 'New assignment', edit: 'Edit assignment' }
export type DeskDialogKind = keyof typeof dialogTitles

type DialogResult = { classroom?: Classroom; assignment?: Assignment }

export function DeskDialog({ kind, classroom, assignment, onClose, onSaved }: {
  kind: DeskDialogKind | null
  classroom?: Classroom
  assignment?: Assignment
  onClose: () => void
  onSaved: (result?: DialogResult) => Promise<void>
}) {
  return <Modal opened={kind !== null} onClose={onClose} title={kind && dialogTitles[kind]} centered size="lg">
    {kind === 'class' && <ClassForm onSaved={onSaved} />}
    {kind === 'team' && classroom && <TeamForm classId={classroom.id} onSaved={onSaved} />}
    {kind === 'assignment' && classroom && <AssignmentForm classId={classroom.id} onSaved={onSaved} />}
    {kind === 'edit' && classroom && assignment && <AssignmentForm classId={classroom.id} assignment={assignment} onSaved={onSaved} />}
  </Modal>
}

function DeskForm({ children, label, save }: { children: ReactNode; label: string; save: (values: FormData) => Promise<void> }) {
  const request = useRequest()
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    void request.run(() => save(values))
  }
  return <form onSubmit={submit}>
    <Stack gap="sm">
      {children}
      <FormError error={request.error} />
      <Button type="submit" loading={request.pending} className="review-form-button">{label}</Button>
    </Stack>
  </form>
}

function ClassForm({ onSaved }: { onSaved: (result: DialogResult) => Promise<void> }) {
  async function save(values: FormData) {
    const classroom = await call<Classroom>('class-create', { title: formText(values, 'title'), description: formText(values, 'description') })
    await onSaved({ classroom })
  }
  return <DeskForm label="Create class" save={save}>
    <TextInput name="title" label="Class name" placeholder="Environmental science, section B" maxLength={140} required />
    <Textarea name="description" label="Description" maxLength={3000} minRows={2} autosize />
  </DeskForm>
}

function TeamForm({ classId, onSaved }: { classId: string; onSaved: () => Promise<void> }) {
  async function save(values: FormData) {
    await call('team-create', { classId, name: formText(values, 'name') })
    await onSaved()
  }
  return <DeskForm label="Create team" save={save}>
    <TextInput name="name" label="Team name" placeholder="Team Indigo" maxLength={80} required />
  </DeskForm>
}

function localDateTime(value: string | null | undefined) {
  if (!value) return ''
  const date = new Date(value)
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function optionalDate(form: FormData, field: string) {
  const date = formText(form, field)
  return date ? new Date(date).toISOString() : null
}

function AssignmentForm({ classId, assignment, onSaved }: { classId: string; assignment?: Assignment; onSaved: (result: DialogResult) => Promise<void> }) {
  async function save(form: FormData) {
    const values = {
      classId,
      title: formText(form, 'title'),
      subject: formText(form, 'subject'),
      instructions: formText(form, 'instructions'),
      rubric: formText(form, 'rubric'),
      dueAt: optionalDate(form, 'dueAt'),
      sessionAt: optionalDate(form, 'sessionAt'),
    }
    const saved = assignment
      ? await call<Assignment>('assignment-update', { ...values, assignmentId: assignment.id })
      : await call<Assignment>('assignment-create', { ...values, template: formText(form, 'template') })
    await onSaved({ assignment: saved })
  }
  return <DeskForm label={assignment ? 'Save changes' : 'Publish assignment'} save={save}>
    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
      <TextInput name="title" label="Title" defaultValue={assignment?.title} maxLength={140} required />
      <TextInput name="subject" label="Subject" defaultValue={assignment?.subject} maxLength={100} required />
    </SimpleGrid>
    <Textarea name="instructions" label="Instructions" defaultValue={assignment?.instructions} maxLength={8000} minRows={3} autosize required />
    <Textarea name="rubric" label="Rubric" description="Optional criteria learners can check before submitting." defaultValue={assignment?.rubric} maxLength={5000} minRows={2} autosize />
    <NativeSelect name="template" label="Deliverable template" data={templateOptions} defaultValue={assignment?.template ?? 'research'} disabled={Boolean(assignment)} />
    <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
      <TextInput name="dueAt" label="Deadline" type="datetime-local" defaultValue={localDateTime(assignment?.dueAt)} />
      <TextInput name="sessionAt" label="Live session" type="datetime-local" defaultValue={localDateTime(assignment?.sessionAt)} />
    </SimpleGrid>
    <Text c="dimmed" size="xs">Scheduled times use your local time zone.</Text>
  </DeskForm>
}
