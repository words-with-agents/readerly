<script setup lang="ts">
// `::readerly-demo`: the `acme check` command from the golden tests, run in the browser through readerly's own
// createOut for the reader you pick. The output pane shows the bytes it writes, stdout and stderr in order; the side
// panel shows the profile's `why` for each decision. A terminal run stops at the real confirm prompt until you answer.
import type { Run, RunHandle, Scenario } from '~/demo/run'
import { copy } from '~/demo/copy'
import { ansiToHtml, runCheck } from '~/demo/run'

type ReaderId = keyof typeof copy.readers
const readerIds = Object.keys(copy.readers) as ReaderId[]

// A coding agent by the strong marker Claude Code sets in the environment of the commands it runs (src/registry.ts).
const agentEnv = { CLAUDECODE: '1' }
const reader = ref<ReaderId>('terminal')

const terminalEnv = { TERM: 'xterm-256color' }

const scenario = computed<Scenario & { shown: Record<string, string>, pipe?: boolean }>(() => {
  const argv: string[] = []
  const tty = { stdoutTTY: true, stderrTTY: true, stdinTTY: true }
  const off = { stdoutTTY: false, stderrTTY: false, stdinTTY: false }
  const base = { more: 0 }
  switch (reader.value) {
    case 'agent':
      return { ...base, ...off, env: { ...agentEnv }, argv, shown: agentEnv }
    case 'actions': {
      const env = { CI: 'true', GITHUB_ACTIONS: 'true' }
      return { ...base, ...off, env, argv, shown: env }
    }
    case 'pipe':
      return { ...base, ...tty, stdoutTTY: false, env: terminalEnv, argv, shown: {}, pipe: true }
    case 'json':
    case 'jsonl':
      return { ...base, ...tty, env: terminalEnv, argv: ['--format', reader.value, ...argv], shown: {} }
    default:
      return { ...base, ...tty, env: terminalEnv, argv, shown: {} }
  }
})

const commandLine = computed(() => {
  const env = Object.entries(scenario.value.shown).map(([k, v]) => `${k}=${v}`)
  return [...env, 'acme check', ...scenario.value.argv, ...(scenario.value.pipe ? ['| cat'] : [])].join(' ')
})

const run = shallowRef<Run>()
let handle: RunHandle | undefined
let generation = 0

function start() {
  handle?.cancel()
  const id = ++generation
  run.value = undefined
  handle = runCheck(scenario.value, (next) => {
    if (id === generation) run.value = next
  })
}

onMounted(() => {
  start()
  watch(scenario, start)
})
onBeforeUnmount(() => handle?.cancel())

const chunks = computed(() => (run.value?.writes ?? [])
  .map(w => ({ stream: w.stream, html: ansiToHtml(w.text) })))

const prompting = computed(() => run.value?.prompting === true)
const pane = ref<HTMLElement>()

function answer(line: string) {
  handle?.answer(line)
}

function onKey(event: KeyboardEvent) {
  if (!prompting.value) return
  const line = { y: 'y', Y: 'y', n: 'n', N: 'n', Enter: '' }[event.key]
  if (line === undefined) return
  event.preventDefault()
  answer(line)
}

// Keep the newest line in view, as a terminal does.
watch(chunks, () => nextTick(() => {
  if (pane.value) pane.value.scrollTop = pane.value.scrollHeight
}))

const profile = computed(() => run.value?.profile)
const whyRows = computed(() => {
  const p = profile.value
  if (!p) return []
  const d = p.detection
  return [
    { key: 'reader', value: d.reader, why: d.agent ? `${d.reason} · ${d.agent.id}` : d.reason },
    { key: 'format', value: p.format, why: p.why.format },
    { key: 'color', value: p.color ? 'on' : 'off', why: p.why.color },
    { key: 'interactive', value: p.interactive ? 'on' : 'off', why: p.why.interactive },
    { key: 'budget', value: Number.isFinite(p.budget) ? `${p.budget.toLocaleString('en-US')} chars` : 'none', why: p.why.budget },
  ] as const
})
const exitCode = computed(() => run.value?.exitCode)
</script>

