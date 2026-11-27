import { getAuthToken } from 'deepspace'

export class ActionError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
  }
}

export async function call<T = unknown>(name: string, input: object = {}): Promise<T> {
  const token = await getAuthToken()
  if (!token) throw new ActionError('Sign in to continue.', 401)
  const response = await fetch(`/api/actions/${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  const payload = await response.json().catch(() => ({})) as { success?: boolean; data?: T; error?: string }
  if (!response.ok || !payload.success) {
    throw new ActionError(payload.error ?? 'The workspace could not complete this request. Try again.', response.status)
  }
  return payload.data as T
}
