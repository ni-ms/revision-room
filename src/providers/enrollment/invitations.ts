import type { ProductId } from './products'

export interface Invitation {
  classId: string
  teamId: string | null
  email: string
  expiresAt: string
  paid: boolean
  productId?: ProductId
}

export async function inviteId(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}
