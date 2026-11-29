<script setup lang="ts">
// One command, five readers: readerly's `acme check` example (test/golden/check.ts) runs in the browser with the
// environment each reader brings, and prints what that reader gets. At the terminal it stops at its question until
// you answer it.
import type { ReaderDemo, Run, Write } from '~/demo/run'
import { ansiToHtml } from '~/demo/ansi'
import terminalStdout from '../../../test/golden/terminal.stdout.txt?raw'
import terminalStderr from '../../../test/golden/terminal.stderr.txt?raw'

const props = withDefaults(defineProps<{ initial?: string }>(), { initial: 'terminal' })

// The server can't run the shims, so it renders the terminal golden; the browser runs the command on mount.
const readerList = [
  { id: 'terminal', label: 'Terminal' },
  { id: 'actions', label: 'GitHub Actions' },
  { id: 'agent', label: 'Agent' },
  { id: 'json', label: 'JSON' },
  { id: 'jsonl', label: 'JSONL' },
]

const current = ref(props.initial)
const writes = ref<Write[]>([
  { stream: 'stdout', text: terminalStdout.split('\nnext:')[0] ?? terminalStdout },
  { stream: 'stderr', text: terminalStderr },
])
const decision = ref<Pick<Run, 'reader' | 'reason'>>({ reader: 'terminal', reason: 'stdout.isTTY' })
const command = ref('acme check')
const exitCode = ref<number>()
const asking = ref<((line: string | undefined) => void) | undefined>()
let runId = 0

const tabIds = useId()
const tabButtons = ref<HTMLButtonElement[]>([])

async function show(id: string) {
  current.value = id
  const { readers, run, commandLine } = await import('~/demo/run')
  const reader = readers.find((r: ReaderDemo) => r.id === id)
  if (!reader) return
  const mine = ++runId
  writes.value = []
  exitCode.value = undefined
  asking.value = undefined
  command.value = commandLine(reader)
  const result = await run(reader, {
    onWrite: (write) => {
      if (mine === runId) writes.value = [...writes.value, write]
    },
    answer: () => new Promise((resolve) => {
      if (mine === runId) asking.value = resolve
      else resolve(undefined)
    }),
  })
  if (mine !== runId) return
  asking.value = undefined
  decision.value = { reader: result.reader, reason: result.reason }
  exitCode.value = result.exitCode
}

function answer(line: string) {
  const resolve = asking.value
  if (!resolve) return
  asking.value = undefined
  writes.value = [...writes.value, { stream: 'stderr', text: `${line}\n` }]
  resolve(line)
}

// Consecutive writes to the same stream as one block, so stderr reads apart from stdout.
const blocks = computed(() => {
  const out: { stream: Write['stream'], html: string }[] = []
  for (const write of writes.value) {
    const last = out.at(-1)
    if (last?.stream === write.stream) last.html += ansiToHtml(write.text)
    else out.push({ stream: write.stream, html: ansiToHtml(write.text) })
  }
  return out
})

function onTabKey(event: KeyboardEvent, index: number) {
  const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: readerList.length - 1 }[event.key]
  if (next === undefined) return
  event.preventDefault()
  const target = (next + readerList.length) % readerList.length
  void show(readerList[target]!.id)
  tabButtons.value[target]?.focus()
}

onMounted(() => show(current.value))
</script>

<template>
  <figure class="rd">
    <div role="tablist" aria-label="Who reads the output" class="rd-tabs">
      <button
        v-for="(item, index) in readerList"
        :id="`${tabIds}-${item.id}`"
        :key="item.id"
        ref="tabButtons"
        type="button"
        role="tab"
        class="rd-tab"
        :aria-selected="current === item.id"
        :aria-controls="`${tabIds}-panel`"
        :tabindex="current === item.id ? 0 : -1"
        @click="show(item.id)"
        @keydown="onTabKey($event, index)"
      >
        {{ item.label }}
      </button>
    </div>
    <div :id="`${tabIds}-panel`" role="tabpanel" class="rd-panel" :aria-labelledby="`${tabIds}-${current}`">
      <p class="rd-command"><span class="rd-sigil" aria-hidden="true">$</span> {{ command }}</p>
      <div class="rd-output" aria-live="polite">
        <template v-for="(block, index) in blocks" :key="index">
          <!-- eslint-disable-next-line vue/no-v-html -- ansiToHtml escapes the text -->
          <pre :class="`rd-${block.stream}`" :title="block.stream" v-html="block.html" />
        </template>
        <span v-if="asking" class="rd-answer">
          <button type="button" class="rd-key" @click="answer('y')">y</button>
          <button type="button" class="rd-key" @click="answer('n')">N</button>
        </span>
      </div>
      <figcaption class="rd-why">
        <span>reader <b>{{ decision.reader }}</b></span>
        <span>because <code>{{ decision.reason }}</code></span>
        <span v-if="exitCode !== undefined">exit <b>{{ exitCode }}</b></span>
      </figcaption>
    </div>
  </figure>
