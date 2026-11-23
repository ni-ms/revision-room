import { seedSlides } from '../learner/templates'
import type { DraftProgress, TemplateId } from '../shared'
import { RequestError } from './domain'
import type { Draft, DraftCommand, RecordStore } from './room-operations'
import { readSnapshot, submitSnapshot } from './submission-snapshot'

function editProgress(progress: DraftProgress): DraftProgress {
  if (progress === 'submitted') return 'revising'
  return progress === 'planning' ? 'drafting' : progress
}

function requireSlide(draft: Draft, id: string) {
  if (!draft.order.includes(id)) throw new RequestError('This slide is no longer in the deck.', 409)
}

async function initializeDraft(store: RecordStore, template: TemplateId) {
  const slides = seedSlides(template)
  const order = slides.map((_, index) => `seed-${index + 1}`)
  for (const [index, { title, body, kind }] of slides.entries()) {
    await store.create('slides', order[index], { title, body, kind })
  }
  await store.create('drafts', 'draft', { order, progress: 'planning' })
  return true
}

async function saveSlide(store: RecordStore, draft: Draft, input: { slideId: string; title?: string; body?: string }) {
  const { slideId, title, body } = input
  requireSlide(draft, slideId)
  const patch: { title?: string; body?: string } = {}
  if (title !== undefined) patch.title = title
  if (body !== undefined) patch.body = body
  await store.update('slides', slideId, patch)
  const progress = editProgress(draft.progress)
  if (progress !== draft.progress) await store.update('drafts', 'draft', { progress })
  return true
}

async function addSlide(store: RecordStore, draft: Draft, kind = 'content') {
  if (draft.order.length >= 40) throw new RequestError('A deck can contain up to 40 slides.', 409)
  const id = crypto.randomUUID()
  const data = { title: 'Untitled slide', body: '', kind }
  await store.create('slides', id, data)
  await store.update('drafts', 'draft', { order: [...draft.order, id], progress: editProgress(draft.progress) })
  return { id, ...data }
}

async function removeSlide(store: RecordStore, draft: Draft, slideId: string) {
  requireSlide(draft, slideId)
  if (draft.order.length <= 1) throw new RequestError('Keep at least one slide in the draft.', 409)
  await store.update('drafts', 'draft', { order: draft.order.filter((id) => id !== slideId), progress: editProgress(draft.progress) })
  await store.remove('slides', slideId)
  return true
}

async function reorderSlides(store: RecordStore, draft: Draft, order: string[]) {
  const sameLength = order.length === draft.order.length && new Set(order).size === draft.order.length
  const sameSlides = order.every((id) => draft.order.includes(id))
  if (!sameLength || !sameSlides) {
    throw new RequestError('The deck changed while you were reordering it. Review the latest slides and try again.', 409)
  }
  await store.update('drafts', 'draft', { order, progress: editProgress(draft.progress) })
  return true
}

function isLatestSubmission(sql: SqlStorage, id: string) {
  const [latest] = sql.exec<{ id: string }>(
    'SELECT _row_id AS id FROM c_submissions ORDER BY col_version DESC LIMIT 1',
  ).toArray()
  return latest?.id === id
}

async function updateProgress(store: RecordStore, sql: SqlStorage, input: { progress: DraftProgress; fromSubmissionId?: string }) {
  if (input.fromSubmissionId && !isLatestSubmission(sql, input.fromSubmissionId)) return false
  await store.update('drafts', 'draft', { progress: input.progress })
  return true
}

type SlideCommand = Extract<DraftCommand, { operation: 'save' | 'add' | 'remove' | 'reorder' }>

function editSlides(store: RecordStore, draft: Draft, command: SlideCommand) {
  switch (command.operation) {
    case 'save': return saveSlide(store, draft, command.input)
    case 'add': return addSlide(store, draft, command.input.kind)
    case 'remove': return removeSlide(store, draft, command.input.slideId)
    case 'reorder': return reorderSlides(store, draft, command.input.order)
    default: throw new RequestError('Unknown workspace operation.', 404)
  }
}

function editDraft(store: RecordStore, sql: SqlStorage, draft: Draft, command: Exclude<DraftCommand, { operation: 'initialize-draft' }>) {
  switch (command.operation) {
    case 'progress': return updateProgress(store, sql, command.input)
    case 'draft-export': return readSnapshot(store, sql, draft)
    case 'submit': return submitSnapshot(store, sql, draft, command.input)
    default: return editSlides(store, draft, command)
  }
}

export async function runDraftOperation(store: RecordStore, sql: SqlStorage, command: DraftCommand) {
  const draft = await store.get<Draft>('drafts', 'draft')
  if (command.operation === 'initialize-draft') return draft ? true : initializeDraft(store, command.input.template)
  if (!draft) throw new RequestError('Open this workspace before making changes.', 409)
  return editDraft(store, sql, draft, command)
}
