import { useState } from 'react'
import { ActionIcon, Alert, Button, Group, Loader, Modal, NativeSelect, Stack, Text, Textarea, TextInput } from '@mantine/core'
import { ArrowDown, ArrowUp, CloudCheck, Plus, Trash2 } from 'lucide-react'
import type { Slide } from '../../shared'
import { slideKinds } from '../../lib/slide-templates'
import { DeckViewer, PresentDeck } from './deck'
import { SubmissionPanel } from './submission-panel'
import type { TeamDraft } from '../draft/team-draft'

function DraftSaveStatus({ records, edits }: Pick<TeamDraft, 'records' | 'edits'>) {
  let status = 'Saved to the team draft'
  if (edits.saving || Object.keys(edits.preview).length) status = 'Saving your changes…'
  if (edits.error) status = 'Draft has unsaved changes'
  if (!records.ready) status = 'Connecting to team draft…'
  return <><CloudCheck size={16} /><span>{status}</span></>
}

function SlideFields({ teamDraft, active }: { teamDraft: TeamDraft; active: Slide }) {
  const { notes, edits, editing } = teamDraft
  const speaker = notes.speakers[active.id]
  return <>
    <NativeSelect label="Slide type" value={active.kind} disabled={!editing}
      data={[...new Set([...slideKinds, active.kind])].map(value => ({ value, label: value === 'content' ? 'Content' : value }))}
      onChange={event => edits.edit(active.id, 'kind', event.currentTarget.value)} />
    <TextInput label="Slide title" value={active.title} disabled={!editing} maxLength={64} onChange={(event) => edits.edit(active.id, 'title', event.currentTarget.value)} />
    <Textarea label="Main points" value={active.body} disabled={!editing} maxLength={220} minRows={2} autosize onChange={(event) => edits.edit(active.id, 'body', event.currentTarget.value)} />
    <Textarea
      label="Speaker notes"
      placeholder="Add what you’ll say when you present this slide."
      value={speaker?.text ?? ''}
      disabled={!editing || !speaker?.synced}
      readOnly={!speaker?.canWrite}
      description={!speaker?.synced ? 'Connecting to shared notes…' : undefined}
      onChange={(event) => notes.editSpeaker(active.id, event.currentTarget.value)}
      maxLength={12_000}
      minRows={3}
      maxRows={10}
      autosize
    />
  </>
}

function SlideOrder({ teamDraft, onRemove }: { teamDraft: TeamDraft; onRemove: () => void }) {
  const { editing, moveSlide, slides, position } = teamDraft
  return <>
    <ActionIcon variant="subtle" aria-label="Move slide up" disabled={!editing || position <= 0} onClick={() => moveSlide(-1)}><ArrowUp size={17} /></ActionIcon>
    <ActionIcon variant="subtle" aria-label="Move slide down" disabled={!editing || position < 0 || position >= slides.length - 1} onClick={() => moveSlide(1)}><ArrowDown size={17} /></ActionIcon>
    <ActionIcon variant="subtle" color="red" aria-label="Remove slide" disabled={!editing || slides.length < 2} onClick={onRemove}><Trash2 size={17} /></ActionIcon>
  </>
}

function RemoveSlideDialog({ opened, close, teamDraft }: { opened: boolean; close: () => void; teamDraft: TeamDraft }) {
  const removing = teamDraft.structure.operation === 'remove'
  function dismiss() {
    if (!removing) close()
  }
  async function remove() {
    if (await teamDraft.removeSlide()) close()
  }
  return (
    <Modal opened={opened} onClose={dismiss} closeOnClickOutside={!removing} closeOnEscape={!removing} title="Remove slide">
      <Stack>
        <Text size="sm" c="dimmed">Remove “{teamDraft.active?.title || 'Untitled slide'}” and its speaker notes from the team draft?</Text>
        {teamDraft.error && <Alert color="red">{teamDraft.error}</Alert>}
        <Group justify="flex-end">
          <Button variant="default" disabled={removing} onClick={dismiss}>Cancel</Button>
          <Button color="red" loading={removing} onClick={() => { void remove() }}>Remove slide</Button>
        </Group>
      </Stack>
    </Modal>
  )
}

export function SlidesWorkspace({ teamDraft }: { teamDraft: TeamDraft }) {
  const { records, editing, structure, slides, active, edits } = teamDraft
  const [presentation, setPresentation] = useState<Slide[] | null>(null)
  const [removeOpen, setRemoveOpen] = useState(false)
  return (
    <div className="rr-learner-deck-layout">
      {records.loading ? (
        <Group p="lg"><Loader size="sm" /><Text size="sm" c="dimmed">Loading your team deck…</Text></Group>
      ) : (
        <DeckViewer
          slides={slides}
          activeId={active?.id}
          onSelect={teamDraft.selectSlide}
          onPresent={() => setPresentation(slides)}
          headerActions={
            <Button size="xs" variant="light" leftSection={<Plus size={15} />} loading={structure.operation === 'add'} disabled={!editing || slides.length >= 40} onClick={() => { void teamDraft.addSlide() }}>Add slide</Button>
          }
          status={<DraftSaveStatus records={records} edits={edits} />}
          footerActions={<SlideOrder teamDraft={teamDraft} onRemove={() => setRemoveOpen(true)} />}
        >
          {active && <SlideFields teamDraft={teamDraft} active={active} />}
        </DeckViewer>
      )}
      <SubmissionPanel teamDraft={teamDraft} />
      <Modal opened={presentation !== null} onClose={() => setPresentation(null)} title="Presentation preview" size="xl">
        {presentation && <PresentDeck slides={presentation} />}
      </Modal>
      <RemoveSlideDialog opened={removeOpen} close={() => setRemoveOpen(false)} teamDraft={teamDraft} />
    </div>
  )
}
