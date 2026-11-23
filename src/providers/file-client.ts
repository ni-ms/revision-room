import { getAuthToken } from 'deepspace'

export async function fileRequest(path: string, init?: RequestInit) {
  const token = await getAuthToken()
  if (!token) throw new Error('Sign in to access files.')
  const response = await fetch(path, { ...init, headers: { Authorization: `Bearer ${token}` } })
  if (!response.ok) {
    const failure = await response.json().catch(() => ({})) as { error?: string }
    throw new Error(failure.error ?? 'Files are unavailable right now. Try again shortly.')
  }
  return response
}

export async function downloadResponse(response: Response, fallback: string) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(await response.blob())
  const filename = response.headers.get('Content-Disposition')?.match(/filename\*=UTF-8''([^;]+)/)?.[1]
  link.href = url
  link.download = filename ? decodeURIComponent(filename) : fallback
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000)
}
