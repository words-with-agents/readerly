<script setup lang="ts">
// `::readerly-hero`: the headline, the pitch and the install line in the default slot; beside them, one command and a
// tab for each of three readers. `#code` renders as the site's code block; `#agent`, `#person` and `#actions` are the
// plain text each reader gets (test/readme.test.ts holds them to the goldens), drawn here as a terminal and as GitHub
// annotations.
import type { VNode } from 'vue'
import { annotations, colorPerson } from '~/demo/hero'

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

const read = (name: 'agent' | 'person' | 'actions') => textOf(slots[name]?.()).replace(/\n+$/, '')

const readers = [
  { id: 'agent', label: 'Coding agent', icon: 'i-lucide-bot', note: 'Verdict first, one line per finding, no escape codes' },
  { id: 'person', label: 'Terminal', icon: 'i-lucide-square-terminal', note: 'Color, a why and fix tree, a prompt' },
  { id: 'actions', label: 'GitHub Actions', icon: 'i-simple-icons-githubactions', note: 'Annotations on the diff' },
] as const
type ReaderId = typeof readers[number]['id']

const reader = ref<ReaderId>('agent')
const tabs = useTemplateRef<HTMLButtonElement[]>('tabs')

/** Arrow keys, Home and End move between the tabs and open the one they land on. */
function onKey(event: KeyboardEvent, index: number) {
  const last = readers.length - 1
  const next = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[event.key]
  if (next === undefined) return
  event.preventDefault()
  reader.value = readers[next]!.id
  tabs.value?.[next]?.focus()
}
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

    <div class="rl-readers">
      <div class="rl-code">
        <slot name="code" />
      </div>

      <!-- One line out of the code, branching to the three tabs, as in the readerly mark. -->
      <div class="rl-branch" aria-hidden="true">
        <i v-for="r in readers" :key="r.id" :class="{ 'is-on': r.id === reader }" />
      </div>

      <div class="rl-window" :class="`is-${reader}`">
        <div class="rl-tabs" role="tablist" aria-label="Who reads the output">
          <button
            v-for="(r, i) in readers"
            :id="`rl-tab-${r.id}`"
            :key="r.id"
            ref="tabs"
            type="button"
            role="tab"
            :aria-selected="r.id === reader"
            :aria-controls="`rl-panel-${r.id}`"
            :tabindex="r.id === reader ? 0 : -1"
            @click="reader = r.id"
            @keydown="onKey($event, i)"
          >
            <UIcon :name="r.icon" aria-hidden="true" />
            {{ r.label }}
          </button>
        </div>

        <!-- All three panels share one cell, so the window keeps the tallest one's height and switching never moves the page. -->
        <div class="rl-panels">
          <div id="rl-panel-agent" role="tabpanel" aria-labelledby="rl-tab-agent" tabindex="0" class="rl-panel rl-dark" :class="{ 'is-on': reader === 'agent' }">
            <pre class="rl-agent">{{ read('agent') }}</pre>
          </div>
          <div id="rl-panel-person" role="tabpanel" aria-labelledby="rl-tab-person" tabindex="0" class="rl-panel rl-dark" :class="{ 'is-on': reader === 'person' }">
            <pre class="rl-person" v-html="colorPerson(read('person'))" />
          </div>
          <div id="rl-panel-actions" role="tabpanel" aria-labelledby="rl-tab-actions" tabindex="0" class="rl-panel rl-actions" :class="{ 'is-on': reader === 'actions' }">
            <ul>
              <li v-for="(a, i) in annotations(read('actions'))" :key="i" :class="`is-${a.level}`">
                <UIcon :name="a.level === 'error' ? 'i-lucide-circle-x' : 'i-lucide-triangle-alert'" aria-hidden="true" />
                <div>
                  <p><span class="rl-sr">{{ a.level }}: </span><strong>{{ a.title }}</strong> <code>{{ a.file }}#L{{ a.line }}</code></p>
                  <p>{{ a.message }}</p>
                </div>
              </li>
            </ul>
          </div>
        </div>
      </div>

      <p class="rl-caption">
        <!-- Every note shares one cell, like the panels, so a shorter note never reflows what follows. -->
        <span class="rl-notes">
          <span v-for="r in readers" :key="r.id" :class="{ 'is-on': reader === r.id }">{{ r.note }}</span>
        </span>
        <NuxtLink to="#run-it-live">Run it live</NuxtLink>
      </p>
    </div>
  </section>
