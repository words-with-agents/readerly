import { appendFileSync } from 'node:fs'
import { cp, mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { inspect } from 'node:util'
import { consola } from 'consola'
import { detectHost } from 'vite-hub'

// READERLY_RECORD=<file> appends every consola log of the build to <file> as JSONL, which test/nuxt-build.test.ts replays.
// Nuxt's scoped loggers copy their reporters when they are created, so a reporter added here would miss them: tap the dispatch instead.
const recordTo = process.env.READERLY_RECORD
if (recordTo) {
  const proto = Object.getPrototypeOf(consola)
  const dispatch = proto._log
  proto._log = function (log: { type: string, level: number, tag: string, args: unknown[], date: Date, title?: string }) {
    const text = (arg: unknown) => typeof arg === 'string' ? arg : arg instanceof Error ? arg.stack ?? String(arg) : inspect(arg, { depth: 4 })
    const { type, level, tag, title } = log
    appendFileSync(recordTo, `${JSON.stringify({ type, level, tag, ...(title && { title }), args: log.args.map(text), date: log.date.toISOString() })}\n`)
    return dispatch.call(this, log)
  }
}

// Local builds and CI run on Node with SQLite. Cloudflare Workers Builds deploys main: it sets WORKERS_CI, so its build
// targets Cloudflare with the D1 database pinned below, and `pnpm run deploy` applies D1 migrations and uploads the Worker.
const host = detectHost() ?? 'node'

const root = new URL('./', import.meta.url)
const repo = new URL('../', root)
const generated = new URL('.generated/public/', root)

// The brand files, from assets/ where the README takes them, so the site and the README can't drift apart.
const brand = ['logo.svg', 'logo-dark.svg', 'favicon.svg', 'logo-mark.svg', 'logo-mark-dark.svg', 'logo-mark-small.svg', 'logo-mark-small-dark.svg']

// The landing demo runs readerly's own src/ in the browser. Two modules import Node built-ins; in the client build
// they resolve to the shims in app/demo/. The server build never runs the demo.
const shims: Record<string, string> = {
  'node:readline': 'node-readline',
  'node:fs/promises': 'node-fs',
}
const shim = (id: string) => shims[id] ? fileURLToPath(new URL(`app/demo/${shims[id]}.ts`, root)) : undefined

// Retired pages, each sent to the section that holds its content now. Their agent copies under /raw go to the new page's copy.
const retired: Record<string, string> = {
  '/guide/budget': '/guide/agents#budget',
  '/guide/color': '/guide/flags#color',
  '/guide/json': '/guide/formats#the-json-document',
  '/guide/renderers': '/guide/api#renderers',
  '/integrations': '/guide/recipes',
  '/integrations/argument-parsers': '/guide/installation#wire-your-argument-parser',
  '/integrations/github-actions': '/guide/formats#github-actions',
  '/integrations/markdown-answers': '/guide/recipes#markdown-answers',
  '/integrations/nostics': '/guide/recipes#nostics',
  '/integrations/progress': '/guide/recipes#progress',
  '/integrations/testing': '/guide/testing',
}

export default defineNuxtConfig({
  modules: [
    'vite-doctor/nuxt',
    'vite-hub/nuxt',
    'vite-hub/docs/nuxt',
    async (_, nuxt) => {
      await rm(generated, { recursive: true, force: true })
      await mkdir(generated, { recursive: true })
      for (const file of brand)
        await cp(new URL(`assets/${file}`, repo), new URL(file, generated))
      nuxt.options.nitro.publicAssets ??= []
      nuxt.options.nitro.publicAssets.push({ dir: fileURLToPath(generated), maxAge: 60 * 60 * 24 })
    },
  ],
  // DESIGN.md's ink, paper and signal on the ViteHub Docs tokens. ViteHub puts its own stylesheet first, so this wins.
  css: ['~/assets/css/readerly.css'],
  app: {
    head: {
      link: [{ rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' }],
    },
  },
  routeRules: Object.fromEntries(Object.entries(retired).flatMap(([from, to]) => {
    const page = to.split('#')[0]
    return [
      [from, { redirect: to }],
      [`/raw${from}.md`, { redirect: `/raw${page}.md` }],
    ]
  })),
  docs: {
    site: {
      name: 'readerly',
      url: 'https://readerly.wordswithagents.com',
      description: 'Reader-aware output for CLIs: one command, shaped for a person, a coding agent, CI, a pipe or a program.',
      logo: { light: '/logo-mark-small.svg', dark: '/logo-mark-small-dark.svg' },
    },
    start: {
      section: 'guide',
      links: [
        { label: 'Guide', to: '/guide' },
        { label: 'API', to: '/guide/api' },
      ],
    },
    github: { repo: 'words-with-agents/readerly', dir: 'docs/content' },
    seoAudit: 'error',
    parser: 'parser.ts',
  },
  vitehub: {
    name: 'readerly-docs',
    // The ID is pinned because Workers Builds builds from a clean checkout without app/.vitehub/provision.json.
    database: host === 'cloudflare'
      ? { driver: 'cloudflare', databaseName: 'readerly-docs', databaseId: '69efac29-1416-42c2-af32-d4e65a4b65ba', migrateOnDeploy: true }
      : true,
    console: true,
  },
  nitro: {
    cloudflare: {
      wrangler: {
        routes: [
          { pattern: 'readerly.wordswithagents.com', custom_domain: true },
          { pattern: 'readerly.loadsheet.dev', custom_domain: true },
        ],
        workers_dev: false,
        // The public key of the ViteHub Console link (app 8a22e94f), so the Console's signed requests verify.
        vars: { VITEHUB_CONSOLE_KEY_CONSOLE_8A22E94F: 'Z1eDEPq8gLZAt36SHMJMu6g1ROPiZV-XQINN8SFVDiU' },
      },
    },
  },
  vite: {
    plugins: [{
      name: 'readerly-demo-node-shims',
      enforce: 'pre',
      resolveId: (id, _importer, options) => options?.ssr ? undefined : shim(id),
    }],
    server: {
      // The demo imports ../src.
      fs: { allow: [fileURLToPath(repo)] },
    },
  },
  compatibilityDate: '2026-11-01',
})
