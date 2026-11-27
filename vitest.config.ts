import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'
import { appIdDefine } from 'deepspace/build'

const appDir = fileURLToPath(new URL('.', import.meta.url))

// Unit tests run independently of the Cloudflare build plugins and Playwright.
export default defineConfig({
  // Same app id the bundle is built with, from the same wrangler config —
  // so a unit test importing src/constants.ts sees what the browser will.
  define: appIdDefine({ appDir }),
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    environment: 'node',
    coverage: {
      include: ['src/**/*.{ts,tsx}', 'worker.ts', 'prerender.ts', 'build-tools/**/*.ts'],
      exclude: ['**/*.test.{ts,tsx}', '**/*.d.ts'],
      reporter: ['text', 'json-summary'],
      thresholds: {
        branches: 85,
        'src/{lib/error-message,review/poll,lib/slide-templates,learner/slides/deck-export,shell/navigation/navigation,server/rooms/submission-snapshot,server/rooms/draft-operations}.ts': {
          branches: 100,
        },
      },
    },
  },
})
