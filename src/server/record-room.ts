import { MSG, RecordRoom } from 'deepspace/worker'
import * as Y from 'yjs'
import type { Env } from '../../worker'
import { schemas } from '../schemas'
import { centralSchemas } from '../schemas/revision'
import { providerSchemas } from '../providers/schemas'
import { seedSlides } from '../learner/templates'
import type { DraftProgress, Slide, Submission, Team, TemplateId } from '../shared'
import { loadInvitation } from './core-actions'
import { appScope, membershipId, records, RequestError, type Membership } from './domain'

interface Draft {
  order: string[]
  progress: DraftProgress
}

interface Input {
  userId: string
  operation: string
  input: {
    template: TemplateId
    slideId: string
    title?: string
    body?: string
    kind?: string
    order: string[]
    progress: DraftProgress
    fromSubmissionId?: string
    requestId: string
    name: string
    expectedNotes?: { teamNotes?: string; speakerNotes?: Record<string, string> }
    invitationId: string
    email: string
    verifiedProductId?: string
  }
}

const recordMessages = new Set<string>([MSG.SUBSCRIBE, MSG.UNSUBSCRIBE, MSG.USER_LIST, MSG.USER_UPDATE, MSG.LIST_SCHEMAS])
const blankSlide = (): Omit<Slide, 'id'> => ({ title: 'Untitled slide', body: '', kind: 'content' })

export class AppRecordRoom extends RecordRoom<Env> {
  private pending: Promise<unknown> = Promise.resolve()
  protected override get debugRoutesEnabled() { return false }

  constructor(state: DurableObjectState, env: Env) {
    super(state, env, state.id.name === appScope(env)
      ? [schemas[0], ...centralSchemas, ...providerSchemas]
      : [...schemas, ...providerSchemas])
  }

  protected override async onConnect(...args: Parameters<RecordRoom<Env>['onConnect']>) {
    const attachment = await super.onConnect(...args)
    return { ...attachment, role: args[1].role === 'viewer' ? 'viewer' : 'member' }
  }

  override async webSocketMessage(ws: WebSocket, message: ArrayBuffer | string) {
    if (message instanceof ArrayBuffer) {
      if (message.byteLength <= 512_000) await super.webSocketMessage(ws, message)
      return
    }
    if (message.length > 32_000) return
    let frame: { type?: string; payload?: { collection?: string; fieldName?: string; recordId?: string } }
    try { frame = JSON.parse(message) } catch { return }
    if (!frame?.type) return
    if (recordMessages.has(frame.type)) {
      await super.webSocketMessage(ws, message)
    } else if (frame.type === MSG.YJS_JOIN || frame.type === MSG.YJS_LEAVE) {
      const { collection, recordId, fieldName } = frame.payload ?? {}
      if ((collection === 'drafts' && recordId === 'draft' && fieldName === 'teamNotes') ||
          (collection === 'slides' && typeof recordId === 'string' && fieldName === 'speakerNotes')) {
        await super.webSocketMessage(ws, message)
      }
    }
  }

