<script setup lang="ts">
// `::readerly-hero`: the headline, the pitch and the install line in the default slot; beside them, a desktop. The
// command (`#code`) sits in an editor window at the back, and a dock opens one window per reader over it: a coding agent
// drawn like Claude Code, a terminal, and a screenshot of GitHub annotating a pull request's diff. `#agent` and
// `#person` are the plain text each reader gets (test/readme.test.ts holds them to the goldens).
import type { VNode } from 'vue'
import { colorPerson } from '~/demo/hero'

const slots = useSlots()

/** The text of a slot's code block: comark renders it as a component whose default slot holds the highlighted lines. */
function textOf(nodes: (VNode | string)[] | undefined): string {
  return (nodes ?? []).map((node) => {
    if (typeof node === 'string') return node
    const children = node.children as unknown
    if (typeof children === 'string') return children
    if (Array.isArray(children)) return textOf(children as (VNode | string)[])
    if (children && typeof (children as { default?: unknown }).default === 'function')
      return textOf((children as { default: () => VNode[] }).default())
    return ''
  }).join('')
}

const read = (name: 'agent' | 'person') => textOf(slots[name]?.()).replace(/\n+$/, '')

// Claude Code shows the command as a Bash tool call, so the agent's output starts under it, without the `$ ` line.
const agentOutput = computed(() => read('agent').split('\n').filter(line => !line.startsWith('$ ')).join('\n'))

// words-with-agents/readerly-demo runs the check.ts above in GitHub Actions; the screenshot is its pull request.
const demoPull = 'https://github.com/words-with-agents/readerly-demo/pull/1/files'
const shotAlt = 'GitHub shows ACME004, Top-level await in a server entry, as a check failure from GitHub Actions under line 3 of src/db.ts in the pull request diff.'

const readers = [
  { id: 'agent', label: 'Coding agent', note: '' },
  { id: 'person', label: 'Terminal', note: 'Color, a why and fix tree, a prompt' },
  { id: 'actions', label: 'GitHub Actions', note: 'Annotations on the diff' },
] as const
type ReaderId = typeof readers[number]['id']
type WindowId = ReaderId | 'code'

const open = ref<ReaderId>('agent')
const front = ref<WindowId>('agent')
/** Set while a change comes from the keyboard: keyboard users move fast, so windows switch without motion. */
const instant = ref(false)

/** The dock: the editor brings check.ts forward; a reader swaps the open reader window and brings it forward. */
function show(id: WindowId, event?: MouseEvent) {
  instant.value = event?.detail === 0
  if (id !== 'code') open.value = id
  front.value = id
}

function raiseOnFocus(id: WindowId) {
  if (front.value === id) return
  instant.value = true
  front.value = id
}

const dock = useTemplateRef<HTMLButtonElement[]>('dock')
const dockIds: WindowId[] = ['code', 'agent', 'person', 'actions']

/** Arrow keys, Home and End move focus along the dock, like a toolbar; Enter or Space opens. */
function onDockKey(event: KeyboardEvent, index: number) {
  const last = dockIds.length - 1
  const next = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[event.key]
  if (next === undefined) return
  event.preventDefault()
  dock.value?.[next]?.focus()
}

// The easter egg: the Claude Code prompt takes input, and answers with one of these.
const quips = [
  'I would, but I\'m a landing page. No tokens were spent.',
  'You\'re absolutely right! (I\'m a <div>.)',
  'Context window: 0 tokens. Vibes: unlimited.',
  'I read that as a person. Want it as --json instead?',
  'Compacting conversation… there was nothing to compact.',
  'Rate limited by the CSS. Try again in never.',
  'I only read stdout. Have you tried `acme check`?',
  'Thought for 0s. Answer: pnpm add readerly.',
  'That needs a real agent. This one is 40 lines of Vue.',
  'Sorry, my exit code is 1 on small talk.',
] as const

const draft = ref('')
const asked = ref('')
const reply = ref('')
const thinking = ref(false)
let lastQuip = -1
let replyTimer: ReturnType<typeof setTimeout> | undefined

