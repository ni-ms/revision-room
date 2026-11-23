import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const SHELL_FILE = '_spa.html'
const ROOT_PLACEHOLDER = '<div id="root"></div>'
const BODY_ANCHOR = '<div data-testid="app-root"'

export interface PrerenderEntry {
  PRERENDER_ROUTES: readonly string[]
  render(route: string): string
  seo: { origin: string; noindex: boolean }
}

export function readTemplate(clientDir: string) {
  const template = readFileSync(join(clientDir, 'index.html'), 'utf8')
  if (!template.includes(ROOT_PLACEHOLDER)) {
    throw new Error(`[prerender] dist/client/index.html has no '${ROOT_PLACEHOLDER}' to fill. Keep the empty root container.`)
  }
  return template
}

function renderPage(route: string, rendered: string, template: string, noindex: boolean) {
  const at = rendered.indexOf(BODY_ANCHOR)
  if (at < 0) throw new Error(`[prerender] ${route} rendered no '${BODY_ANCHOR}'. Check the app root markup.`)
  const head = rendered.slice(0, at)
  const body = rendered.slice(at)
  if (!head.includes('<title>') || !head.includes('name="description"')) {
    throw new Error(`[prerender] ${route} rendered no title or description. Render <Seo {...seo} path="${route}" /> first in the page.`)
  }
  if (!body.includes('<h') && !body.includes('<p')) {
    throw new Error(`[prerender] ${route} rendered an empty page. Public pages must render without a browser.`)
  }
  // Function replacements preserve literal `$&` and `$$` in page copy.
  const page = stampHead(template, head).replace(ROOT_PLACEHOLDER, () => `<div id="root" data-prerendered="${route}">${body}</div>`)
  if (page.includes('__DEEPSPACE_APP_ID__')) throw new Error(`[prerender] ${route} contains an unresolved app ID.`)
  return noindex ? withNoindexMeta(page) : page
}

export function publishPages(clientDir: string, template: string, entry: PrerenderEntry) {
  const { origin, noindex } = entry.seo
  writeFileSync(join(clientDir, SHELL_FILE), noindex ? withNoindexMeta(template) : template)
  const indexableRoutes: string[] = []
  for (const route of entry.PRERENDER_ROUTES) {
    const page = renderPage(route, entry.render(route), template, noindex)
    if (!hasNoindexMeta(page)) indexableRoutes.push(route)
    const file = join(clientDir, route === '/' ? 'index.html' : `${route.slice(1)}.html`)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, page)
  }
  writeCrawlerFiles(clientDir, origin, noindex, indexableRoutes)
}

function writeCrawlerFiles(clientDir: string, origin: string, noindex: boolean, routes: string[]) {
  const robotsPath = join(clientDir, 'robots.txt')
  const sitemapPath = join(clientDir, 'sitemap.xml')
  const defaultRobots = 'User-agent: *\nAllow: /\n'
  if (noindex) {
    // Crawlers must still be able to fetch each page and see its noindex tag.
    writeFileSync(robotsPath, defaultRobots)
    rmSync(sitemapPath, { force: true })
    return
  }
  const robots = existsSync(robotsPath) ? readFileSync(robotsPath, 'utf8') : defaultRobots
  if (!/^Sitemap:/m.test(robots)) writeFileSync(robotsPath, `${robots.trimEnd()}\n\nSitemap: ${origin}/sitemap.xml\n`)
  const urls = routes.map((route) => `  <url><loc>${origin}${route}</loc></url>`).join('\n')
  writeFileSync(sitemapPath, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`)
}

/**
 * Swap the template's default head tags for the page's hoisted <Seo> output:
 * strip the tags <Seo> owns (title, description, robots, canonical, og:/
 * twitter:) and keep everything else (charset, viewport, icon, hashed assets,
 * the first-paint style, any theme script). Fails if a strip no-ops — a
 * changed tag shape would otherwise ship two conflicting titles.
 */
function stampHead(template: string, head: string): string {
  const stripped = template
    .replace(/<title>[\s\S]*?<\/title>\s*/g, '')
    .replace(/<meta\s+name="(?:description|robots)"[^>]*>\s*/g, '')
    .replace(/<link\s+rel="canonical"[^>]*>\s*/g, '')
    .replace(/<meta\s+(?:property|name)="(?:og|twitter):[^>]*>\s*/g, '')
  for (const leftover of ['<title', 'name="description"', 'rel="canonical"', 'property="og:']) {
    if (stripped.includes(leftover)) {
      throw new Error(`[prerender] could not strip '${leftover}' from index.html — keep its head to the scaffold's shape and put SEO tags in <Seo>.`)
    }
  }
  return stripped.replace('</head>', () => `${head}\n  </head>`)
}

function withNoindexMeta(template: string): string {
  if (hasNoindexMeta(template)) return template
  return template.replace('</head>', () => `<meta name="robots" content="noindex, nofollow"/>\n  </head>`)
}

/** React's <Seo> serializes quoted attributes; accept either quote and order. */
function hasNoindexMeta(html: string): boolean {
  return (html.match(/<meta\b[^>]*>/gi) ?? []).some((tag) =>
    /\bname\s*=\s*["']robots["']/i.test(tag) &&
    /\bcontent\s*=\s*["'][^"']*\b(?:noindex|none)\b[^"']*["']/i.test(tag),
  )
}
