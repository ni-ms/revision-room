/**
 * Build-time prerender of the public pages (the approach deep.space uses).
 *
 * A DeepSpace app is a client-rendered SPA: `dist/client/index.html` is an
 * empty `<div id="root">`, so a crawler that does not run JavaScript (Bing,
 * link unfurlers, every AI answer engine) reads a blank page with a bare
 * title. After `vite build` writes the client bundle, this plugin renders the
 * pages listed in src/prerender-entry.tsx with react-dom/server and writes:
 *
 *   - `<route>.html` per page (`/` → index.html, `/about` → about.html), the
 *     built template with the page's <Seo> head stamped in and #root filled.
 *     FLAT, not `about/index.html`: the platform's asset layer runs
 *     Cloudflare's default `html_handling: auto-trailing-slash`, which serves
 *     about.html at /about (200) — a nested file would 307 /about → /about/
 *     and contradict the page's canonical URL.
 *   - `_spa.html`, the untouched empty shell. src/server/http-routes.ts serves
 *     it for client routes (/home, /settings, …) so a refresh there never
 *     paints the landing page or hands crawlers the `/` canonical.
 *   - `sitemap.xml`, and the `Sitemap:` line appended to public/robots.txt's
 *     copy. With `noindex`, allow crawling of the removal directive and omit
 *     the sitemap. Per-page noindex pages are also omitted from the sitemap.
 *
 * Why a Vite plugin: `deepspace deploy` runs `npx vite build` directly, never
 * package.json scripts, so this is the only seam that runs at deploy time.
 * `deepspace dev` never runs it — dev serves the SPA; <Seo> still sets the
 * head at runtime. Delete `prerender()` from vite.config.ts for a plain SPA.
 */

import { readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build as viteBuild, type Plugin, type ResolvedConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { publishPages, readTemplate, SHELL_FILE, type PrerenderEntry } from './build-tools/prerender-output.ts'

const appDir = fileURLToPath(new URL('.', import.meta.url))
const ENTRY = 'src/prerender-entry.tsx'
const PASS_ENV = 'DEEPSPACE_PRERENDER_PASS'

/**
 * Public origin every canonical URL and the sitemap hang off. `deepspace
 * deploy` sets DEEPSPACE_SITE_ORIGIN for the build it runs (staging resolves
 * to spacestest.com); a plain `vite build` derives it from wrangler.toml's
 * top-level `name`. src/seo.ts reads it as `__DEEPSPACE_SITE_ORIGIN__` and is
 * the place to override it once a custom domain is attached.
 */
function siteOrigin(): string {
  if (process.env.DEEPSPACE_SITE_ORIGIN) return process.env.DEEPSPACE_SITE_ORIGIN
  const name = /^name\s*=\s*"([^"]+)"/m.exec(readFileSync(join(appDir, 'wrangler.toml'), 'utf8'))?.[1]
  return name ? `https://${name}.app.space` : 'http://localhost'
}

export function prerender(): Plugin {
  let config: ResolvedConfig
  let ran = false

  return {
    name: 'prerender',
    enforce: 'post',
    config() {
      return { define: { __DEEPSPACE_SITE_ORIGIN__: JSON.stringify(siteOrigin()) } }
    },
    configResolved(resolved) {
      config = resolved
    },
    async closeBundle() {
      if (config.command !== 'build' || ran || process.env[PASS_ENV]) return
      const clientDir = join(config.root, 'dist', 'client')
      const outputDir = this.environment?.config?.build?.outDir
      const isClientOutput = outputDir ? resolve(config.root, outputDir) === clientDir : this.environment?.name === 'client'
      if (!isClientOutput) return
      ran = true
      await prerenderClient(config, clientDir)
    },
  }
}

async function prerenderClient(config: ResolvedConfig, clientDir: string) {
  const template = readTemplate(clientDir)
  const ssrDir = join(config.root, 'dist', 'prerender')
  try {
    const entry = await buildPrerenderEntry(config, ssrDir)
    publishPages(clientDir, template, entry)
    const routes = entry.PRERENDER_ROUTES
    const crawlerFiles = entry.seo.noindex ? 'robots.txt (noindex)' : 'robots.txt, sitemap.xml'
    console.log(`[prerender] wrote ${routes.length} page(s) [${routes.join(', ')}], ${SHELL_FILE}, ${crawlerFiles}`)
  } finally {
    rmSync(ssrDir, { recursive: true, force: true })
  }
}

async function buildPrerenderEntry(config: ResolvedConfig, ssrDir: string): Promise<PrerenderEntry> {
  process.env[PASS_ENV] = '1'
  try {
    await viteBuild({
      configFile: false,
      root: config.root,
      mode: 'production',
      logLevel: 'warn',
      define: config.define,
      resolve: { alias: { '@': join(config.root, 'src') }, dedupe: ['react', 'react-dom'] },
      plugins: [react()],
      build: {
        ssr: join(config.root, ENTRY),
        outDir: ssrDir,
        emptyOutDir: true,
        rollupOptions: { output: { entryFileNames: 'entry.mjs' } },
      },
    })
  } finally {
    delete process.env[PASS_ENV]
  }
  return import(pathToFileURL(join(ssrDir, 'entry.mjs')).href) as Promise<PrerenderEntry>
}