function ask() {
  const text = draft.value.trim()
  if (!text) return
  asked.value = text
  draft.value = ''
  reply.value = ''
  thinking.value = true
  let pick = Math.floor(Math.random() * (quips.length - 1))
  if (pick >= lastQuip && lastQuip >= 0) pick++
  lastQuip = pick
  clearTimeout(replyTimer)
  replyTimer = setTimeout(() => {
    thinking.value = false
    reply.value = quips[pick]!
  }, 700)
}

onBeforeUnmount(() => clearTimeout(replyTimer))
</script>

<template>
  <section class="rl-hero">
    <div class="rl-hero-copy">
      <slot />

      <div class="rl-hero-links">
        <UButton to="/guide/installation" color="primary" size="lg" trailing-icon="i-lucide-arrow-right">
          Get started
        </UButton>
        <UButton to="https://github.com/words-with-agents/readerly" target="_blank" color="neutral" variant="outline" size="lg" icon="i-simple-icons-github">
          GitHub
        </UButton>
      </div>
    </div>

    <div class="rl-desk" :class="{ 'is-instant': instant }">
      <!-- The editor stays at the back; clicking it brings it forward, as on a desktop. -->
      <div
        class="rl-win rl-editor"
        :class="{ 'is-front': front === 'code' }"
        @pointerdown="front = 'code'"
        @focusin="raiseOnFocus('code')"
      >
        <div class="rl-bar">
          <span class="rl-lights" aria-hidden="true"><i /><i /><i /></span>
          <span class="rl-title">check.ts</span>
        </div>
        <div class="rl-code">
          <slot name="code" />
        </div>
      </div>

      <!-- The reader windows and the dock, offset down and right so they overlap the editor. -->
      <div class="rl-apps">
        <!-- The three reader windows share one cell, so the desk keeps the tallest one's height and switching never moves
             the page. Each window keeps its own height inside it. The closed ones stay mounted, out of the tab order, so a
             switch can fade one out as the next comes in. -->
        <div
          class="rl-win rl-app rl-dark rl-claude"
          :class="{ 'is-open': open === 'agent', 'is-front': front === 'agent' }"
          :inert="open !== 'agent'"
          role="group"
          aria-label="Coding agent output, in Claude Code"
          @pointerdown="front = 'agent'"
          @focusin="raiseOnFocus('agent')"
        >
          <div class="rl-bar">
            <span class="rl-lights" aria-hidden="true"><i /><i /><i /></span>
            <span class="rl-title">claude — ~/acme</span>
          </div>
          <div class="rl-pane">
            <p class="rl-cc-user">
              &gt; <b>run the checks and fix what's safe</b>
            </p>
            <p><span class="rl-cc-dot" aria-hidden="true">⏺</span> <b>Bash</b>(acme check)</p>
            <div class="rl-cc-result">
              <span aria-hidden="true">⎿</span>
              <pre>{{ agentOutput }}</pre>
            </div>
            <p><span class="rl-cc-dot is-say" aria-hidden="true">⏺</span> Two errors have safe fixes. Running the suggested command.</p>
            <p><span class="rl-cc-dot" aria-hidden="true">⏺</span> <b>Bash</b>(acme check --fix)</p>
            <div class="rl-cc-result">
              <span aria-hidden="true">⎿</span>
              <span class="rl-dim">Running…</span>
            </div>
            <div v-if="asked" aria-live="polite">
              <p class="rl-cc-user">
                &gt; <b>{{ asked }}</b>
              </p>
              <p v-if="thinking" class="rl-cc-thinking">
                <span aria-hidden="true">✻</span> Thinking…
              </p>
              <p v-else>
                <span class="rl-cc-dot is-say" aria-hidden="true">⏺</span> {{ reply }}
              </p>
            </div>
            <form class="rl-cc-box" @submit.prevent="ask">
              <span aria-hidden="true">&gt;</span>
              <input v-model="draft" type="text" aria-label="Message the coding agent" autocomplete="off" spellcheck="false" maxlength="80">
            </form>
            <div class="rl-cc-hint">
              <span>? for shortcuts</span>
              <span><UIcon name="i-simple-icons-claude" class="rl-cc-spark" aria-hidden="true" /> Claude Code</span>
            </div>
          </div>
        </div>

        <div
          class="rl-win rl-app rl-dark"
          :class="{ 'is-open': open === 'person', 'is-front': front === 'person' }"
          :inert="open !== 'person'"
          role="group"
          aria-label="Terminal output"
          @pointerdown="front = 'person'"
          @focusin="raiseOnFocus('person')"
        >
          <div class="rl-bar">
            <span class="rl-lights" aria-hidden="true"><i /><i /><i /></span>
            <span class="rl-title">zsh — ~/acme</span>
          </div>
          <!-- doctor-disable-next-line vue/security/restrict-v-html -- colorPerson escapes the text and adds only its own spans. -->
          <pre class="rl-pane rl-person" v-html="colorPerson(read('person'))" />
        </div>

        <div
          class="rl-win rl-app rl-browser"
          :class="{ 'is-open': open === 'actions', 'is-front': front === 'actions' }"
          :inert="open !== 'actions'"
          role="group"
          aria-label="GitHub Actions annotations"
          @pointerdown="front = 'actions'"
          @focusin="raiseOnFocus('actions')"
        >
          <div class="rl-bar">
            <span class="rl-lights" aria-hidden="true"><i /><i /><i /></span>
            <a class="rl-url" :href="demoPull" target="_blank">github.com/words-with-agents/readerly-demo/pull/1/files</a>
          </div>
          <!-- A screenshot of the real run: readerly-demo runs this check.ts in GitHub Actions on a pull request. -->
          <a class="rl-shot" :href="demoPull" target="_blank">
            <img class="rl-shot-light" src="/github-annotation.png" width="642" height="317" :alt="shotAlt">
            <img class="rl-shot-dark" src="/github-annotation-dark.png" width="642" height="317" :alt="shotAlt">
          </a>
        </div>

        <div class="rl-dock" role="toolbar" aria-label="Windows">
          <template v-for="(id, i) in dockIds" :key="id">
            <span v-if="i === 1" class="rl-dock-sep" aria-hidden="true" />
            <button
              ref="dock"
              type="button"
              :aria-pressed="front === id"
              :aria-label="id === 'code' ? 'check.ts' : readers.find(r => r.id === id)!.label"
              :tabindex="i === 0 ? 0 : -1"
              @click="show(id, $event)"
              @keydown="onDockKey($event, i)"
            >
              <span class="rl-icon" :class="`is-${id}`">
                <UIcon v-if="id === 'code'" name="i-vscode-icons-file-type-vscode" />
                <UIcon v-else-if="id === 'agent'" name="i-simple-icons-claude" />
                <svg v-else-if="id === 'person'" viewBox="0 0 46 46" aria-hidden="true">
                  <rect class="rl-ti-case" width="46" height="46" rx="10.5" />
                  <rect class="rl-ti-screen" x="4" y="5" width="38" height="33" rx="4.5" stroke-width=".8" />
                  <rect class="rl-ti-bar" x="4" y="5" width="38" height="5" rx="2.5" />
                  <path class="rl-ti-prompt" d="M10 17.5l6 4-6 4" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
                  <rect class="rl-ti-cursor" x="19" y="24.5" width="9" height="2.4" rx="1.2" />
                </svg>
                <UIcon v-else name="i-simple-icons-github" />
              </span>
              <span class="rl-tip" aria-hidden="true">{{ id === 'code' ? 'check.ts' : readers.find(r => r.id === id)!.label }}</span>
            </button>
          </template>
        </div>
      </div>

      <p class="rl-caption">
        <span class="rl-notes">
          <span v-for="reader in readers" :key="reader.id" :class="{ 'is-on': open === reader.id }">{{ reader.note }}</span>
        </span>
        <NuxtLink to="#run-it-live">Run it live</NuxtLink>
      </p>
    </div>
  </section>