</template>

<style scoped>
.rl-hero {
  --rl-wire: var(--ui-border-accented);
  --rl-panel-radius: calc(var(--ui-radius) * 2);

  display: grid;
  grid-template-columns: minmax(0, 1fr);
  row-gap: 3rem;
  width: 100%;
  max-width: 76rem;
  margin-inline: auto;
  padding: 2.5rem 1rem 1rem;
}

@media (min-width: 40rem) {
  .rl-hero {
    padding-inline: 1.5rem;
  }
}

/* Side by side from 75rem: the copy on the left, the readers top right at the width the longest terminal line needs. */
@media (min-width: 75rem) {
  .rl-hero {
    grid-template-columns: minmax(0, 1fr) 37rem;
    column-gap: 3rem;
    padding-block: 1rem 1.5rem;
  }

  .rl-hero-copy {
    align-self: center;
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

/* The hero sits outside the page's .docs-content, which frames code blocks everywhere else, so frame them the same way:
   the install line under its package manager tabs, and the command in a box of its own. */
.rl-hero :deep(.ct .ck),
.rl-code > :deep(.ck) {
  overflow: visible;
  border-radius: 0 0 var(--rl-panel-radius) var(--rl-panel-radius);
  background: var(--ui-bg-muted);
  box-shadow: inset 0 0 0 1px var(--ui-border);
}

.rl-code > :deep(.ck) {
  border-radius: var(--rl-panel-radius);
}

.rl-hero :deep(.ck > pre) {
  margin: 0;
  padding-inline: 0.9rem;
  padding-bottom: 0.8rem;
  overflow-x: auto;
  background: transparent !important;
  font-size: 0.8125rem;
  line-height: 1.6;
}

.rl-hero :deep(.ct .ck > pre) {
  padding-top: 0.8rem;
}

.rl-code :deep(.ck > pre) {
  font-size: 0.75rem;
  line-height: 1.375;
}

.rl-hero-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-top: 1.75rem;
}

.rl-readers {
  width: 100%;
  max-width: 40rem;
  min-width: 0;
}

@media (min-width: 75rem) {
  .rl-readers {
    align-self: start;
  }
}

.rl-code {
  position: relative;
  min-width: 0;
}

.rl-code > :deep(*) {
  margin: 0;
}

/* A dot where the line leaves the code. */
.rl-code::after {
  content: "";
  position: absolute;
  top: 100%;
  left: 50%;
  z-index: 1;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--rl-wire);
  transform: translate(-50%, -50%);
}

/* The branch: a stem down from the code, a bar across, and an arm with an arrowhead onto the middle of each tab. The arm
   of the open tab is lit. */
.rl-branch {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  height: 1.5rem;
}

.rl-branch::before,
.rl-branch::after {
  content: "";
  position: absolute;
  background: var(--rl-wire);
}

.rl-branch::before {
  top: 0;
  left: calc(50% - 1px);
  width: 2px;
  height: 50%;
}

.rl-branch::after {
  top: calc(50% - 1px);
  left: calc(100% / 6 - 1px);
  right: calc(100% / 6 - 1px);
  height: 2px;
}

.rl-branch i {
  position: relative;
  --rl-arm: var(--rl-wire);
}

.rl-branch i.is-on {
  --rl-arm: var(--rl-signal);
}

.rl-branch i::before {
  content: "";
  position: absolute;
  top: 50%;
  bottom: 5px;
  left: calc(50% - 1px);
  width: 2px;
  background: var(--rl-arm);
}

.rl-branch i::after {
  content: "";
  position: absolute;
  bottom: 0;
  left: 50%;
  border-inline: 5px solid transparent;
  border-top: 7px solid var(--rl-arm);
  transform: translateX(-50%);
}

