import type { CollectionSchema, ColumnDefinition, RolePermissions } from 'deepspace/schema'

const none: RolePermissions = { read: false, create: false, update: false, delete: false }
const readOnly: RolePermissions = { ...none, read: true }
const readPrivate = { '*': none, viewer: none, member: none, admin: none }
const liveRead = { '*': none, viewer: readOnly, member: readOnly, admin: readOnly }
const liveNotes = { ...liveRead, member: { ...readOnly, update: true } }

export const text = (name: string, maxLength = 500) => ({ name, storage: 'text', interpretation: 'plain', maxLength }) as const
export const json = (name: string) => ({ name, storage: 'text', interpretation: { kind: 'json' } }) as const
const number = (name: string) => ({ name, storage: 'number', interpretation: 'plain' }) as const
const bool = (name: string) => ({ name, storage: 'number', interpretation: 'boolean' }) as const
const privateCollection = (name: string, columns: ColumnDefinition[]): CollectionSchema => ({ name, columns, permissions: readPrivate })

export const centralSchemas: CollectionSchema[] = [
  privateCollection('classes', [text('id'), text('title'), text('description', 10_000), text('instructorId')]),
  privateCollection('teams', [text('id'), text('classId'), text('name')]),
  privateCollection('assignments', [text('id'), text('classId'), text('title'), text('subject'),
    text('instructions', 20_000), text('rubric', 20_000), text('template'), text('dueAt'), text('sessionAt')]),
  privateCollection('memberships', [text('classId'), text('userId'), text('teamId'), text('role'), text('name'), text('email'), bool('reminders')]),
  privateCollection('invitations', [text('classId'), text('teamId'), text('email'), text('expiresAt'), bool('paid'), text('productId')]),
  privateCollection('seat_claims', [text('classId'), text('userId'), text('productId')]),
]

export const liveSchemas: CollectionSchema[] = [
  { name: 'drafts', columns: [json('order'), text('progress'), text('teamNotes')], permissions: liveNotes },
  { name: 'slides', columns: [text('title', 200), text('body', 12_000), text('kind'), text('speakerNotes')], permissions: liveNotes },
  { name: 'questions', columns: [text('text', 6_000), text('author'), text('askedAt'), text('reply', 6_000), text('answeredAt')], permissions: liveRead },
  { name: 'submissions', columns: [number('version'), text('submittedAt'), text('submittedBy'), json('slides'), text('teamNotes', 100_000)], permissions: liveRead },
  { name: 'feedback', columns: [text('submissionId'), text('text', 20_000), text('publishedAt'), json('checklist'), text('checklistApprovedAt')], permissions: liveRead },
]