</template>

<style scoped>
.rl-hero {
  --rl-panel-radius: calc(var(--ui-radius) * 2);
  --rl-ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  /* The dock's app tiles and the Claude Code window keep their apps' own colors in both themes. */
  --rl-term-rule: #222428;
  --rl-term-light: #3b3d41;
  --rl-claude-line: #3a3936;
  --rl-claude-hint: #6b6964;
  --rl-claude-tile: #f5f3ec;
  --rl-code-tile: #fff;
  --rl-github-tile: #0d1117;
  --rl-github-mark: #fff;
  --rl-ti-case: #3f3f43;
  --rl-ti-screen: #0c0c0d;
  --rl-ti-edge: #6d6d72;
  --rl-ti-bar: #3a3a3e;
  --rl-ti-ink: #f4f4f4;

  display: grid;
  grid-template-columns: minmax(0, 1fr);
  row-gap: 3rem;
  width: 100%;
  max-width: 80rem;
  margin-inline: auto;
  padding: 2.5rem 1rem 1rem;
}

@media (min-width: 40rem) {
  .rl-hero {
    padding-inline: 1.5rem;
  }
}

/* Side by side from 75rem: the copy on the left, the desk on the right at the width check.ts needs. */
@media (min-width: 75rem) {
  .rl-hero {
    grid-template-columns: minmax(0, 1fr) 41rem;
    column-gap: 3rem;
    align-items: center;
    padding-block: 1rem 1.5rem;
  }
}