<template>
  <!-- The heading above this demo was `Run it as each reader`; the id keeps links to its old anchor working. -->
  <section id="run-it-as-each-reader" class="rl-demo" :aria-label="copy.label">
    <div class="rl-demo-readers" role="radiogroup" :aria-label="copy.readersLabel">
      <button
        v-for="id in readerIds"
        :key="id"
        type="button"
        role="radio"
        class="rl-demo-reader"
        :aria-checked="reader === id"
        @click="reader = id"
      >
        <span class="rl-demo-reader-label">{{ copy.readers[id].label }}</span>
        <span class="rl-demo-reader-hint">{{ copy.readers[id].hint }}</span>
      </button>
    </div>

    <div class="rl-demo-body">
      <div class="rl-demo-term">
        <div class="rl-demo-bar">
          <code class="rl-demo-cmd"><span class="rl-dim">$</span> {{ commandLine }}</code>
        </div>
        <pre
          ref="pane"
          class="rl-demo-out"
          :tabindex="prompting ? 0 : -1"
          aria-live="polite"
          @keydown="onKey"
        ><template v-for="(chunk, i) in chunks" :key="i"><span :class="`rl-s-${chunk.stream}`" v-html="chunk.html" /></template><span v-if="!run" class="rl-dim">{{ copy.running }}</span><span v-if="prompting" class="rl-demo-caret" aria-hidden="true" /></pre>
        <div v-if="prompting" class="rl-demo-prompt" role="group" :aria-label="copy.promptLabel">
          <span>{{ copy.promptDone }}</span>
          <UButton size="xs" color="primary" @click="answer('y')">
            {{ copy.promptYes }}
          </UButton>
          <UButton size="xs" color="neutral" variant="soft" @click="answer('n')">
            {{ copy.promptNo }}
          </UButton>
          <UButton size="xs" color="neutral" variant="outline" @click="answer('')">
            {{ copy.promptEnter }}
          </UButton>
        </div>
      </div>

      <aside class="rl-demo-side">
        <h3 class="rl-demo-why-title">
          {{ copy.whyTitle }}
        </h3>
        <dl class="rl-demo-why">
          <template v-for="row in whyRows" :key="row.key">
            <dt>{{ copy.why[row.key] }}</dt>
            <dd><code>{{ row.value }}</code> <span>{{ row.why }}</span></dd>
          </template>
          <template v-if="exitCode !== undefined">
            <dt>{{ copy.why.exit }}</dt>
            <dd><code>{{ exitCode }}</code> <span>{{ copy.exitMeaning[exitCode] }}</span></dd>
          </template>
        </dl>
      </aside>
    </div>
    <p class="rl-demo-foot">
      {{ copy.footnote }}
    </p>
  </section>
</template>

<style scoped>
.rl-demo {
  --rl-demo-border: var(--ui-border);
  width: 100%;
  max-width: 64rem;
  margin: 1.5rem auto 2.5rem;
  padding-inline: 1rem;
  scroll-margin-top: calc(var(--ui-header-height, 4rem) + 1.5rem);
}

@media (min-width: 40rem) {
  .rl-demo {
    padding-inline: 1.5rem;
  }
}

.rl-demo-readers {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr));
  gap: 0.5rem;
  margin-bottom: 0.75rem;
}

.rl-demo-reader {
  display: flex;
  flex-direction: column;
  gap: 0.125rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--rl-demo-border);
  border-radius: calc(var(--ui-radius) * 1.5);
  background: var(--ui-bg);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s, background-color 0.15s;
}

@media (hover: hover) {
  .rl-demo-reader:hover {
    border-color: var(--ui-border-accented);
  }
}

