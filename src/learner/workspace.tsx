import { useCallback, useRef, useState, type ReactNode } from 'react'
import {
  ActionIcon, Alert, Avatar, Badge, Button, Group, Loader, Modal, Paper, Stack, Tabs, Text, Textarea, TextInput, Tooltip,
} from '@mantine/core'
import { usePresenceRoom, useQuery, useRecordContext } from 'deepspace'
import {
  ArrowDown, ArrowUp, BookOpen, ClipboardCheck, Clock3, CloudCheck, FileText, GraduationCap, Plus,
  Presentation, Send, Shapes, Trash2, Users,
} from 'lucide-react'
import { call } from '../client'
import { DraftExport, MaterialsPanel, ReminderPreference } from '../providers/controls'
import type { DraftProgress, Slide as SlideData, Submission, Workspace } from '../shared'
import { PlanningBoard } from './board'
import { DeckViewer, PresentDeck, Slide } from './deck'
import { useSlideEdits } from './draft-save'
import { SpeakerNoteBinding, useCollaborativeText, type NoteState } from './notes'
import './workspace.css'

type View = 'workspace' | 'slides' | 'board'
type Draft = { order: string[]; progress: DraftProgress }
type Feedback = { submissionId: string; text: string; publishedAt: string }
type LearnerWorkspaceProps = {
  workspace: Workspace
  user: { id: string; name: string }
  view?: View
  onViewChange?: (view: View) => void
  questions?: ReactNode
}

const progressLabels: Record<DraftProgress, string> = {
  planning: 'Planning',
  drafting: 'Draft in progress',
  submitted: 'Submitted for review',
  revising: 'Revision in progress',
}

function localDate(timestamp: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(timestamp))
}

function message(error: unknown) {
  return error instanceof Error ? error.message : 'Please try again.'
}

function readPendingRequest(key: string) {
  try {
    return window.sessionStorage.getItem(key)
  } catch {
    return null
  }
}

function writePendingRequest(key: string, id: string | null) {
  try {
    if (id) window.sessionStorage.setItem(key, id)
    else window.sessionStorage.removeItem(key)
  } catch {
    // The in-memory request id still handles retries when session storage is unavailable.
  }
}

function PanelHeading({ title, icon }: { title: string; icon: ReactNode }) {
  return (
    <Group justify="space-between" gap="xs" mb="sm" wrap="nowrap">
      <Text component="h2" size="lg" fw={750}>{title}</Text>
      <span className="rr-learner-section-icon">{icon}</span>
    </Group>
  )
}

function TeamPresence({ roomId, user }: { roomId: string; user: LearnerWorkspaceProps['user'] }) {
  const { peers, connected } = usePresenceRoom(roomId)
  const members = [{ userId: user.id, userName: user.name }, ...peers]
  return (
    <Group gap="xs" aria-label="Team presence">
      <Avatar.Group spacing="sm">
        {members.slice(0, 6).map(({ userId, userName }) => (
          <Tooltip key={userId} label={userId === user.id ? userName + ' (you)' : userName}>
            <Avatar size={29} color="violet" name={userName} className="rr-learner-presence-avatar" />
          </Tooltip>
        ))}
      </Avatar.Group>
      <Text size="sm" c="dimmed" aria-live="polite">
        {connected ? members.length + ' in the room' : 'Connecting to teammates…'}
      </Text>
    </Group>
  )
}

