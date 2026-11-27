import { DatabaseSync } from 'node:sqlite'
import { afterEach, expect, it, vi } from 'vitest'
import type { Env } from '../../../../worker'
import {
  acquirePractice,
  consume,
  pendingReminders,
  ProviderLedger,
  releasePractice,
} from '@/providers/jobs/ledger'

function setup() {
  const db = new DatabaseSync(':memory:')
  const storage = {
    sql: {
      exec(query: string, ...args: (string | number)[]) {
        if (query.includes('CREATE TABLE')) {
          db.exec(query)
          return
        }
        const rows = db.prepare(query).all(...args)
        return { toArray: () => rows, one: () => rows[0] }
      },
    },
    transactionSync: (operation: () => unknown) => operation(),
  }
  const ledger = new ProviderLedger({ storage } as unknown as DurableObjectState)
  const env = {
    PROVIDER_LEDGER: {
      idFromName: () => 'ledger',
      get: () => ({
        fetch: (url: string, init: RequestInit) => ledger.fetch(new Request(url, init)),
      }),
    },
  } as unknown as Env
  return { env, db, ledger }
}
afterEach(() => vi.useRealTimers())

it('reserves once per key and enforces caller and app daily quotas independently', async () => {
  const { env, db } = setup()
  vi.useFakeTimers()
  for (let index = 0; index < 25; index++) {
    expect(await consume(env, 'practice-model', 'user-' + Math.floor(index / 6), 'job-' + index)).toBe(
      'reserved',
    )
    if (index === 5) expect(await consume(env, 'practice-model', 'user-0', 'extra')).toBe('limited')
  }
  expect(await consume(env, 'practice-model', 'fresh', 'extra')).toBe('limited')
  expect(await consume(env, 'practice-model', 'fresh', 'job-0')).toBe('duplicate')
  vi.setSystemTime(Date.now() + 86400000)
  expect(await consume(env, 'practice-model', 'user-0', 'extra')).toBe('reserved')
  db.close()
})

it('filters previously attempted reminders and expires or releases leases by holder', async () => {
  const { env, db, ledger } = setup()
  vi.useFakeTimers()
  await consume(env, 'reminder-email', 'u', 'sent')
  expect(await pendingReminders(env, [])).toEqual([])
  expect(await pendingReminders(env, ['sent', 'new'])).toEqual(['new'])
  expect(await acquirePractice(env, 'task', 'first')).toBe(true)
  await releasePractice(env, 'task', 'wrong')
  expect(await acquirePractice(env, 'task', 'second')).toBe(false)
  vi.setSystemTime(Date.now() + 20 * 60000)
  expect(await acquirePractice(env, 'task', 'second')).toBe(true)
  await releasePractice(env, 'task', 'second')
  expect(await acquirePractice(env, 'task', 'third')).toBe(true)
  expect((await ledger.fetch(new Request('https://local/'))).status).toBe(405)
  db.close()
})
