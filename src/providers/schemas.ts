import type { CollectionSchema } from 'deepspace/schema'

const privatePermissions = {
  '*': { read: false, create: false, update: false, delete: false },
}

export const providerSchemas: CollectionSchema[] = [
  {
    name: 'materials',
    columns: [
      { name: 'assignmentId', storage: 'text', interpretation: 'plain', required: true },
      { name: 'teamId', storage: 'text', interpretation: 'plain' },
      { name: 'name', storage: 'text', interpretation: 'plain', required: true },
      { name: 'key', storage: 'text', interpretation: 'plain', required: true },
      { name: 'size', storage: 'number', interpretation: 'number', required: true },
      { name: 'uploadedAt', storage: 'text', interpretation: 'plain', required: true },
    ],
    permissions: privatePermissions,
  },
  {
    name: 'practice_jobs',
    columns: [
      { name: 'attemptId', storage: 'text', interpretation: 'plain', required: true },
      { name: 'status', storage: 'text', interpretation: 'plain', required: true },
      { name: 'startedAt', storage: 'text', interpretation: 'plain', required: true },
      { name: 'feedback', storage: 'text', interpretation: 'plain', required: true },
      { name: 'items', storage: 'text', interpretation: { kind: 'json' } },
      { name: 'error', storage: 'text', interpretation: 'plain' },
    ],
    permissions: privatePermissions,
  },
]