.rl-hero-copy :deep(h1) {
  max-width: 20ch;
  color: var(--ui-text-highlighted);
  font-size: clamp(2.25rem, 4.5vw, 3.25rem);
  font-weight: 600;
  line-height: 1.05;
  letter-spacing: -0.03em;
  text-wrap: balance;
}

.rl-hero-copy > :deep(p) {
  max-width: 60ch;
  margin-top: 1.25rem;
  color: var(--ui-text-muted);
  font-size: 1.125rem;
  text-wrap: pretty;
}

/* The install line sits under the pitch, as wide as a short command needs. */
.rl-hero-copy > :deep(:not(h1, p)) {
  max-width: 36rem;
  margin-top: 1.75rem;
}

/* The hero sits outside the page's .docs-content, which frames code blocks everywhere else, so frame the install line
   the same way, under its package manager tabs. */
.rl-hero :deep(.ct .ck) {
  overflow: visible;
  border-radius: 0 0 var(--rl-panel-radius) var(--rl-panel-radius);
  background: var(--ui-bg-muted);
  box-shadow: inset 0 0 0 1px var(--ui-border);
}

.rl-hero :deep(.ck > pre) {
  margin: 0;
  padding: 0.8rem 0.9rem;
  overflow-x: auto;
  background: transparent !important;
  font-size: 0.8125rem;
  line-height: 1.6;
}

.rl-hero-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-top: 1.75rem;
}

/* The desk: the editor and the reader windows share one cell, with the readers pushed down and right so they overlap
   the editor. The readers set the cell's height; the editor fills it and clips the rest of the file. */
.rl-desk {
  --rl-offset-x: 1rem;
  --rl-offset-y: 11rem;

  display: grid;
  grid-template-columns: minmax(0, 1fr);
  width: 100%;
  max-width: 41rem;
  min-width: 0;
}

@media (min-width: 40rem) {
  .rl-desk {
    --rl-offset-x: 6rem;
    --rl-offset-y: 8rem;
  }
}

.rl-apps {
  grid-area: 1 / 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  margin: var(--rl-offset-y) 0 0 var(--rl-offset-x);
}

.rl-win {
  position: relative;
  z-index: 1;
  overflow: hidden;
  border-radius: calc(var(--ui-radius) * 2.5);
  background: var(--ui-bg);
  box-shadow: 0 0 0 1px var(--ui-border), 0 12px 32px -8px color-mix(in srgb, var(--rl-shadow) 18%, transparent), 0 2px 6px color-mix(in srgb, var(--rl-shadow) 6%, transparent);
}

