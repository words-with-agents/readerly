import { fileURLToPath } from 'node:url'
import { detectHost } from 'vite-hub'

// Local builds and CI run on Node with SQLite. A Cloudflare build (Workers Builds sets WORKERS_CI, `vitehub deploy
// --host cloudflare` sets VITEHUB_HOST) targets D1 and KV. Nothing deploys this site yet: see the deploy steps in
// the plan before connecting Workers Builds.
const host = detectHost() ?? 'node'

const root = new URL('./', import.meta.url)

// The demo and the playground run readerly's own src/ in the browser. It imports three Node modules, which resolve to
// the small shims in app/demo/ in the client build.
const shims: Record<string, string> = {
  'node:util': 'node-util',
  'node:readline': 'node-readline',
  'node:fs/promises': 'node-fs',
}
const nodeShim = (id: string) => shims[id] ? fileURLToPath(new URL(`app/demo/${shims[id]}.ts`, root)) : undefined

export default defineNuxtConfig({
  modules: ['vite-hub/nuxt', 'vite-hub/docs/nuxt'],
  // readerly's identity from DESIGN.md on the ViteHub Docs tokens. ViteHub puts its own stylesheet first, so this one wins.
  css: ['~/assets/css/readerly.css'],
  app: {
    head: {
      link: [{ rel: 'icon', href: '/brand/favicon.svg', type: 'image/svg+xml' }],
    },
  },
  docs: {
    site: {
      name: 'readerly',
      url: 'https://readerly.loadsheet.dev',
      description: 'Reader-aware output for CLIs: one command, shaped for a person, CI, a coding agent or a pipe.',
      // The mark redrawn for 24px and smaller, the sizes the header and the sidebar show it at. readerly.css draws the
      // wordmark in place of the typed name.
      logo: { light: '/brand/logo-mark-small.svg', dark: '/brand/logo-mark-small-dark.svg' },
    },
    // The header links beside the logo. ViteHub Docs names the first one "Docs" and the rest by their labels.
    start: {
      section: 'guide',
      links: [
        { label: 'Guide', to: '/guide' },
        { label: 'Readers', to: '/readers' },
        { label: 'Playground', to: '/playground', icon: 'i-lucide-play' },
      ],
    },
    github: { repo: 'loadsheet/readerly', dir: 'docs/content' },
    socials: [
      { label: '@_onmax on X', icon: 'i-simple-icons-x', to: 'https://x.com/_onmax' },
    ],
    seoAudit: 'error',
    // The install tabs' order and logos, and code blocks that wrap.
    parser: 'parser.ts',
  },
  vitehub: {
    name: 'readerly-docs',
    // The CMS keeps editor sessions here, and Comments its threads. Pages and their history live in the repository.
    // Pin databaseId and namespaceId here after the first deploy creates them: Workers Builds builds from a clean
    // checkout without app/.vitehub/provision.json.
    database: host === 'cloudflare'
      ? { driver: 'cloudflare', databaseName: 'readerly-docs', migrateOnDeploy: true }
      : true,
    kv: host === 'cloudflare'
      ? { driver: 'cloudflare', namespaceName: 'readerly-docs' }
      : true,
    console: true,
  },
  nitro: {
    // The logo files live in the repository's assets/, which scripts/brand.ts writes. The site serves them at /brand.
    publicAssets: [{ dir: fileURLToPath(new URL('../assets', root)), baseURL: '/brand', maxAge: 60 * 60 * 24 }],
    cloudflare: {
      wrangler: {
        workers_dev: false,
      },
    },
  },
  vite: {
    plugins: [{
      name: 'readerly-demo-node-shims',
      enforce: 'pre',
      resolveId: (id, _importer, options) => options?.ssr ? undefined : nodeShim(id),
    }],
    optimizeDeps: {
      rolldownOptions: { plugins: [{ name: 'readerly-demo-node-shims', resolveId: nodeShim }] },
    },
  },
  compatibilityDate: '2026-11-01',
})