export default function LearnerWorkspace({
  workspace, user, view, onViewChange, questions,
}: LearnerWorkspaceProps) {
  const { assignment, team, classroom, scopeId } = workspace
  const room = { assignmentId: assignment.id, teamId: team.id }
  const [localView, setLocalView] = useState<View>('workspace')
  const activeView = view ?? localView
  const changeView = onViewChange ?? setLocalView
  const { ready } = useRecordContext()
  const drafts = useQuery<Draft>('drafts')
  const slideRows = useQuery<Omit<SlideData, 'id' | 'speakerNotes'>>('slides')
  const submissionRows = useQuery<Omit<Submission, 'id'>>('submissions')
  const feedbackRows = useQuery<Feedback>('feedback')
  const draft = drafts.records.find((record) => record.recordId === 'draft')?.data
  const teamNotes = useCollaborativeText('drafts', 'draft', 'teamNotes')
  const { preview, saving, error: saveError, edit, flush } = useSlideEdits(assignment.id, team.id)

  const [selected, setSelected] = useState<string>()
  const [speakerNotes, setSpeakerNotes] = useState<Record<string, NoteState>>({})
  const editedTeamNotes = useRef(false)
  const editedSpeakerNotes = useRef(new Set<string>())
  const [operation, setOperation] = useState<'add' | 'remove' | 'order' | 'progress' | null>(null)
  const [error, setError] = useState<string>()
  const [notice, setNotice] = useState<string>()
  const [presentation, setPresentation] = useState<SlideData[] | null>(null)
  const [submitOpen, setSubmitOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string>()
  const [removeOpen, setRemoveOpen] = useState(false)
  const noteProgress = useRef<{ key: string; completion: Promise<void> } | null>(null)
  const submitLock = useRef(false)
  const requestId = useRef<string | null>(null)

  const ordered = draft?.order ?? []
  const indexedSlides = new Map(slideRows.records.map((record) => [record.recordId, record.data]))
  const slides = ordered.flatMap((id) => {
    const row = indexedSlides.get(id)
    if (!row) return []
    return [{ ...row, ...preview[id], id, speakerNotes: speakerNotes[id]?.text }]
  })
  const active = slides.find((slide) => slide.id === selected) ?? slides[0]
  const activeNote = active ? speakerNotes[active.id] : undefined
  const position = slides.findIndex((slide) => slide.id === active?.id)
  const submissions = submissionRows.records.map((record) => ({ ...record.data, id: record.recordId })).sort((a, b) => b.version - a.version)
  const newest = submissions[0]
  const newestFeedback = submissions
    .map((submission) => ({ submission, feedback: feedbackRows.records.find((row) => row.data.submissionId === submission.id)?.data }))
    .find((item) => item.feedback)
  const editing = ready && workspace.role === 'learner' && !operation && !submitting
  const notesReady = teamNotes.synced && slides.every(({ id }) => speakerNotes[id]?.synced === true)

  const reportSpeakerNote = useCallback((id: string, note: NoteState | null) => {
    setSpeakerNotes((current) => {
      if (!note) {
        if (!current[id]) return current
        const next = { ...current }
        delete next[id]
        return next
      }
      return { ...current, [id]: note }
    })
  }, [])

  async function updateStructure(
    kind: NonNullable<typeof operation>,
    operationFn: () => Promise<unknown>,
  ) {
    if (!editing) return
    setError(undefined)
    setOperation(kind)
    try {
      await flush()
      await operationFn()
    } catch (failure) {
      setError(message(failure))
    } finally {
      setOperation(null)
    }
  }

  function openSlides() {
    changeView('slides')
    if (draft?.progress === 'planning') {
      void updateStructure('progress', () => call('draft-progress', { ...room, progress: 'drafting' }))
    }
  }

  function addSlide() {
    void updateStructure('add', async () => {
      const slide = await call<SlideData>('draft-slide-add', room)
      setSelected(slide.id)
    })
  }

  function removeSlide() {
    if (!active || slides.length < 2) return
    const id = active.id
    void updateStructure('remove', async () => {
      await call('draft-slide-remove', { ...room, slideId: id })
      editedSpeakerNotes.current.delete(id)
      setRemoveOpen(false)
    })
  }

  function moveSlide(step: number) {
    const id = active?.id
    const target = position + step
    if (!id || target < 0 || target >= slides.length) return
    const order = slides.map((slide) => slide.id)
    order.splice(position, 1)
    order.splice(target, 0, id)
    void updateStructure('order', () => call('draft-order', { ...room, order }))
  }

  function updateNotesProgress(speaker: boolean) {
    const previous = draft?.progress
    const fromSubmissionId = previous === 'submitted' ? newest?.id : undefined
    const key = fromSubmissionId ?? (previous === 'planning' && speaker ? 'initial-draft' : undefined)
    if (!key || noteProgress.current?.key === key) return

    const completion = call('draft-progress', {
      ...room,
      progress: fromSubmissionId ? 'revising' : 'drafting',
      ...(fromSubmissionId ? { fromSubmissionId } : {}),
    }).then(() => undefined).catch((failure) => {
      if (noteProgress.current?.key === key) noteProgress.current = null
      setError(message(failure))
    })
    noteProgress.current = { key, completion }
  }

  async function submit() {
    if (submitLock.current || !editing || !notesReady || !slides.length) return
    submitLock.current = true
    setSubmitting(true)
    setSubmitError(undefined)
    const key = 'revision-room:pending-submission:' + scopeId + ':' + user.id
    try {
      await flush()
      await noteProgress.current?.completion
      const id = requestId.current ?? readPendingRequest(key) ?? crypto.randomUUID()
      requestId.current = id
      writePendingRequest(key, id)
      const expectedSpeakerNotes = Object.fromEntries(slides.flatMap((slide) => {
        const state = speakerNotes[slide.id]
        return state?.synced && editedSpeakerNotes.current.has(slide.id) ? [[slide.id, state.text]] : []
      }))
      const submission = await call<Submission>('submit', {
        ...room,
        requestId: id,
        expectedNotes: {
          ...(editedTeamNotes.current ? { teamNotes: teamNotes.text } : {}),
          speakerNotes: expectedSpeakerNotes,
        },
      })
      requestId.current = null
      writePendingRequest(key, null)
      editedTeamNotes.current = false
      editedSpeakerNotes.current.clear()
      setSubmitOpen(false)
      setNotice('Version ' + submission.version + ' was submitted for review.')
    } catch (failure) {
      setSubmitError(message(failure))
    } finally {
      submitLock.current = false
      setSubmitting(false)
    }
  }

  const title = activeView === 'slides' ? 'Team slides' : activeView === 'board' ? 'Planning board' : 'Learning room'
  const description = activeView !== 'workspace' ? assignment.title : classroom.title + ' · ' + team.name

  return (
    <Stack className="rr-learner-workspace" gap="md">
      <Group justify="space-between" align="flex-start" gap="md">
        <div>
          <Text component="h1" className="rr-learner-title" fw={790}>{title}</Text>
          <Text c="dimmed" size="sm">{description}</Text>
        </div>
        <TeamPresence roomId={scopeId} user={user} />
      </Group>
      {!onViewChange && <Tabs value={activeView} onChange={(tab) => {
        if (tab === 'slides') openSlides()
        else if (tab === 'board' || tab === 'workspace') changeView(tab)
      }}>
        <Tabs.List>
          <Tabs.Tab value="workspace" leftSection={<GraduationCap size={16} />}>Learning room</Tabs.Tab>
          <Tabs.Tab value="slides" leftSection={<Presentation size={16} />}>Team slides</Tabs.Tab>
          <Tabs.Tab value="board" leftSection={<Shapes size={16} />}>Planning board</Tabs.Tab>
        </Tabs.List>
      </Tabs>}

      {notice && <Alert color="teal" withCloseButton onClose={() => setNotice(undefined)}>{notice}</Alert>}
      {error && <Alert color="red" title="Could not update the draft" withCloseButton onClose={() => setError(undefined)}>{error}</Alert>}
      {saveError && (
        <Alert color="red" title="Changes are waiting to be saved">
          <Group justify="space-between">
            <Text size="sm">{saveError}</Text>
            <Button size="xs" variant="default" disabled={!editing} onClick={() => { void flush().catch(() => undefined) }}>Retry save</Button>
          </Group>
        </Alert>
      )}
      {(drafts.status === 'error' || slideRows.status === 'error') && <Alert color="red" title="Draft unavailable">Reconnect or reload to open your shared draft.</Alert>}

      {activeView === 'workspace' && (
        <div className="rr-learner-layout">
          <section className="learner-hero rr-learner-hero">
            <div className="learner-hero-copy">
              <span className="rr-learner-kicker"><GraduationCap size={17} /> {assignment.subject}</span>
              <h2>{assignment.title}</h2>
              <p>{assignment.instructions}</p>
              <div className="learner-hero-actions">
                <Button variant="white" leftSection={<Presentation size={17} />} onClick={openSlides}>
                  {newest ? 'Revise team slides' : 'Open team slides'}
                </Button>
                <span><Users size={16} /> {team.name}</span>
              </div>
            </div>
            {slides[0] && <div className="learner-hero-preview"><Slide slide={slides[0]} /></div>}
          </section>
          <Stack>
            <Paper withBorder radius="lg" className="rr-learner-panel">
              <PanelHeading title="Team planning" icon={<BookOpen size={18} />} />
              <Stack gap="sm">
                <Textarea
                  label="Shared team notes"
                  placeholder="Add ideas, sources, or questions for your team…"
                  description={!teamNotes.synced ? 'Connecting to shared notes…' : undefined}
                  value={teamNotes.text}
                  disabled={!teamNotes.synced || submitting}
                  readOnly={!teamNotes.canWrite}
                  onChange={(event) => {
                    if (!teamNotes.canWrite || !teamNotes.synced) return
                    editedTeamNotes.current = true
                    teamNotes.edit(event.currentTarget.value)
                    updateNotesProgress(false)
                  }}
                  maxLength={100_000}
                  autosize
                  minRows={4}
                  maxRows={12}
                />
                <Group>
                  <Button variant="light" leftSection={<Shapes size={15} />} onClick={() => changeView('board')}>Open planning board</Button>
                </Group>
              </Stack>
            </Paper>
            {questions}
          </Stack>
          <Stack className="rr-learner-aside">
            <Paper withBorder radius="lg" className="rr-learner-panel">
              <PanelHeading title="Feedback and next steps" icon={<ClipboardCheck size={18} />} />
              <Stack gap="sm">
                {draft && <Badge variant="light" size="md">{progressLabels[draft.progress]}</Badge>}
                {!newest && <Text c="dimmed" size="sm">Submit your work when you’re ready for instructor feedback.</Text>}
                {newest && !newestFeedback && <Text c="dimmed" size="sm">Version {newest.version} is waiting for instructor feedback.</Text>}
                {newestFeedback?.feedback && <>
                  <Text size="sm" fw={700}>Version {newestFeedback.submission.version} feedback</Text>
                  <Text size="sm" className="rr-learner-copy">{newestFeedback.feedback.text}</Text>
                  {newest && newest.id !== newestFeedback.submission.id && <Text size="sm" c="dimmed">Version {newest.version} is awaiting review.</Text>}
                </>}
              </Stack>
            </Paper>
            <Paper withBorder radius="lg" className="rr-learner-panel">
              <PanelHeading title="Schedule" icon={<Clock3 size={18} />} />
              <Stack gap="xs">
                {assignment.sessionAt && <Text size="sm"><strong>Live session</strong><br />{localDate(assignment.sessionAt)}</Text>}
                {assignment.dueAt && <Text size="sm"><strong>Due date</strong><br />{localDate(assignment.dueAt)}</Text>}
                {!assignment.sessionAt && !assignment.dueAt && <Text size="sm" c="dimmed">The instructor has not scheduled a session or deadline.</Text>}
                <ReminderPreference classId={classroom.id} />
              </Stack>
            </Paper>
            <Paper withBorder radius="lg" className="rr-learner-panel">
              <PanelHeading title="Rubric" icon={<ClipboardCheck size={18} />} />
              <Text size="sm" className="rr-learner-copy">{assignment.rubric || 'The instructor has not added a rubric.'}</Text>
            </Paper>
            <Paper withBorder radius="lg" className="rr-learner-panel">
              <PanelHeading title="Teaching materials" icon={<FileText size={18} />} />
              <MaterialsPanel assignmentId={assignment.id} teamId={team.id} />
            </Paper>
          </Stack>
        </div>
      )}

      {activeView === 'slides' && (
        <div className="rr-learner-deck-layout">
          {drafts.status === 'loading' || slideRows.status === 'loading' ? (
            <Group p="lg"><Loader size="sm" /><Text size="sm" c="dimmed">Loading your team deck…</Text></Group>
          ) : (
            <DeckViewer
              slides={slides}
              activeId={active?.id}
              onSelect={setSelected}
              onPresent={() => setPresentation(slides)}
              headerActions={
                <Button size="xs" variant="light" leftSection={<Plus size={15} />} loading={operation === 'add'} disabled={!editing || slides.length >= 40} onClick={addSlide}>Add slide</Button>
              }
              status={<><CloudCheck size={16} /><span>{!ready ? 'Connecting to team draft…' : saveError ? 'Draft has unsaved changes' : saving || Object.keys(preview).length ? 'Saving your changes…' : 'Saved to the team draft'}</span></>}
              footerActions={<>
                <ActionIcon variant="subtle" aria-label="Move slide up" disabled={!editing || position <= 0} onClick={() => moveSlide(-1)}><ArrowUp size={17} /></ActionIcon>
                <ActionIcon variant="subtle" aria-label="Move slide down" disabled={!editing || position < 0 || position >= slides.length - 1} onClick={() => moveSlide(1)}><ArrowDown size={17} /></ActionIcon>
                <ActionIcon variant="subtle" color="red" aria-label="Remove slide" disabled={!editing || slides.length < 2} onClick={() => setRemoveOpen(true)}><Trash2 size={17} /></ActionIcon>
              </>}
            >
              {active && <>
                <TextInput label="Slide title" value={active.title} disabled={!editing} maxLength={64} onChange={(event) => edit(active.id, 'title', event.currentTarget.value)} />
                <Textarea label="Main points" value={active.body} disabled={!editing} maxLength={220} minRows={2} autosize onChange={(event) => edit(active.id, 'body', event.currentTarget.value)} />
                <Textarea
                  label="Speaker notes"
                  placeholder="Add what you’ll say when you present this slide."
                  value={activeNote?.text ?? ''}
                  disabled={!editing || !activeNote?.synced}
                  readOnly={!activeNote?.canWrite}
                  description={!activeNote?.synced ? 'Connecting to shared notes…' : undefined}
                  onChange={(event) => {
                    if (!activeNote?.canWrite) return
                    editedSpeakerNotes.current.add(active.id)
                    activeNote.edit(event.currentTarget.value)
                    updateNotesProgress(true)
                  }}
                  maxLength={12_000}
                  minRows={3}
                  maxRows={10}
                  autosize
                />
              </>}
            </DeckViewer>
          )}
          <Paper withBorder radius="lg" className="rr-learner-panel">
            <PanelHeading title="Submission" icon={<Send size={18} />} />
            <Stack>
              {draft && <Badge variant="light" color={draft.progress === 'submitted' ? 'teal' : 'violet'}>{progressLabels[draft.progress]}</Badge>}
              <Text c="dimmed" size="sm">
                {newest
                  ? 'Version ' + newest.version + ' was submitted ' + localDate(newest.submittedAt) + '. You can continue working on the shared draft.'
                  : 'Send the current deck and notes to your instructor for feedback.'}
              </Text>
              {draft?.progress === 'submitted' && (
                <Button variant="light" disabled={!editing} loading={operation === 'progress'} onClick={() => {
                  void updateStructure('progress', () => call('draft-progress', { ...room, progress: 'revising', fromSubmissionId: newest?.id }))
                }}>Start revision</Button>
              )}
              <Button leftSection={<Send size={15} />} disabled={!editing || !notesReady || !slides.length} onClick={() => { setSubmitError(undefined); setSubmitOpen(true) }}>
                Submit for review
              </Button>
              {ready && slides.length > 0 && !notesReady && <Text size="xs" c="dimmed" role="status">Connecting to shared team and speaker notes…</Text>}
              <DraftExport assignmentId={assignment.id} teamId={team.id} beforeExport={flush} disabled={!editing || !notesReady || !slides.length} />
            </Stack>
          </Paper>
        </div>
      )}

      {activeView === 'board' && <PlanningBoard roomId={scopeId} />}

      <Modal opened={presentation !== null} onClose={() => setPresentation(null)} title="Presentation preview" size="xl">
        {presentation && <PresentDeck slides={presentation} />}
      </Modal>
      <Modal opened={submitOpen} onClose={() => { if (!submitting) setSubmitOpen(false) }} closeOnClickOutside={!submitting} closeOnEscape={!submitting} title="Submit team work">
        <Stack>
          <Text size="sm" c="dimmed">Your instructor will see a saved version of these slides, speaker notes, and team notes. Your team can continue editing the draft after you submit.</Text>
          {submitError && <Alert color="red" title="Could not submit this version">{submitError}</Alert>}
          <Group justify="flex-end">
            <Button variant="default" disabled={submitting} onClick={() => setSubmitOpen(false)}>Cancel</Button>
            <Button loading={submitting} disabled={!notesReady} leftSection={<Send size={15} />} onClick={() => { void submit() }}>{submitError ? 'Retry submission' : 'Submit version'}</Button>
          </Group>
        </Stack>
      </Modal>
      <Modal opened={removeOpen} onClose={() => { if (operation !== 'remove') setRemoveOpen(false) }} closeOnClickOutside={operation !== 'remove'} title="Remove slide">
        <Stack>
          <Text size="sm" c="dimmed">Remove “{active?.title || 'Untitled slide'}” and its speaker notes from the team draft?</Text>
          {error && <Alert color="red">{error}</Alert>}
          <Group justify="flex-end">
            <Button variant="default" disabled={operation === 'remove'} onClick={() => setRemoveOpen(false)}>Cancel</Button>
            <Button color="red" loading={operation === 'remove'} onClick={removeSlide}>Remove slide</Button>
          </Group>
        </Stack>
      </Modal>
      {slides.map((slide) => (
        <SpeakerNoteBinding key={slide.id} slideId={slide.id} report={reportSpeakerNote} />
      ))}
    </Stack>
  )
}
