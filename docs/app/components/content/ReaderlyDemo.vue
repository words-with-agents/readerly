<script setup lang="ts">
// `::readerly-demo`: the `acme check` command from the golden tests, run in the browser through readerly's own
// createOut for the reader you pick. The output pane shows the bytes it writes, stdout and stderr in order; the side
// panel shows the profile's `why` for each decision. A terminal run stops at the real confirm prompt until you answer.
import type { Run, RunHandle, Scenario } from '~/demo/run'
import { copy } from '~/demo/copy'
import { ansiToHtml, runCheck } from '~/demo/run'

type ReaderId = keyof typeof copy.readers
const readerIds = Object.keys(copy.readers) as ReaderId[] // copy.readers has exactly the ReaderId keys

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
    const kind = match[1] as Annotation['kind'] // the regex only matches these three
    // Each pair is key=value, so the split is a two-tuple.
    const props = Object.fromEntries((match[2] ?? '').split(',').filter(Boolean).map(pair => pair.split('=') as [string, string]))
    const message = match[3]! // the regex's third group always matches
    annotations.push({ kind, title: props.title, file: props.file, line: props.line, message })
    lines.push({ kind, text: message })
  }
  if (exitCode.value !== undefined && exitCode.value !== 0) lines.push({ kind: 'error', text: copy.actions.exited(exitCode.value) })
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
            <pre><span v-if="exitCode !== undefined && exitCode !== 0" class="rl-red">{{ copy.agent.failed(exitCode) }}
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

<style scoped src="./ReaderlyDemo.css"></style>
