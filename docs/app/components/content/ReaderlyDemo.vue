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

// Keep the newest line in view, as a terminal does. GitHub opens a log at its first line.
watch(chunks, () => nextTick(() => {
  if (pane.value && reader.value !== 'actions') pane.value.scrollTop = pane.value.scrollHeight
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
const done = computed(() => exitCode.value !== undefined)

const envLine = computed(() => Object.entries(scenario.value.shown).map(([k, v]) => `${k}=${v}`).join(' '))

// The agent and CI readers get no color, so their panes draw the plain bytes in their own chrome.
// eslint-disable-next-line no-control-regex
const plain = computed(() => (run.value?.writes ?? []).filter(w => w.stream !== 'echo').map(w => w.text).join('').replace(/\x1B\[[\d;]*m/g, '').replace(/\n+$/, ''))

interface Annotation { kind: 'error' | 'warning' | 'notice', title?: string, file?: string, line?: string, message: string }
interface LogLine { kind: 'plain' | Annotation['kind'], text: string }

// GitHub reads `::error file=…,line=…::message` from the log: the log shows `Error: message`, and the run lists it under
// Annotations.
const command = /^::(error|warning|notice)(?: ([^:]*))?::(.*)$/
const github = computed(() => {
  const lines: LogLine[] = []
  const annotations: Annotation[] = []
  for (const text of plain.value ? plain.value.split('\n') : []) {
    const match = command.exec(text)
    if (!match) {
      lines.push({ kind: 'plain', text })
      continue
    }
    const kind = match[1] as Annotation['kind']
    const props = Object.fromEntries((match[2] ?? '').split(',').filter(Boolean).map(pair => pair.split('=') as [string, string]))
    annotations.push({ kind, title: props.title, file: props.file, line: props.line, message: match[3]! })
    lines.push({ kind, text: match[3]! })
  }
  if (done.value && exitCode.value !== 0) lines.push({ kind: 'error', text: copy.actions.exited(exitCode.value!) })
  const errors = annotations.filter(a => a.kind === 'error').length
  return { lines, annotations, count: copy.actions.count(errors, annotations.length - errors) }
})

const status = computed(() => !done.value ? 'running' : exitCode.value === 0 ? 'passed' : 'failed')
const statusIcon = { running: 'i-lucide-loader-circle', passed: 'i-lucide-circle-check', failed: 'i-lucide-circle-x' } as const
const logPrefix = { plain: '', error: 'Error: ', warning: 'Warning: ', notice: 'Notice: ' } as const

/** How the side panel colors a value: green for on or exit 0, red for a failure, yellow for a usage error. */
function tone(key: string, value: string): string {
  if (key === 'reader') return 'signal'
  if (value === 'on' || (key === 'exit' && value === '0')) return 'green'
  if (key === 'exit') return value === '2' ? 'yellow' : 'red'
  return 'neutral'
}
</script>

<template>
  <!-- The heading above this demo was `Run it as each reader`; the id keeps links to its old anchor working. -->
  <section id="run-it-as-each-reader" class="rl-demo" :aria-label="copy.label">
    <div class="rl-demo-readers" role="radiogroup" data-motion="none" :aria-label="copy.readersLabel">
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
      <!-- A coding agent: Claude Code runs the command as a Bash tool call and shows its output under it. -->
      <div v-if="reader === 'agent'" class="rl-demo-panel rl-demo-term" role="group" :aria-label="copy.agent.label">
        <div class="rl-demo-bar">
          <span class="rl-demo-title"><UIcon name="i-simple-icons-claude" class="rl-cc-spark" aria-hidden="true" /> {{ copy.agent.title }}</span>
          <code class="rl-demo-env">{{ envLine }}</code>
        </div>
        <div ref="pane" class="rl-demo-scroll rl-cc" aria-live="polite">
          <p class="rl-cc-user">
            &gt; <span>{{ copy.agent.ask }}</span>
          </p>
          <p><span class="rl-cc-dot" :class="{ 'is-failed': status === 'failed' }" aria-hidden="true">⏺</span> <b>Bash</b>(acme check)</p>
          <div class="rl-cc-result">
            <span aria-hidden="true">⎿</span>
            <pre><span v-if="status === 'failed'" class="rl-red">{{ copy.agent.failed(exitCode!) }}
</span>{{ plain }}<span v-if="!run" class="rl-dim">{{ copy.running }}</span></pre>
          </div>
          <p v-if="done">
            <span class="rl-cc-dot is-say" aria-hidden="true">⏺</span> {{ copy.agent.reply }}
          </p>
        </div>
      </div>

      <!-- GitHub Actions: the job's log, as GitHub draws it, and the annotations it made from the log. -->
      <div v-else-if="reader === 'actions'" class="rl-demo-panel rl-gh" role="group" :aria-label="copy.actions.label">
        <div class="rl-gh-head">
          <UIcon :name="statusIcon[status]" class="rl-gh-status" :class="`is-${status}`" aria-hidden="true" />
          <span class="rl-gh-job">
            <b>{{ copy.actions.job }}</b>
            <span>{{ copy.actions[status] }}</span>
          </span>
          <code class="rl-demo-env">{{ envLine }}</code>
        </div>
        <div class="rl-gh-step">
          <UIcon name="i-lucide-chevron-down" aria-hidden="true" />
          <UIcon :name="statusIcon[status]" class="rl-gh-status" :class="`is-${status}`" aria-hidden="true" />
          <span>{{ copy.actions.step }}</span>
          <span class="rl-gh-time">{{ done ? '1s' : '' }}</span>
        </div>
        <div ref="pane" class="rl-demo-scroll rl-gh-log" aria-live="polite">
          <div v-for="(line, i) in github.lines" :key="i" class="rl-gh-line" :class="`is-${line.kind}`">
            <span class="rl-gh-n" aria-hidden="true">{{ i + 1 }}</span>
            <span><b v-if="logPrefix[line.kind]">{{ logPrefix[line.kind] }}</b>{{ line.text }}</span>
          </div>
          <span v-if="!run" class="rl-gh-line"><span class="rl-gh-n" /><span class="rl-dim">{{ copy.running }}</span></span>
        </div>
        <div v-if="github.annotations.length" class="rl-gh-notes">
          <p class="rl-gh-notes-head">
            <b>{{ copy.actions.annotations }}</b> <span>{{ github.count }}</span>
          </p>
          <ul>
            <li v-for="(a, i) in github.annotations" :key="i">
              <UIcon :name="a.kind === 'error' ? 'i-lucide-circle-x' : 'i-lucide-triangle-alert'" class="rl-gh-status" :class="a.kind === 'error' ? 'is-failed' : 'is-warning'" aria-hidden="true" />
              <span class="rl-gh-note">
                <b>{{ a.title ?? copy.actions.job }}</b>
                <span>{{ a.message }}</span>
                <span class="rl-gh-loc">{{ a.file }}#L{{ a.line }}</span>
              </span>
            </li>
          </ul>
        </div>
      </div>

      <div v-else class="rl-demo-panel rl-demo-term">
        <div class="rl-demo-bar">
          <code class="rl-demo-cmd"><span class="rl-dim">$</span> {{ commandLine }}</code>
        </div>
        <pre
          ref="pane"
          class="rl-demo-scroll rl-demo-out"
          :tabindex="prompting ? 0 : -1"
          aria-live="polite"
          @keydown="onKey"
        ><!-- doctor-disable-next-line vue/security/restrict-v-html -- ansiToHtml escapes the text and adds only its own spans. --><template
          v-for="(chunk, i) in chunks" :key="i"><span :class="`rl-s-${chunk.stream}`" v-html="chunk.html" /></template><span v-if="!run" class="rl-dim">{{ copy.running }}</span><span v-if="prompting" class="rl-demo-caret" aria-hidden="true" /></pre>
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
          <div v-for="row in whyRows" :key="row.key" class="rl-why-row">
            <dt>{{ copy.why[row.key] }}</dt>
            <dd class="rl-why-value" :data-tone="tone(row.key, row.value)">
              {{ row.value }}
            </dd>
            <dd class="rl-why-reason">
              {{ row.why }}
            </dd>
          </div>
          <div v-if="exitCode !== undefined" class="rl-why-row">
            <dt>{{ copy.why.exit }}</dt>
            <dd class="rl-why-value" :data-tone="tone('exit', String(exitCode))">
              {{ exitCode }}
            </dd>
            <dd class="rl-why-reason">
              {{ copy.exitMeaning[exitCode] }}
            </dd>
          </div>
        </dl>
      </aside>
    </div>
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

/* Every reader's pane has one height, so switching readers never moves the page. */
.rl-demo-panel {
  display: flex;
  flex-direction: column;
  height: 29rem;
  min-width: 0;
  overflow: hidden;
  border-radius: calc(var(--ui-radius) * 2);
}

.rl-demo-scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.rl-demo-term {
  border: 1px solid var(--rl-term-edge);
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
  border-bottom: 1px solid var(--rl-term-edge);
}

.rl-demo-title {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  color: var(--rl-term-dim);
  font-size: 0.75rem;
}

/* The environment that tells readerly who is reading. */
.rl-demo-env {
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--rl-term-dim);
  font-family: var(--font-mono);
  font-size: 0.75rem;
}

.rl-demo-cmd {
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--rl-term-bold);
  font-family: var(--font-mono);
  font-size: 0.8125rem;
}

.rl-demo-out {
  margin: 0;
  padding: 0.875rem 1rem;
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
  background: color-mix(in srgb, var(--rl-term-yellow) 9%, transparent);
  box-shadow: inset 2px 0 0 color-mix(in srgb, var(--rl-term-yellow) 55%, transparent);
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
  border-top: 1px solid var(--rl-term-edge);
  color: var(--rl-term-ink);
  font-size: 0.8125rem;
}

.rl-demo-prompt span {
  margin-right: auto;
}

/* Claude Code */
.rl-cc {
  padding: 0.875rem 1rem;
  font-family: var(--font-mono);
  font-size: 0.8125rem;
  line-height: 1.55;
}

.rl-cc p {
  margin: 0;
}

.rl-cc p + p,
.rl-cc-result + p {
  margin-top: 0.75rem;
}

.rl-cc b {
  color: var(--rl-term-bold);
  font-weight: 600;
}

.rl-cc-user {
  color: var(--rl-term-dim);
}

.rl-cc-dot {
  color: var(--rl-term-green);
}

.rl-cc-dot.is-failed {
  color: var(--rl-term-red);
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

.rl-cc .rl-red {
  color: var(--rl-term-red);
}

.rl-cc-spark {
  width: 0.875rem;
  height: 0.875rem;
  color: var(--rl-claude);
}

/* GitHub Actions, in GitHub's dark theme: its job logs are dark on either site theme. */
.rl-gh {
  --gh-bg: #0d1117;
  --gh-head: #161b22;
  --gh-border: #30363d;
  --gh-ink: #e6edf3;
  --gh-muted: #8d96a0;
  --gh-red: #f85149;
  --gh-yellow: #d29922;
  --gh-green: #3fb950;
  --gh-link: #4493f8;
  border: 1px solid var(--gh-border);
  background: var(--gh-bg);
  color: var(--gh-ink);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
  font-size: 0.875rem;
}

.rl-gh-head {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  padding: 0.75rem 1rem;
  border-bottom: 1px solid var(--gh-border);
  background: var(--gh-head);
}

.rl-gh-job {
  display: flex;
  flex-direction: column;
  margin-right: auto;
  line-height: 1.3;
}

.rl-gh-job > span {
  color: var(--gh-muted);
  font-size: 0.75rem;
}

.rl-gh .rl-demo-env {
  color: var(--gh-muted);
  text-align: right;
}

.rl-gh-status {
  flex: none;
  width: 1rem;
  height: 1rem;
}

.rl-gh-status.is-failed {
  color: var(--gh-red);
}

.rl-gh-status.is-passed {
  color: var(--gh-green);
}

.rl-gh-status.is-warning,
.rl-gh-status.is-running {
  color: var(--gh-yellow);
}

@media (prefers-reduced-motion: no-preference) {
  .rl-gh-status.is-running {
    animation: rl-spin 1s linear infinite;
  }
}

@keyframes rl-spin {
  to {
    transform: rotate(360deg);
  }
}

.rl-gh-step {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem 1rem;
  font-weight: 600;
}

.rl-gh-step > :first-child {
  color: var(--gh-muted);
}

.rl-gh-time {
  margin-left: auto;
  color: var(--gh-muted);
  font-size: 0.75rem;
  font-weight: 400;
}

.rl-gh-log {
  padding-bottom: 0.5rem;
  font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
  font-size: 0.75rem;
  line-height: 1.65;
}

.rl-gh-line {
  display: grid;
  grid-template-columns: 4rem minmax(0, 1fr);
  padding-right: 1rem;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.rl-gh-n {
  padding-right: 1rem;
  color: var(--gh-muted);
  text-align: right;
  user-select: none;
}

.rl-gh-line.is-error {
  color: var(--gh-red);
}

.rl-gh-line.is-warning {
  color: var(--gh-yellow);
}

.rl-gh-line b {
  font-weight: 600;
}

.rl-gh-notes {
  padding: 0.75rem 1rem;
  border-top: 1px solid var(--gh-border);
  background: var(--gh-head);
}

.rl-gh-notes-head {
  margin: 0 0 0.5rem;
}

.rl-gh-notes-head span {
  color: var(--gh-muted);
  font-size: 0.75rem;
}

.rl-gh-notes ul {
  display: grid;
  gap: 0.375rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.rl-gh-notes li {
  display: flex;
  gap: 0.5rem;
  font-size: 0.8125rem;
}

.rl-gh-notes li .rl-gh-status {
  margin-top: 0.125rem;
}

.rl-gh-note {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  column-gap: 0.5rem;
  min-width: 0;
}

.rl-gh-loc {
  margin-left: auto;
  color: var(--gh-link);
  font-size: 0.75rem;
  line-height: 1.6;
}

/* Why this output: one row per decision, the value as a chip and the reason under it. */
.rl-demo-side {
  align-self: start;
  padding: 1rem;
  border: 1px solid var(--ui-border);
  border-radius: calc(var(--ui-radius) * 2);
  background: var(--ui-bg-elevated);
}

.rl-demo-why-title {
  margin-bottom: 0.25rem;
  color: var(--ui-text-highlighted);
  font-size: 0.875rem;
  font-weight: 600;
}

.rl-demo-why {
  margin: 0;
}

.rl-why-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.25rem 0.75rem;
  padding: 0.625rem 0;
}

.rl-why-row + .rl-why-row {
  border-top: 1px solid var(--ui-border);
}

.rl-why-row dt {
  color: var(--ui-text-highlighted);
  font-size: 0.8125rem;
  font-weight: 500;
}

.rl-why-row dd {
  margin: 0;
}

.rl-why-value {
  --tone: var(--ui-text-muted);
  padding: 0.0625rem 0.5rem;
  border-radius: 999px;
  background: color-mix(in oklab, var(--tone) 12%, transparent);
  color: var(--ui-text-highlighted);
  font-family: var(--font-mono);
  font-size: 0.75rem;
  font-weight: 500;
}

.rl-why-value[data-tone="signal"] {
  --tone: var(--rl-signal);
}

.rl-why-value[data-tone="green"] {
  --tone: var(--rl-green);
}

.rl-why-value[data-tone="red"] {
  --tone: var(--rl-red);
}

.rl-why-value[data-tone="yellow"] {
  --tone: var(--rl-yellow);
}

.rl-why-reason {
  grid-column: 1 / -1;
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--ui-text-muted);
  font-size: 0.75rem;
  line-height: 1.45;
}
</style>
