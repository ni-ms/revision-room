import { Hono } from 'hono'
import { armCronRoom, CanvasRoom, CronRoom, JobRoom, PresenceRoom, workerErrorHandler, YjsRoom } from 'deepspace/worker'
import type { DOBindings, DOManifest, Job, JobContext } from 'deepspace/worker'
import { tasks, runTask } from './src/providers/mail/cron'
import { runJob } from './src/providers/jobs/jobs'
import { registerProviderFileRoutes } from './src/providers/files/files'
import { ProviderLedger } from './src/providers/jobs/ledger'
import { registerActionRoutes } from './src/server/routes/action-routes'
import { registerAuthRoutes, registerPlatformProxyRoutes, registerStaticRoutes } from './src/server/routes/http-routes'
import { registerRealtimeRoutes } from './src/server/routes/realtime-routes'
import { appScope } from './src/server/domain'

export { AppRecordRoom } from './src/server/rooms/record-room'
export { ProviderLedger }

export const __DO_MANIFEST__ = [
  { binding: 'RECORD_ROOMS', className: 'AppRecordRoom', sqlite: true },
  { binding: 'YJS_ROOMS', className: 'AppYjsRoom', sqlite: true },
  { binding: 'CANVAS_ROOMS', className: 'AppCanvasRoom', sqlite: true },
  { binding: 'PRESENCE_ROOMS', className: 'AppPresenceRoom', sqlite: true },
  { binding: 'CRON_ROOMS', className: 'AppCronRoom', sqlite: true },
  { binding: 'JOB_ROOMS', className: 'AppJobRoom', sqlite: true },
  { binding: 'PROVIDER_LEDGER', className: 'ProviderLedger', sqlite: true },
] as const satisfies DOManifest

export class AppYjsRoom extends YjsRoom<Env> {}
export class AppCanvasRoom extends CanvasRoom<Env> {}
export class AppPresenceRoom extends PresenceRoom<Env> {}

export class AppCronRoom extends CronRoom<Env> {
  constructor(state: DurableObjectState, env: Env) {
    super(state, env, { tasks })
  }

  protected async onTask(taskName: string): Promise<void> {
    await runTask(taskName, this.env)
  }
}

export class AppJobRoom extends JobRoom<Env> {
  constructor(state: DurableObjectState, env: Env) {
    super(state, env, { authorizeWrite: async () => false })
  }

  protected async onJob(job: Job, context: JobContext): Promise<unknown> {
    return runJob(job, context, this.env)
  }
}

export interface Env extends DOBindings<typeof __DO_MANIFEST__> {
  ASSETS: Fetcher
  PLATFORM_WORKER?: Fetcher
  PLATFORM_WORKER_URL?: string
  API_WORKER?: Fetcher
  API_WORKER_URL?: string
  APP_IDENTITY_TOKEN?: string
  APP_OWNER_JWT: string
  AUTH_JWT_PUBLIC_KEY: string
  AUTH_JWT_ISSUER: string
  AUTH_WORKER_URL: string
  NATIVE_AUTH_REDIRECT_URIS?: string
  APP_NAME: string
  DEEPSPACE_APP_ID: string
  OWNER_USER_ID: string
  INSTRUCTOR_EMAILS?: string
}

export type AppContext = { Bindings: Env }

const app = new Hono<AppContext>()
app.use('*', async (c, next) => {
  armCronRoom(c.executionCtx, c.env.CRON_ROOMS, appScope(c.env), tasks)
  await next()
})
registerAuthRoutes(app)
registerRealtimeRoutes(app)
registerActionRoutes(app)
registerProviderFileRoutes(app)
registerPlatformProxyRoutes(app)
registerStaticRoutes(app)
app.onError(workerErrorHandler('error'))

export default app
