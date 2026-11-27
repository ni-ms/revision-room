import type { Env } from '../../../worker'

const limits = {
  'invite-email': { app: 50, caller: 12 },
  'reminder-email': { app: 100, caller: 20 },
  'practice-model': { app: 25, caller: 6 },
  'audio-token': { app: 450, caller: 30 },
  'material-upload': { app: 50, caller: 12 },
  'deck-export': { app: 250, caller: 30 },
} as const

type Usage = keyof typeof limits
type Reservation = 'reserved' | 'duplicate' | 'limited'
type LedgerCommand =
  | { operation: 'consume'; kind: Usage; caller: string; key: string }
  | { operation: 'pending-reminders'; keys: string[] }
  | { operation: 'acquire'; key: string; holder: string }
  | { operation: 'release'; key: string; holder: string }

const DAY = 86_400_000
const LOCK_WINDOW = 20 * 60_000

/** Internal-only Durable Object used before calling any owner-funded provider. */
export class ProviderLedger {
  private readonly storage: DurableObjectStorage

  constructor(state: DurableObjectState) {
    this.storage = state.storage
    this.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS uses (
        kind TEXT NOT NULL,
        key TEXT NOT NULL,
        caller TEXT NOT NULL,
        day INTEGER NOT NULL,
        PRIMARY KEY (kind, key)
      );
      CREATE INDEX IF NOT EXISTS use_by_day ON uses (kind, day, caller);
      CREATE TABLE IF NOT EXISTS leases (
        key TEXT PRIMARY KEY,
        holder TEXT NOT NULL,
        expires INTEGER NOT NULL
      );
    `)
  }

  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') return new Response(null, { status: 405 })
    const command = await request.json<LedgerCommand>()
    const sql = this.storage.sql
    return this.storage.transactionSync(() => {
      const now = Date.now()
      if (command.operation === 'pending-reminders') {
        if (!command.keys.length) return Response.json([])
        const values = command.keys.map(() => '?').join(', ')
        const used = new Set(sql.exec<{ key: string }>(
          `SELECT key FROM uses WHERE kind = 'reminder-email' AND key IN (${values})`, ...command.keys,
        ).toArray().map(({ key }) => key))
        return Response.json(command.keys.filter((key) => !used.has(key)))
      }
      if (command.operation === 'release') {
        sql.exec('DELETE FROM leases WHERE key = ? AND holder = ?', command.key, command.holder)
        return Response.json(true)
      }
      if (command.operation === 'acquire') {
        sql.exec('DELETE FROM leases WHERE expires <= ?', now)
        const changes = sql.exec(
          'INSERT OR IGNORE INTO leases (key, holder, expires) VALUES (?, ?, ?) RETURNING key',
          command.key,
          command.holder,
          now + LOCK_WINDOW,
        ).toArray()
        return Response.json(changes.length === 1)
      }
      const { kind, caller, key } = command
      const day = Math.floor(now / DAY)
      sql.exec('DELETE FROM uses WHERE day < ?', day - 45)
      const duplicate = sql.exec('SELECT 1 FROM uses WHERE kind = ? AND key = ?', kind, key).toArray().length > 0
      if (duplicate) return Response.json('duplicate' satisfies Reservation)
      const count = sql.exec<{ total: number; callerTotal: number }>(
        'SELECT COUNT(*) AS total, COALESCE(SUM(caller = ?), 0) AS callerTotal FROM uses WHERE kind = ? AND day = ?',
        caller, kind, day,
      ).one()
      if (count.total >= limits[kind].app || count.callerTotal >= limits[kind].caller) {
        return Response.json('limited' satisfies Reservation)
      }
      sql.exec('INSERT INTO uses (kind, key, caller, day) VALUES (?, ?, ?, ?)', kind, key, caller, day)
      return Response.json('reserved' satisfies Reservation)
    })
  }
}

async function ledger<T>(env: Env, command: LedgerCommand): Promise<T> {
  const stub = env.PROVIDER_LEDGER.get(env.PROVIDER_LEDGER.idFromName(`app:${env.DEEPSPACE_APP_ID}`))
  const response = await stub.fetch('https://internal/provider-ledger', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
  })
  if (!response.ok) throw new Error('The provider usage meter is unavailable. Try again shortly.')
  return response.json<T>()
}

export function consume(env: Env, kind: Usage, caller: string, key: string = crypto.randomUUID()) {
  return ledger<Reservation>(env, { operation: 'consume', kind, caller, key })
}

export function acquirePractice(env: Env, key: string, holder: string) {
  return ledger<boolean>(env, { operation: 'acquire', key, holder })
}

export async function releasePractice(env: Env, key: string, holder: string) {
  await ledger<boolean>(env, { operation: 'release', key, holder })
}

export function pendingReminders(env: Env, keys: string[]) {
  return ledger<string[]>(env, { operation: 'pending-reminders', keys })
}
