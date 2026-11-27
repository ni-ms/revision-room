import { expect, it, vi } from 'vitest'
import type { Env } from '../../../worker'
import { canInstruct, records, requireWorkspace, verifiedEmail } from '@/server/domain'

vi.mock('deepspace/worker', () => ({ RECORD_NOT_FOUND: 'missing' }))

const ref = { assignmentId: 'work', teamId: 'group' }
const data = {
  assignments: { id: 'work', classId: 'class' },
  teams: { id: 'group', classId: 'class' },
  classes: { id: 'class', instructorId: 'teacher' },
  memberships: { classId: 'class', teamId: 'group' },
}

function workspaceEnv(rows: Partial<typeof data>) {
  const fetch = async (request: Request) => {
    const { params } = await request.json<{ params: { collection: keyof typeof data } }>()
    const record = rows[params.collection]
    return Response.json(record ? { success: true, data: { record: { data: record } } } : { success: false, error: 'missing' })
  }
  return { RECORD_ROOMS: { idFromName: (name: string) => name, get: () => ({ fetch }) } } as unknown as Env
}

it('resolves the team room for an instructor and a member', async () => {
  const env = workspaceEnv(data)
  for (const [id, role] of [['teacher','instructor'], ['student','learner']] as const) {
    await expect(requireWorkspace(env, id, ref, role)).resolves.toMatchObject({ role, scopeId: 'revision:work:group' })
  }
  await expect(requireWorkspace(env, 'student', ref)).resolves.toMatchObject({ role: 'learner' })
  await expect(requireWorkspace(env, 'student', ref, 'instructor')).rejects.toMatchObject({ status: 403 })
  await expect(requireWorkspace(env, 'teacher', ref, 'learner')).rejects.toMatchObject({ status: 403 })
})

it('distinguishes a missing room from a private team', async () => {
  for (const rows of [{ ...data, assignments: undefined }, { ...data, teams: undefined }, { ...data, classes: undefined }, { ...data, teams: { id: 'group', classId: 'different' } }]) {
    await expect(requireWorkspace(workspaceEnv(rows), 'student', ref)).rejects.toMatchObject({ status: 404 })
  }
  for (const membership of [undefined, { classId: 'class', teamId: 'other' }]) {
    await expect(requireWorkspace(workspaceEnv({ ...data, memberships: membership }), 'student', ref)).rejects.toMatchObject({ status: 403 })
  }
})

it('normalizes verified email and requires an owner or listed address to teach', () => {
  type Claims = Parameters<typeof verifiedEmail>[0]
  const email = 'Teacher@Example.COM'
  expect(verifiedEmail({ email } as Claims)).toBe(email.toLowerCase())
  for (const claims of [{ email, emailVerified: false }, { email, email_verified: false }, {}]) {
    expect(verifiedEmail(claims as Claims)).toBeUndefined()
  }
  const env = { OWNER_USER_ID: 'owner', INSTRUCTOR_EMAILS: 'first@example.com, teacher@example.com ' } as Env
  expect(canInstruct({ env, userId: 'owner' })).toBe(true)
  expect(canInstruct({ env, userId: 'member', email })).toBe(true)
  expect(canInstruct({ env, userId: 'member' })).toBe(false)
  expect(canInstruct({ env: {} as Env, userId: 'member', email })).toBe(false)
})

it('reads successive record pages and stops at the final page', async () => {
  const fetcher = vi.fn(async (request: Request) => {
    const { params } = await request.json<{ params: { offset: number } }>()
    const records = [{ recordId: String(params.offset), data: { page: params.offset } }]
    return Response.json({ success: true, data: { records, nextOffset: params.offset === 0 ? 100 : undefined } })
  })
  await expect(records(fetcher, 'student').list('assignments')).resolves.toEqual([{ id: '0', page: 0 }, { id: '100', page: 100 }])
  expect(fetcher).toHaveBeenCalledTimes(2)
})