.rl-win.is-front {
  z-index: 3;
}

.rl-bar {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  height: 2.25rem;
  padding-inline: 0.75rem;
  border-bottom: 1px solid var(--ui-border);
  background: var(--ui-bg-muted);
  font-size: 0.75rem;
}

.rl-lights {
  display: flex;
  gap: 6px;
}

.rl-lights i {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: var(--ui-border-accented);
}

.rl-title {
  flex: 1;
  margin-right: 3rem;
  color: var(--ui-text-muted);
  font-family: var(--font-mono);
  text-align: center;
}

/* The editor */
.rl-editor {
  grid-area: 1 / 1;
  display: flex;
  flex-direction: column;
  /* height: 0 keeps the long file out of the row's size; min-height then fills the row the readers set. */
  height: 0;
  min-height: calc(100% - 3rem);
  margin-right: calc(var(--rl-offset-x) / 2);
}

.rl-code {
  --rl-code-fade: 3rem;

  flex: 1;
  min-height: 0;
  overflow: auto;
  overscroll-behavior-x: contain;
  padding-block-end: var(--rl-code-fade);
  mask-image: linear-gradient(to bottom, #000 calc(100% - var(--rl-code-fade)), transparent);
}

.rl-editor:not(.is-front) {
  cursor: pointer;
}

.rl-code > :deep(*) {
  margin: 0;
}

/* The window frames the code, and its title names the file. */
.rl-code :deep(.ck) {
  border-radius: 0;
  background: var(--ui-bg);
}

.rl-code :deep(.ck > pre) {
  padding: 0.875rem 1rem;
  font-size: 0.75rem;
  line-height: 1.6;
}

/* The reader windows */
.rl-app {
  grid-area: 1 / 1;
  align-self: end;
  z-index: 2;
  display: flex;
  flex-direction: column;
  opacity: 0;
  visibility: hidden;
  transform: translateY(0.5rem) scale(0.98);
  /* They rise out of the dock below them and sink back into it. */
  transform-origin: 50% 100%;
  /* Closing: quicker than opening, and visibility flips only once the fade is done. */
  transition:
    opacity 170ms var(--rl-ease-out),
    transform 170ms var(--rl-ease-out),
    visibility 0s 170ms;
}

.rl-app.is-open {
  opacity: 1;
  visibility: visible;
  transform: none;
  transition:
    opacity 240ms var(--rl-ease-out),
    transform 240ms var(--rl-ease-out),
    visibility 0s;
}

.rl-app:not(.is-open) {
  transform: translateY(1rem) scale(0.96);
}

.is-instant .rl-app {
  transition: none;
}

@media (prefers-reduced-motion: reduce) {
  .rl-app,
  .rl-app:not(.is-open) {
    transform: none;
  }
}

/* The terminals are dark in both themes, like the demo below. */
.rl-dark {
  background: var(--rl-term-bg);
  color: var(--rl-term-ink);
  box-shadow: 0 0 0 1px var(--rl-term-edge), 0 12px 32px -8px color-mix(in srgb, var(--rl-shadow) 28%, transparent), 0 2px 6px color-mix(in srgb, var(--rl-shadow) 8%, transparent);
}

.rl-dark .rl-bar {
  border-bottom-color: var(--rl-term-rule);
  background: color-mix(in oklab, var(--rl-term-bg) 88%, white);
}

.rl-dark .rl-lights i {
  background: var(--rl-term-light);
}

.rl-dark .rl-title {
  color: var(--rl-term-dim);
}

.rl-pane {
  flex: 1;
  margin: 0;
  padding: 0.875rem 1rem;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  line-height: 1.55;
  font-variant-emoji: text;
}

.rl-pane :deep(.rl-bold) {
  color: var(--rl-term-bold);
  font-weight: 600;
}

.rl-pane :deep(.rl-dim),
.rl-dim {
  color: var(--rl-term-dim);
}

.rl-pane :deep(.rl-red) {
  color: var(--rl-term-red);
}

.rl-pane :deep(.rl-yellow) {
  color: var(--rl-term-yellow);
}

.rl-person {
  overflow-x: auto;
  white-space: pre;
}

/* Its longest line is 81 columns: a size down fits it in the window without a scrollbar. */
@media (min-width: 40rem) {
  .rl-person {
    font-size: 0.6875rem;
  }
}

/* Claude Code */
.rl-claude p {
  margin: 0;
}

.rl-claude p + p,
.rl-claude .rl-cc-result + p,
.rl-claude [aria-live] {
  margin-top: 0.75rem;
}

.rl-claude b {
  color: var(--rl-term-bold);
  font-weight: 600;
}

.rl-cc-user {
  color: var(--rl-term-dim);
  overflow-wrap: anywhere;
}

.rl-cc-user b {
  font-weight: 400;
}

.rl-cc-dot {
  color: var(--rl-term-green);
}

.rl-cc-dot.is-say {
  color: var(--rl-term-bold);
}

/* A result hangs under its tool call: `⎿` in a gutter, and wrapped lines keep their indent. */
.rl-cc-result {
  display: grid;
  grid-template-columns: 4ch minmax(0, 1fr);
  padding-left: 2ch;
}

.rl-cc-result > :first-child {
  color: var(--rl-term-dim);
}

.rl-cc-result pre {
  margin: 0;
  font: inherit;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.rl-cc-thinking {
  color: var(--rl-claude);
}

.rl-cc-box {
  display: flex;
  gap: 0.5rem;
  margin-top: 0.875rem;
  padding: 0.4rem 0.625rem;
  border: 1px solid var(--rl-claude-line);
  border-radius: 6px;
}

.rl-cc-box:focus-within {
  border-color: var(--rl-claude-hint);
}

.rl-cc-box > span {
  color: var(--rl-term-bold);
}

.rl-cc-box input {
  flex: 1;
  min-width: 0;
  padding: 0;
  border: 0;
  outline: 0;
  background: none;
  color: var(--rl-term-bold);
  font: inherit;
  caret-color: var(--rl-term-ink);
}

.rl-cc-hint {
  display: flex;
  justify-content: space-between;
  margin-top: 0.25rem;
  padding-inline: 2px;
  color: var(--rl-claude-hint);
  font-size: 0.6875rem;
}

.rl-cc-spark {
  width: 0.75rem;
  height: 0.75rem;
  color: var(--rl-claude);
  vertical-align: -1px;
}

/* GitHub follows the site's theme: it lives on a web page, not in a terminal. */
.rl-browser {
  background: var(--ui-bg-elevated);
}

.rl-url {
  flex: 1;
  min-width: 0;
  margin-right: 2.5rem;
  padding: 2px 10px;
  border-radius: 6px;
  background: var(--ui-bg);
  box-shadow: inset 0 0 0 1px var(--ui-border);
  color: var(--ui-text-muted);
  font-family: var(--font-mono);
  font-size: 0.6875rem;
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* The screenshot fills the window; GitHub follows the site's theme, so each theme gets its own. */
.rl-shot {
  display: block;
}

.rl-shot img {
  display: block;
  width: 100%;
  height: auto;
}

.rl-shot img.rl-shot-dark,
:root.dark .rl-shot img.rl-shot-light {
  display: none;
}

:root.dark .rl-shot img.rl-shot-dark {
  display: block;
}

/* With no theme picked yet, the site follows the system, as readerly.css does. */
@media (prefers-color-scheme: dark) {
  :root:not(.light):not(.dark) .rl-shot img.rl-shot-light {
    display: none;
  }

  :root:not(.light):not(.dark) .rl-shot img.rl-shot-dark {
    display: block;
  }
}

/* The dock */
.rl-dock {
  grid-area: 2 / 1;
  justify-self: center;
  position: relative;
  z-index: 4;
  display: flex;
  gap: 0.5rem;
  margin-top: -2.25rem;
  padding: 0.5rem 0.625rem 0.625rem;
  border-radius: 1.125rem;
  background: color-mix(in oklab, var(--ui-bg-elevated) 72%, transparent);
  backdrop-filter: blur(16px) saturate(1.4);
  box-shadow: 0 0 0 1px var(--ui-border), 0 10px 30px -6px color-mix(in srgb, var(--rl-shadow) 25%, transparent);
}

.rl-dock-sep {
  width: 1px;
  margin: 0.25rem 0.125rem;
  background: var(--ui-border-accented);
}

.rl-dock button {
  position: relative;
  display: grid;
  justify-items: center;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;
}

.rl-icon {
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 0.7rem;
  box-shadow: 0 1px 2px color-mix(in srgb, var(--rl-shadow) 20%, transparent), inset 0 0 0 1px color-mix(in srgb, var(--rl-shadow) 6%, transparent);
  transition: transform 150ms var(--rl-ease-out);
}

.rl-icon > :deep(.iconify) {
  width: 1.75rem;
  height: 1.75rem;
}

.rl-icon.is-code {
  background: var(--rl-code-tile);
}

.rl-icon.is-agent {
  background: var(--rl-claude-tile);
  color: var(--rl-claude);
}

.rl-icon.is-person svg {
  width: 100%;
  height: 100%;
}

/* The Terminal app's icon, in its own colors. */
.rl-ti-case {
  fill: var(--rl-ti-case);
}

.rl-ti-screen {
  fill: var(--rl-ti-screen);
  stroke: var(--rl-ti-edge);
}

.rl-ti-bar {
  fill: var(--rl-ti-bar);
}

.rl-ti-prompt {
  stroke: var(--rl-ti-ink);
}

.rl-ti-cursor {
  fill: var(--rl-ti-ink);
}

.rl-icon.is-actions {
  background: var(--rl-github-tile);
  color: var(--rl-github-mark);
}

@media (hover: hover) and (pointer: fine) {
  .rl-dock button:hover .rl-icon {
    transform: translateY(-3px) scale(1.06);
  }
}

.rl-dock button:active .rl-icon {
  transform: scale(0.96);
}

.rl-dock button:focus-visible {
  outline: none;
}

.rl-dock button:focus-visible .rl-icon {
  outline: 2px solid var(--rl-signal);
  outline-offset: 2px;
}

/* The frontmost window's icon gets a dot under it, as on a Mac. */
.rl-dock button::after {
  content: "";
  position: absolute;
  bottom: -6px;
  width: 4px;
  height: 4px;
  border-radius: 50%;
}

.rl-dock button[aria-pressed="true"]::after {
  background: var(--ui-text-highlighted);
}

.rl-tip {
  position: absolute;
  bottom: calc(100% + 0.75rem);
  padding: 0.2rem 0.5rem;
  border-radius: 6px;
  background: var(--ui-bg-inverted);
  color: var(--ui-bg);
  font-size: 0.75rem;
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
  transition: opacity 125ms ease;
}

.rl-dock button:focus-visible .rl-tip {
  opacity: 1;
}

@media (hover: hover) and (pointer: fine) {
  .rl-dock button:hover .rl-tip {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .rl-icon {
    transition: none;
  }

  .rl-dock button:hover .rl-icon {
    transform: none;
  }
}

.rl-caption {
  grid-area: 2 / 1;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.25rem 1rem;
  margin: 0.75rem 0 0 var(--rl-offset-x);
  color: var(--ui-text-muted);
  font-size: 0.8125rem;
}

.rl-notes {
  display: grid;
  min-width: 0;
}

.rl-notes > span {
  grid-area: 1 / 1;
  visibility: hidden;
}

.rl-notes > .is-on {
  visibility: visible;
}

.rl-caption a {
  color: var(--ui-text-highlighted);
  font-weight: 500;
  text-decoration: underline;
  text-decoration-color: var(--ui-border-accented);
  text-underline-offset: 3px;
}

.rl-caption a:hover {
  text-decoration-color: currentColor;
}
</style>
