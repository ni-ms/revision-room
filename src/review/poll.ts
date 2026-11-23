export function pollReviewData<T>({ load, receive, onError }: {
  load: () => Promise<T>
  receive: (value: T) => number | undefined
  onError: (error: unknown) => number | undefined
}) {
  let active = true
  let timer: number | undefined

  async function refresh() {
    const result = await load().then(
      (value) => ({ ok: true as const, value }),
      (error: unknown) => ({ ok: false as const, error }),
    )
    if (!active) return
    const delay = result.ok ? receive(result.value) : onError(result.error)
    if (delay !== undefined) timer = window.setTimeout(() => { void refresh() }, delay)
  }

  void refresh()
  return () => {
    active = false
    window.clearTimeout(timer)
  }
}
