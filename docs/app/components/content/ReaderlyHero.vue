<script setup lang="ts">
// `::readerly-hero`: the headline, the pitch and the install line in the default slot; beside them, a desktop. The
// command (`#code`) sits in an editor window at the back, and a dock opens one window per reader over it: a coding agent
// drawn like Claude Code, a terminal, and a screenshot of GitHub annotating a pull request's diff. `#agent` and
// `#person` are the plain text each reader gets (test/readme.test.ts holds them to the goldens).
import { isVNode } from 'vue'
import { colorPerson } from '~/demo/hero'

const slots = useSlots()

/** The text of a slot's code block: comark renders it as a component whose default slot holds the highlighted lines. */
function textOf(nodes: unknown[] | undefined): string {
  return (nodes ?? []).map((node) => {
    if (typeof node === 'string') return node
    if (!isVNode(node)) return ''
    const { children } = node
    if (typeof children === 'string') return children
    if (Array.isArray(children)) return textOf(children)
    if (children && 'default' in children && typeof children.default === 'function') return textOf(children.default())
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
function readerLabel(id: ReaderId) { return readers.find(reader => reader.id === id)?.label }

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
          Quick start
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
              <input v-model="draft" type="text" aria-label="Message the demo agent" autocomplete="off" spellcheck="false" maxlength="80">
            </form>
            <div class="rl-cc-hint">
              <span>Type a message, then press Enter</span>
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
              :aria-label="id === 'code' ? 'check.ts' : readerLabel(id)"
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
              <span class="rl-tip" aria-hidden="true">{{ id === 'code' ? 'check.ts' : readerLabel(id) }}</span>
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

<style scoped src="./ReaderlyHero.css"></style>
