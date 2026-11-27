const key = 'revision-room-invite'

export function readInvitation() {
  try { return sessionStorage.getItem(key) } catch { return null }
}

export function saveInvitation(token: string | null) {
  try {
    if (token) sessionStorage.setItem(key, token)
    else sessionStorage.removeItem(key)
  } catch {
    // The invitation URL still works when browser storage is unavailable.
  }
}