  override async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname !== '/revision-operation' || request.method !== 'POST') return super.fetch(request)
    const command = await request.json<Input>()
    const operation = this.pending.then(() => this.run(command))
    this.pending = operation.catch(() => undefined)
    try {
      return Response.json({ data: await operation })
    } catch (error) {
      if (error instanceof RequestError) return Response.json({ error: error.message }, { status: error.status })
      console.error('[revision-room] operation failed', error)
      return Response.json({ error: 'The workspace could not save this change. Try again.' }, { status: 503 })
    }
  }

  private async run({ userId, operation, input }: Input) {
    if (operation === 'enroll') return this.enroll(userId, input)
    const store = records((request) => super.fetch(request), userId)
    const draft = await store.get<Draft>('drafts', 'draft')
    if (operation === 'initialize-draft') {
      if (draft) return true
      const slides = seedSlides(input.template)
      const order = slides.map((_, index) => `seed-${index + 1}`)
      for (const [index, slide] of slides.entries()) {
        await store.create('slides', order[index], { title: slide.title, body: slide.body, kind: slide.kind })
      }
      await store.create('drafts', 'draft', { order, progress: 'planning' })
      return true
    }
    if (!draft) throw new RequestError('Open this workspace before making changes.', 409)
    if (operation === 'draft-export') return this.readSnapshot(store, draft)
    const progress: DraftProgress = draft.progress === 'submitted' ? 'revising' : draft.progress === 'planning' ? 'drafting' : draft.progress
    switch (operation) {
      case 'save': {
        this.requireSlide(draft, input.slideId)
        const patch = { ...(input.title === undefined ? {} : { title: input.title }), ...(input.body === undefined ? {} : { body: input.body }) }
        await store.update('slides', input.slideId, patch)
        if (progress !== draft.progress) await store.update('drafts', 'draft', { progress })
        return true
      }
      case 'add': {
        if (draft.order.length >= 40) throw new RequestError('A deck can contain up to 40 slides.', 409)
        const id = crypto.randomUUID()
        const data = { ...blankSlide(), ...(input.kind ? { kind: input.kind } : {}) }
        await store.create('slides', id, data)
        await store.update('drafts', 'draft', { order: [...draft.order, id], progress })
        return { id, ...data }
      }
      case 'remove': {
        this.requireSlide(draft, input.slideId)
        if (draft.order.length <= 1) throw new RequestError('Keep at least one slide in the draft.', 409)
        await store.update('drafts', 'draft', { order: draft.order.filter((id) => id !== input.slideId), progress })
        await store.remove('slides', input.slideId)
        return true
      }
      case 'reorder': {
        if (new Set(input.order).size !== draft.order.length || input.order.length !== draft.order.length ||
          input.order.some((id) => !draft.order.includes(id))) {
          throw new RequestError('The deck changed while you were reordering it. Review the latest slides and try again.', 409)
        }
        await store.update('drafts', 'draft', { order: input.order, progress })
        return true
      }
      case 'progress': {
        if (input.fromSubmissionId) {
          const latest = this.sql.exec<{ id: string }>(
            'SELECT _row_id AS id FROM c_submissions ORDER BY col_version DESC LIMIT 1',
          ).toArray()[0]
          if (latest?.id !== input.fromSubmissionId) return false
        }
        await store.update('drafts', 'draft', { progress: input.progress })
        return true
      }
      case 'submit':
        return this.submit(store, draft, input)
      default:
        throw new RequestError('Unknown workspace operation.', 404)
    }
  }

  private requireSlide(draft: Draft, id: string) {
    if (!draft.order.includes(id)) throw new RequestError('This slide is no longer in the deck.', 409)
  }

  private readNotes(collection: string, id: string, field: string) {
    // SDK 0.44 persists every accepted record-bound Yjs update in this room's SQLite storage.
    const row = this.sql.exec<{ state: ArrayBuffer }>(
      'SELECT state FROM yjs_docs WHERE doc_key = ?', `${collection}:${id}:${field}`,
    ).toArray()[0]
    if (!row) return ''
    const doc = new Y.Doc()
    try {
      Y.applyUpdate(doc, new Uint8Array(row.state))
      return doc.getText(field).toString()
    } finally {
      doc.destroy()
    }
  }

  private async readSnapshot(store: ReturnType<typeof records>, draft: Draft) {
    const rows = await Promise.all(draft.order.map((id) => store.get<Omit<Slide, 'id'>>('slides', id)))
    const slides = draft.order.map((id, index) => {
      const row = rows[index]
      if (!row) throw new RequestError('The deck is still syncing. Reopen the assignment and try again.', 409)
      return { id, title: row.title, body: row.body, kind: row.kind, speakerNotes: this.readNotes('slides', id, 'speakerNotes') }
    })
    return { slides, teamNotes: this.readNotes('drafts', 'draft', 'teamNotes') }
  }

  private async submit(store: ReturnType<typeof records>, draft: Draft, input: Input['input']): Promise<Submission> {
    const id = input.requestId
    const saved = await store.get<Omit<Submission, 'id'>>('submissions', id)
    if (saved) return { id, ...saved }
    const { slides, teamNotes } = await this.readSnapshot(store, draft)
    if (!slides.length || slides.some((slide) => !slide.title.trim())) {
      throw new RequestError('Give each slide a title before submitting.', 409)
    }
    const expected = input.expectedNotes
    if (expected && ((expected.teamNotes !== undefined && expected.teamNotes !== teamNotes) ||
       slides.some((slide) => expected.speakerNotes?.[slide.id] !== undefined && expected.speakerNotes[slide.id] !== slide.speakerNotes))) {
      throw new RequestError('Your notes are still syncing or a teammate changed them. Review the latest notes, then submit again.', 409)
    }
    if (teamNotes.length > 100_000 || slides.some((slide) => slide.speakerNotes.length > 12_000)) {
      throw new RequestError('Shorten team notes to 100,000 characters and each slide’s speaker notes to 12,000 characters before submitting.', 413)
    }
    const { high } = this.sql.exec<{ high: number }>('SELECT COALESCE(MAX(col_version), 0) AS high FROM c_submissions').one()
    const data = {
      version: high + 1,
      submittedAt: new Date().toISOString(),
      submittedBy: input.name,
      slides,
      teamNotes,
    }
    await store.create('submissions', id, data)
    await store.update('drafts', 'draft', { progress: 'submitted' })
    return { id, ...data }
  }

  private async enroll(userId: string, input: Input['input']) {
    const store = records((request) => super.fetch(request), userId)
    const { classroom, team, invite } = await loadInvitation({ env: this.env, userId, email: input.email }, input.invitationId, store)
    const id = membershipId(classroom.id, userId)
    const existing = await store.get<Membership>('memberships', id)
    if (existing) {
      if (existing.teamId !== team.id) throw new RequestError('You already belong to another team in this class.', 409)
      return true
    }
    if (invite.paid) {
      if (!invite.productId || input.verifiedProductId !== invite.productId) throw new RequestError('Payment verification is required.', 403)
      const claimId = `${userId}:${invite.productId}`
      const claim = await store.get<{ classId: string }>('seat_claims', claimId)
      if (claim && claim.classId !== classroom.id) throw new RequestError('This purchase has already been used to claim a seat.', 409)
      if (!claim) await store.create('seat_claims', claimId, { classId: classroom.id, userId, productId: invite.productId })
    }
    if (!invite.teamId && !await store.get<Team>('teams', team.id)) await store.create('teams', team.id, team)
    await store.create('memberships', id, { classId: classroom.id, userId, teamId: team.id, role: 'learner', name: input.name, email: input.email, reminders: false })
    return true
  }
}
