import { apiWorkerFetch, computeHmacHex } from 'deepspace/worker'
import { RequestError, type ActionContext, type Handler } from '../server/domain'
import { listMaterials } from './files/files'
import { identityHeaders, invokeProvider, providerMessage } from './integration'
import { checklistStatus, requestChecklist } from './jobs/jobs'
import { consume } from './jobs/ledger'
import { createInvitation, reminderPreference, updateReminderPreference } from './mail/mail'
import { isProductId } from './enrollment/products'
import { loadScopedSubmission } from './scoped'

export async function verifyProductEntitlement(ctx: ActionContext, productId: string): Promise<boolean> {
  if (!isProductId(productId) || !ctx.callerJwt) return false
  const params = new URLSearchParams({ appId: ctx.env.DEEPSPACE_APP_ID })
  try {
    // This is the same authenticated purchase feed used by useCheckout; the
    // platform removes fully refunded charges and scopes it to app and buyer.
    const response = await apiWorkerFetch(ctx.env, `/api/charges/me?${params}`, {
      headers: { ...identityHeaders(ctx.env, ctx.callerJwt), 'x-user-id': ctx.userId },
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) throw new Error('Purchases could not be verified')
    const { purchases } = await response.json<{ purchases?: Array<{ productId: string | null }> }>()
    if (!Array.isArray(purchases)) throw new Error('Purchases returned an unexpected response')
    return purchases.some((purchase) => purchase.productId === productId)
  } catch {
    throw new RequestError('Checkout verification is unavailable. Refresh payment status and try claiming your seat again.', 503)
  }
}

const audioToken: Handler = async (ctx) => {
  const { workspace, ref } = await loadScopedSubmission(ctx)
  const secret = ctx.env.APP_IDENTITY_TOKEN || ctx.env.APP_OWNER_JWT
  if (!secret) throw new RequestError('Spoken feedback is unavailable until the app is connected to DeepSpace.', 503)
  if (await consume(ctx.env, 'audio-token', ctx.userId) !== 'reserved') {
    throw new RequestError('The daily audio join limit was reached. Continue with written feedback.', 429)
  }
  const roomKey = await computeHmacHex(secret, `revision-room-voice:${ctx.env.DEEPSPACE_APP_ID}:${workspace.scopeId}:${ref.submissionId}`)
  const roomName = `rr-${roomKey}`
  try {
    const minted = await invokeProvider<{ token: string; url: string; roomName: string }>(ctx.env, 'livekit/generate-token', {
      roomName,
      displayName: ctx.name.slice(0, 80),
      ttlSeconds: 120,
    }, AbortSignal.timeout(12_000), ctx.callerJwt)
    if (!minted.token || !minted.url || minted.roomName !== roomName) throw new Error('Unexpected room credentials')
    return minted
  } catch (error) {
    throw new RequestError(providerMessage(error, 'Spoken feedback is unavailable. Try joining again or continue with written feedback.'), 502)
  }
}

export const providerActions: Record<string, Handler> = {
  'invitations.create': createInvitation,
  'reminders.preference': reminderPreference,
  'reminders.opt-in': updateReminderPreference,
  'audio.token': audioToken,
  'practice.request': requestChecklist,
  'practice.status': checklistStatus,
  'materials.list': listMaterials,
}
