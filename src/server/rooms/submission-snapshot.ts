import * as Y from 'yjs'
import type { Draft, Slide, Submission } from '../../shared'
import { RequestError } from '../domain'
import type { RecordStore, SubmitDraft } from './room-operations'

function readNotes(sql: SqlStorage, collection: string, id: string, field: string) {
  // SDK 0.44 persists accepted record-bound Yjs updates in this room's SQLite storage.
  const [row] = sql.exec<{ state: ArrayBuffer }>(
    'SELECT state FROM yjs_docs WHERE doc_key = ?', `${collection}:${id}:${field}`,
  ).toArray()
  if (!row) return ''
  const doc = new Y.Doc()
  try {
    Y.applyUpdate(doc, new Uint8Array(row.state))
    return doc.getText(field).toString()
  } finally {
    doc.destroy()
  }
}

export async function readSnapshot(store: RecordStore, sql: SqlStorage, draft: Draft) {
  const rows = await Promise.all(draft.order.map((id) => store.get<Omit<Slide, 'id'>>('slides', id)))
  const slides = draft.order.map((id, index) => {
    const row = rows[index]
    if (!row) throw new RequestError('The deck is still syncing. Reopen the assignment and try again.', 409)
    return { id, title: row.title, body: row.body, kind: row.kind, speakerNotes: readNotes(sql, 'slides', id, 'speakerNotes') }
  })
  return { slides, teamNotes: readNotes(sql, 'drafts', 'draft', 'teamNotes') }
}

type Snapshot = Awaited<ReturnType<typeof readSnapshot>>

function notesChanged(snapshot: Snapshot, expected: SubmitDraft['expectedNotes']) {
  if (!expected) return false
  if (expected.teamNotes !== undefined && expected.teamNotes !== snapshot.teamNotes) return true
  return snapshot.slides.some(({ id, speakerNotes }) => {
    const text = expected.speakerNotes?.[id]
    return text !== undefined && text !== speakerNotes
  })
}

function validateSnapshot(snapshot: Snapshot, expected: SubmitDraft['expectedNotes']) {
  const { slides, teamNotes } = snapshot
  if (!slides.length || slides.some((slide) => !slide.title.trim())) {
    throw new RequestError('Give each slide a title before submitting.', 409)
  }
  if (notesChanged(snapshot, expected)) {
    throw new RequestError('Your notes are still syncing or a teammate changed them. Review the latest notes, then submit again.', 409)
  }
  if (teamNotes.length > 100_000 || slides.some((slide) => slide.speakerNotes.length > 12_000)) {
    throw new RequestError('Shorten team notes to 100,000 characters and each slide’s speaker notes to 12,000 characters before submitting.', 413)
  }
}

function sameContent(saved: Pick<Submission, 'teamNotes' | 'slides'>, current: Snapshot) {
  return saved.teamNotes === current.teamNotes && saved.slides.length === current.slides.length &&
    current.slides.every((slide, index) => {
      const previous = saved.slides[index]
      return slide.id === previous.id && slide.kind === previous.kind && slide.title === previous.title &&
        slide.body === previous.body && slide.speakerNotes === (previous.speakerNotes ?? '')
    })
}

export async function submitSnapshot(store: RecordStore, sql: SqlStorage, draft: Draft, input: SubmitDraft): Promise<Submission> {
  const id = input.requestId
  const saved = await store.get<Omit<Submission, 'id'>>('submissions', id)
  if (saved && !input.matchCurrentDraft) return { id, ...saved }
  const snapshot = await readSnapshot(store, sql, draft)
  validateSnapshot(snapshot, input.expectedNotes)
  if (saved) {
    if (sameContent(saved, snapshot)) return { id, ...saved }
    throw new RequestError('The draft changed after this version was submitted.', 412)
  }
  const { high } = sql.exec<{ high: number }>('SELECT COALESCE(MAX(col_version), 0) AS high FROM c_submissions').one()
  const data = {
    version: high + 1,
    submittedAt: new Date().toISOString(),
    submittedBy: input.name,
    ...snapshot,
  }
  await store.create('submissions', id, data)
  await store.update('drafts', 'draft', { progress: 'submitted' })
  return { id, ...data }
}