</template>

<style scoped>
.rd {
  --rd-border: color-mix(in oklab, var(--ui-primary) 22%, var(--ui-border));
  margin: 0;
  overflow: hidden;
  border: 1px solid var(--rd-border);
  border-radius: calc(var(--ui-radius) * 2);
  background: var(--ui-bg-muted);
  box-shadow: 0 18px 40px -28px color-mix(in oklab, var(--ui-primary) 45%, transparent);
}

.rd-tabs {
  display: flex;
  gap: 0.125rem;
  padding: 0.375rem;
  overflow-x: auto;
  border-bottom: 1px solid var(--rd-border);
  scrollbar-width: none;
}

.rd-tab {
  flex: none;
  padding: 0.3125rem 0.75rem;
  border-radius: 0.4375rem;
  color: var(--ui-text-muted);
  font-size: 0.8125rem;
  font-weight: 500;
  cursor: pointer;
  transition: color 0.15s, background-color 0.15s, box-shadow 0.15s;
}

@media (hover: hover) {
  .rd-tab:hover {
    color: var(--ui-text-highlighted);
  }
}

.rd-tab[aria-selected="true"] {
  background: var(--ui-bg);
  color: var(--ui-text-highlighted);
  box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--ui-primary) 35%, var(--ui-border)), 0 0 14px -6px color-mix(in oklab, var(--ui-primary) 70%, transparent);
}

.rd-tab:focus-visible {
  outline: 2px solid var(--ui-primary);
  outline-offset: 1px;
}

.rd-panel {
  padding: 0.875rem 1rem 0.75rem;
  font: 0.8125rem/1.6 var(--font-mono, ui-monospace, monospace);
}

.rd-command {
  margin: 0 0 0.5rem;
  color: var(--ui-text-muted);
  overflow-wrap: anywhere;
}

.rd-sigil {
  color: var(--ui-primary);
  user-select: none;
}

/* Tall enough for the longest reader (JSON) on a phone too, so switching never moves the page below. */
.rd-output {
  min-height: 19rem;
  max-height: 19rem;
  overflow-y: auto;
  color: var(--ui-text);
}

.rd-output pre {
  display: inline;
  margin: 0;
  font: inherit;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

/* stderr is the tool talking about itself: the question, the annotations. */
.rd-stderr {
  color: var(--ui-text-muted);
}

.rd-answer {
  display: inline-flex;
  gap: 0.25rem;
  vertical-align: baseline;
}

.rd-key {
  min-width: 1.75rem;
  padding: 0 0.375rem;
  border: 1px solid color-mix(in oklab, var(--ui-primary) 45%, var(--ui-border));
  border-radius: 0.3125rem;
  background: var(--ui-bg);
  color: var(--ui-text-highlighted);
  font: inherit;
  cursor: pointer;
  box-shadow: 0 0 12px -4px color-mix(in oklab, var(--ui-primary) 80%, transparent);
}

@media (prefers-reduced-motion: no-preference) {
  .rd-key {
    animation: rd-blink 1.1s steps(2, jump-none) infinite alternate;
  }
}

@keyframes rd-blink {
  to { box-shadow: 0 0 0 0 transparent; }
}

.rd-why {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1rem;
  margin-top: 0.75rem;
  padding-top: 0.625rem;
  border-top: 1px solid var(--rd-border);
  color: var(--ui-text-dimmed);
  font-size: 0.75rem;
}

.rd-why b {
  color: var(--ui-text-highlighted);
  font-weight: 500;
}

.rd-why code {
  color: var(--ui-primary);
}

/* The SGR colors readerly uses, on the neon palette. */
.rd-output :deep(.ansi-bold) { font-weight: 700; color: var(--ui-text-highlighted); }
.rd-output :deep(.ansi-dim) { opacity: 0.6; }
.rd-output :deep(.ansi-red) { color: var(--ui-error); }
.rd-output :deep(.ansi-yellow) { color: var(--ui-warning); }
.rd-output :deep(.ansi-green) { color: var(--ui-success); }
.rd-output :deep(.ansi-cyan) { color: var(--ui-primary); }
.rd-output :deep(.ansi-blue) { color: var(--ui-info); }
.rd-output :deep(.ansi-gray) { color: var(--ui-text-dimmed); }
</style>