.rl-branch i.is-on::before {
  z-index: 1;
}

/* The tabs sit on top of the open panel like a window's tabs: the open one takes the panel's colors. */
.rl-window {
  overflow: hidden;
  border: 1px solid var(--ui-border);
  border-radius: var(--rl-panel-radius);
}

.rl-window.is-agent,
.rl-window.is-person {
  border-color: #26292d;
}

.rl-tabs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  background: var(--ui-bg-muted);
}

.rl-tabs button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  min-width: 0;
  padding: 0.5rem 0.5rem;
  border-bottom: 1px solid var(--ui-border);
  color: var(--ui-text-muted);
  font-size: 0.8125rem;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}

.rl-tabs button + button {
  border-left: 1px solid var(--ui-border);
}

.rl-tabs button:hover {
  color: var(--ui-text-highlighted);
}

.rl-tabs button:focus-visible {
  outline: 2px solid var(--rl-signal);
  outline-offset: -2px;
}

.rl-tabs button[aria-selected="true"] {
  border-bottom-color: transparent;
  box-shadow: inset 0 2px 0 var(--rl-signal);
}

.rl-window.is-agent .rl-tabs button[aria-selected="true"],
.rl-window.is-person .rl-tabs button[aria-selected="true"] {
  background: var(--rl-term-bg);
  color: var(--rl-term-bold);
}

.rl-window.is-actions .rl-tabs button[aria-selected="true"] {
  background: var(--ui-bg-elevated);
  color: var(--ui-text-highlighted);
}

@media (max-width: 30rem) {
  .rl-tabs button {
    font-size: 0.75rem;
  }

  .rl-tabs button :deep(.iconify) {
    display: none;
  }
}

.rl-panels {
  display: grid;
}

.rl-panel {
  grid-area: 1 / 1;
  min-width: 0;
  visibility: hidden;
}

.rl-panel.is-on {
  visibility: visible;
}

.rl-panel:focus-visible {
  outline: 2px solid var(--rl-signal);
  outline-offset: -2px;
}

/* The two terminals are dark in both themes, like the demo below. */
.rl-dark {
  background: var(--rl-term-bg);
  color: var(--rl-term-ink);
}

.rl-panel pre {
  margin: 0;
  padding: 0.75rem 0.875rem;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  line-height: 1.5;
  font-variant-emoji: text;
}

.rl-agent {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.rl-person {
  overflow-x: auto;
  white-space: pre;
}

.rl-person :deep(.rl-bold) {
  color: var(--rl-term-bold);
  font-weight: 600;
}

.rl-person :deep(.rl-dim) {
  color: var(--rl-term-dim);
}

.rl-person :deep(.rl-red) {
  color: var(--rl-term-red);
}

.rl-person :deep(.rl-yellow) {
  color: var(--rl-term-yellow);
}

/* GitHub's annotations follow the site's theme: they live on a web page, not in a terminal. */
.rl-actions {
  background: var(--ui-bg-elevated);
}

.rl-actions ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.rl-actions li {
  display: flex;
  gap: 0.5rem;
  padding: 0.6rem 0.875rem;
  font-size: 0.8125rem;
  line-height: 1.45;
}

.rl-actions li + li {
  border-top: 1px solid var(--ui-border);
}

.rl-actions li > :first-child {
  flex: none;
  margin-top: 0.15rem;
}

.rl-actions li.is-error > :first-child {
  color: var(--rl-red);
}

.rl-actions li.is-warning > :first-child {
  color: var(--rl-yellow);
}

.rl-actions li p {
  margin: 0;
}

.rl-actions li strong {
  color: var(--ui-text-highlighted);
}

/* The icon is decorative, so the severity is spoken from this hidden word instead. */
.rl-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.rl-actions li code {
  color: var(--ui-text-muted);
  font-family: var(--font-mono);
  font-size: 0.75rem;
}

.rl-caption {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.25rem 1rem;
  margin: 0.6rem 0 0;
  color: var(--ui-text-muted);
  font-size: 0.8125rem;
}

.rl-notes {
  display: grid;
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