.rl-demo-reader[aria-checked="true"] {
  border-color: var(--rl-signal);
  background: color-mix(in oklab, var(--rl-signal) 7%, var(--ui-bg));
}

.rl-demo-reader-label {
  color: var(--ui-text-highlighted);
  font-size: 0.875rem;
  font-weight: 600;
}

.rl-demo-reader-hint {
  color: var(--ui-text-muted);
  font-size: 0.75rem;
}

.rl-demo-body {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1rem;
}

@media (min-width: 64rem) {
  .rl-demo-body {
    grid-template-columns: minmax(0, 1fr) 17rem;
  }
}

.rl-demo-term {
  display: flex;
  flex-direction: column;
  min-width: 0;
  overflow: hidden;
  border: 1px solid #26292d;
  border-radius: calc(var(--ui-radius) * 2);
  background: var(--rl-term-bg);
  color: var(--rl-term-ink);
}

.rl-demo-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.5rem 0.75rem;
  border-bottom: 1px solid #26292d;
}

.rl-demo-cmd {
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--rl-term-bold);
  font-family: var(--font-mono);
  font-size: 0.8125rem;
}

.rl-demo-out {
  height: 26rem;
  margin: 0;
  padding: 0.875rem 1rem;
  overflow: auto;
  font-family: var(--font-mono);
  font-size: 0.8125rem;
  line-height: 1.55;
  white-space: pre;
  font-variant-emoji: text;
  outline: none;
}

.rl-demo-out:focus-visible {
  box-shadow: inset 0 0 0 2px var(--rl-term-cyan);
}

/* stderr in the same pane, marked so you can tell the streams apart. */
.rl-s-stderr {
  background: rgb(227 179 65 / 9%);
  box-shadow: inset 2px 0 0 rgb(227 179 65 / 55%);
}

.rl-s-echo {
  color: var(--rl-term-cyan);
}

.rl-demo-out :deep(.rl-bold) {
  color: var(--rl-term-bold);
  font-weight: 600;
}

.rl-demo-out :deep(.rl-dim),
.rl-dim {
  color: var(--rl-term-dim);
}

.rl-demo-out :deep(.rl-red) {
  color: var(--rl-term-red);
}

.rl-demo-out :deep(.rl-yellow) {
  color: var(--rl-term-yellow);
}

.rl-demo-out :deep(.rl-green) {
  color: var(--rl-term-green);
}

.rl-demo-out :deep(.rl-cyan) {
  color: var(--rl-term-cyan);
}

.rl-demo-caret {
  display: inline-block;
  width: 0.55em;
  height: 1.1em;
  vertical-align: text-bottom;
  background: var(--rl-term-ink);
}

@media (prefers-reduced-motion: no-preference) {
  .rl-demo-caret {
    animation: rl-blink 1.1s steps(1) infinite;
  }
}

@keyframes rl-blink {
  50% {
    opacity: 0;
  }
}

.rl-demo-prompt {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 0.75rem;
  border-top: 1px solid #26292d;
  color: var(--rl-term-ink);
  font-size: 0.8125rem;
}

.rl-demo-prompt span {
  margin-right: auto;
}

.rl-demo-side {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  font-size: 0.875rem;
}

.rl-demo-why-title {
  color: var(--ui-text-highlighted);
  font-size: 0.8125rem;
  font-weight: 600;
}

.rl-demo-why {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 0.375rem 0.75rem;
  margin: 0;
}

.rl-demo-why dt {
  color: var(--ui-text-muted);
}

.rl-demo-why dd {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
}

.rl-demo-why dd code {
  color: var(--ui-text-highlighted);
  font-family: var(--font-mono);
  font-size: 0.8125rem;
}

.rl-demo-why dd span {
  display: block;
  color: var(--ui-text-muted);
  font-size: 0.75rem;
}

.rl-demo-foot {
  margin-top: 0.75rem;
  color: var(--ui-text-muted);
  font-size: 0.8125rem;
}
</style>
