import { expect, it, vi } from 'vitest'
import { installStaleChunkRecovery } from '@/app/stale-chunk-recovery'

function setup(previous: string | null = null) {
  const storage = { getItem: vi.fn(() => previous), setItem: vi.fn(), removeItem: vi.fn() }
  const unsubscribe = vi.fn()
  const subscribe = vi
    .fn<(listener: (s: { initialized: boolean; errors: unknown }) => void) => () => void>()
    .mockReturnValue(unsubscribe)
  const onPreloadError = vi.fn<(listener: (e: { preventDefault: () => void }) => void) => void>()
  const reload = vi.fn()
  const install = () =>
    installStaleChunkRecovery(
      { state: { initialized: false, errors: null }, subscribe },
      { storage, reload, onPreloadError },
    )
  const fail = () => onPreloadError.mock.lastCall![0]({ preventDefault: vi.fn() })
  return { storage, subscribe, unsubscribe, reload, install, fail }
}
it('reloads once per failed route load and rearms after successful initialization', () => {
  const app = setup()
  app.install()
  app.fail()
  app.fail()
  expect(app.reload).toHaveBeenCalledOnce()
  const navigate = app.subscribe.mock.lastCall![0]
  navigate({ initialized: true, errors: { route: 'failed' } })
  app.fail()
  expect(app.reload).toHaveBeenCalledOnce()
  navigate({ initialized: true, errors: null })
  expect(app.unsubscribe).toHaveBeenCalledOnce()
  app.fail()
  expect(app.reload).toHaveBeenCalledTimes(2)
})
it.each(['previous attempt', 'blocked read', 'blocked write'])('avoids a reload loop after %s', (reason) => {
  const app = setup(reason === 'previous attempt' ? '1' : null)
  const blocked = () => {
    throw new Error('storage unavailable')
  }
  if (reason === 'blocked read') app.storage.getItem.mockImplementation(blocked)
  if (reason === 'blocked write') app.storage.setItem.mockImplementation(blocked)
  app.install()
  app.fail()
  expect(app.reload).not.toHaveBeenCalled()
})
