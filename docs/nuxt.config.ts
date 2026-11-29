import { cp, mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const root = new URL('./', import.meta.url)
const repo = new URL('../', root)
const generated = new URL('.generated/public/', root)

// The brand files, from assets/ where the README takes them, so the site and the README can't drift apart.
const brand = ['logo.svg', 'logo-dark.svg', 'favicon.svg', 'logo-mark.svg', 'logo-mark-dark.svg', 'logo-mark-small.svg', 'logo-mark-small-dark.svg']

// The landing demo runs readerly's own src/ in the browser. Three modules import Node built-ins; in the client build
// they resolve to the shims in app/demo/. The server build never runs the demo.
const shims: Record<string, string> = {
  'node:util': 'node-util',
  'node:readline': 'node-readline',
  'node:fs/promises': 'node-fs',
}
const shim = (id: string) => shims[id] ? fileURLToPath(new URL(`app/demo/${shims[id]}.ts`, root)) : undefined

export default defineNuxtConfig({
  modules: [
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
  docs: {
    site: {
      name: 'readerly',
      url: 'https://readerly.loadsheet.dev',
      description: 'Reader-aware output for CLIs: one command, shaped for a person, a coding agent, CI, a pipe or a program.',
      logo: { light: '/logo-mark-small.svg', dark: '/logo-mark-small-dark.svg' },
    },
    start: {
      section: 'guide',
      links: [
        { label: 'Guide', to: '/guide' },
        { label: 'Integrations', to: '/integrations' },
        { label: 'API', to: '/guide/api' },
      ],
    },
    github: { repo: 'loadsheet/readerly', dir: 'docs/content' },
    seoAudit: 'error',
    parser: 'parser.ts',
  },
  vitehub: {
    name: 'readerly-docs',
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
