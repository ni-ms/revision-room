import type { Context, Hono } from 'hono'
import {
  authWorkerFetch,
  SESSION_COOKIE,
  verifyJwt,
  nativeAuthCallback,
  nativeAuthExchange,
  nativeAuthMe,
  nativeAuthSignOut,
  nativeAuthStart,
  nativeAuthToken,
  type ExpoAuthBridgeOptions,
  type VerifyResult,
} from 'deepspace/worker'
import type { AppContext, Env } from '../../../worker'

export async function verifyAuthToken(token: string | null | undefined, env: Env): Promise<VerifyResult | null> {
  if (!token) return null
  const { result } = await verifyJwt({ publicKey: env.AUTH_JWT_PUBLIC_KEY, issuer: env.AUTH_JWT_ISSUER }, token)
  return result
}

export function resolveAuth(req: Request, env: Env): Promise<VerifyResult | null> {
  const header = req.headers.get('Authorization')
  return verifyAuthToken(header?.startsWith('Bearer ') ? header.slice(7) : null, env)
}

function nativeAuthOptions(env: Env): ExpoAuthBridgeOptions {
  return {
    allowedRedirectUris: (env.NATIVE_AUTH_REDIRECT_URIS ?? '').split(',').map((value) => value.trim()).filter(Boolean),
  }
}

function forwardAuth(c: Context<AppContext>, pathname: string): Promise<Response> {
  const { method, headers, body } = c.req.raw
  return authWorkerFetch(c.env, pathname, {
    method, headers, body: method === 'GET' || method === 'HEAD' ? undefined : body,
  })
}

function redirectToSocialLogin(c: Context<AppContext>) {
  const provider = c.req.query('provider')
  if (!provider) return c.json({ error: 'Missing provider' }, 400)
  const authOrigin = new URL(c.env.AUTH_WORKER_URL).origin
  const appOrigin = new URL(c.req.url).origin
  return c.redirect(`${authOrigin}/login/social?provider=${encodeURIComponent(provider)}&returnTo=${encodeURIComponent(appOrigin)}`)
}

async function exchangeWebCode(env: Env, code: string): Promise<string | undefined> {
  const response = await authWorkerFetch(env, '/api/auth/exchange-code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  })
  if (!response.ok) return
  const { sessionToken } = (await response.json()) as { sessionToken?: string }
  return sessionToken
}

async function completeOAuth(c: Context<AppContext>): Promise<Response> {
  if (c.req.query('redirect_uri')) return nativeAuthCallback(c.req.raw, c.env, nativeAuthOptions(c.env))
  const appHome = new URL('/home', c.req.url).href
  const code = c.req.query('code')
  const sessionToken = code ? await exchangeWebCode(c.env, code) : undefined
  if (!sessionToken) return c.redirect(appHome)
  return new Response(null, {
    status: 302,
    headers: {
      Location: appHome,
      'Set-Cookie': `${SESSION_COOKIE}=${encodeURIComponent(sessionToken)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`,
    },
  })
}

async function signOut(c: Context<AppContext>): Promise<Response> {
  try {
    await forwardAuth(c, '/api/auth/sign-out')
  } catch {
    // Clear the app-scoped cookie even when auth-worker is unreachable.
  }
  return c.json({ success: true }, 200, {
    'Set-Cookie': `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`,
  })
}

async function proxyAuth(c: Context<AppContext>): Promise<Response> {
  const { pathname, search } = new URL(c.req.url)
  const response = await forwardAuth(c, pathname + search)
  const headers = new Headers(response.headers)
  const setCookie = headers.get('set-cookie')
  if (setCookie) headers.set('set-cookie', setCookie.replace(/;\s*Domain=[^;]*/gi, ''))
  return new Response(response.body, { status: response.status, headers })
}

/** Native endpoints and callbacks precede the Better Auth wildcard. */
export function registerAuthRoutes(app: Hono<AppContext>): void {
  app.get('/api/auth/native-start', (c) => nativeAuthStart(c.req.raw, c.env, nativeAuthOptions(c.env)))
  app.post('/api/auth/native-exchange', (c) => nativeAuthExchange(c.req.raw, c.env))
  app.post('/api/auth/native-token', (c) => nativeAuthToken(c.req.raw, c.env))
  app.get('/api/auth/native-me', (c) => nativeAuthMe(c.req.raw, c.env))
  app.post('/api/auth/native-signout', (c) => nativeAuthSignOut(c.req.raw, c.env))
  app.get('/api/auth/social-redirect', redirectToSocialLogin)
  app.get('/api/auth/oauth-complete', completeOAuth)
  app.all('/api/auth/sign-out', signOut)
  app.all('/api/auth/*', proxyAuth)
}
