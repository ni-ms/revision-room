import { apiWorkerFetch, normalizeApiError, splitIntegrationEndpoint } from 'deepspace/worker'
import type { Env } from '../../worker'

export class ProviderFailure extends Error {
  constructor(readonly code?: string) {
    super('The provider is unavailable.')
  }
}

export function identityHeaders(env: Env, jwt: string) {
  const headers: Record<string, string> = { Authorization: `Bearer ${jwt}` }
  if (env.APP_IDENTITY_TOKEN) {
    headers['x-app-id'] = env.DEEPSPACE_APP_ID
    headers['x-app-identity-token'] = env.APP_IDENTITY_TOKEN
  }
  return headers
}

export async function invokeProvider<T>(
  env: Env,
  endpoint: 'email/send' | 'livekit/generate-token' | 'openai/chat-completion',
  input: object,
  signal = AbortSignal.timeout(15_000),
  jwt = env.APP_OWNER_JWT,
): Promise<T> {
  if (!jwt) throw new ProviderFailure('owner_auth_missing')
  const target = splitIntegrationEndpoint(endpoint)
  if (!target) throw new ProviderFailure('invalid_integration_endpoint')
  try {
    const response = await apiWorkerFetch(env, target.path, {
      method: 'POST',
      headers: { ...identityHeaders(env, jwt), 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      signal,
    })
    const result = await response.json<Record<string, unknown>>()
    if (!response.ok || result.success !== true) {
      throw new ProviderFailure(normalizeApiError(response.status, result).code)
    }
    return result.data as T
  } catch (error) {
    if (error instanceof ProviderFailure) throw error
    throw new ProviderFailure()
  }
}

export function providerMessage(error: unknown, fallback: string) {
  if (error instanceof ProviderFailure && error.code === 'insufficient_credits') {
    return 'Ask the app owner to add DeepSpace credits, then try again.'
  }
  if (error instanceof ProviderFailure && error.code === 'owner_auth_missing') {
    return 'Ask the app owner to start this app with DeepSpace or redeploy it, then try again.'
  }
  return fallback
}
