<script setup lang="ts">
// `::readerly-hero`: the headline, the pitch and the install line in the default slot, then one command and what three
// readers get from it. `#code` renders as the site's code block; `#agent`, `#person` and `#actions` are the plain text
// each reader gets (test/readme.test.ts holds them to the goldens), drawn here as a terminal and as GitHub annotations.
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

      <div class="rl-outs">
        <figure class="rl-out rl-dark">
          <span class="rl-wire" aria-hidden="true" />
          <figcaption>
            <UIcon name="i-lucide-bot" />
            <strong>A coding agent</strong>
            <span class="rl-note">Verdict first, one line per finding, no escape codes</span>
          </figcaption>
          <pre class="rl-agent">{{ read('agent') }}</pre>
        </figure>

        <figure class="rl-out rl-dark">
          <span class="rl-wire" aria-hidden="true" />
          <figcaption>
            <UIcon name="i-lucide-square-terminal" />
            <strong>A person at a terminal</strong>
            <span class="rl-note">Color, a why and fix tree, a prompt</span>
          </figcaption>
          <pre class="rl-person" v-html="colorPerson(read('person'))" />
        </figure>

        <figure class="rl-out rl-actions">
          <span class="rl-wire" aria-hidden="true" />
          <figcaption>
            <UIcon name="i-simple-icons-githubactions" />
            <strong>GitHub Actions</strong>
            <span class="rl-note">Annotations on the diff</span>
          </figcaption>
          <ul>
            <li v-for="(a, i) in annotations(read('actions'))" :key="i" :class="`is-${a.level}`">
              <UIcon :name="a.level === 'error' ? 'i-lucide-circle-x' : 'i-lucide-triangle-alert'" aria-hidden="true" />
              <div>
                <p><span class="rl-sr">{{ a.level }}: </span><strong>{{ a.title }}</strong> <code>{{ a.file }}#L{{ a.line }}</code></p>
                <p>{{ a.message }}</p>
              </div>
            </li>
          </ul>
        </figure>
      </div>
    </div>
  </section>
</template>

<style scoped>
.rl-hero {
  --rl-gap: 1rem;
  --rl-gutter: 1.75rem;
  --rl-stem: 0.625rem;
  --rl-arm-y: 1.1rem;
  --rl-wire: var(--ui-text-highlighted);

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

@media (min-width: 64rem) {
  .rl-hero {
    padding-block: 3rem 1.5rem;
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
  border-radius: 0 0 calc(var(--ui-radius) * 2) calc(var(--ui-radius) * 2);
  background: var(--ui-bg-muted);
  box-shadow: inset 0 0 0 1px var(--ui-border);
}

.rl-code > :deep(.ck) {
  border-radius: calc(var(--ui-radius) * 2);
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
}

.rl-hero-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-top: 1.75rem;
}

/* One command on the left, a line out of it that branches into the three readers, as in the readerly mark. Below 72rem
   the readers stack under the code and the branch runs down their left edge, like readerly's own tree. */
.rl-readers {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  row-gap: var(--rl-gap);
  margin-top: 3rem;
}

@media (min-width: 72rem) {
  .rl-hero {
    --rl-gutter: 3rem;
    --rl-stem: 1.5rem;
    --rl-arm-y: 50%;
  }

  .rl-readers {
    grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
    align-items: center;
  }
}

.rl-code {
  position: relative;
  min-width: 0;
}

.rl-code > :deep(*) {
  margin: 0;
}

/* The line out of the code: down to the branch when stacked, right to it beside the readers. A dot marks where it leaves. */
.rl-code::after {
  content: "";
  position: absolute;
  top: 100%;
  left: var(--rl-stem);
  width: 2px;
  height: var(--rl-gap);
  background: var(--rl-wire);
}

@media (min-width: 72rem) {
  .rl-code::before {
    content: "";
    position: absolute;
    top: 50%;
    right: -5px;
    z-index: 1;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--rl-wire);
    transform: translateY(-50%);
  }

  .rl-code::after {
    top: 50%;
    left: 100%;
    width: var(--rl-stem);
    height: 2px;
    transform: translateY(-50%);
  }
}

.rl-outs {
  display: flex;
  flex-direction: column;
  gap: var(--rl-gap);
  min-width: 0;
  padding-left: var(--rl-gutter);
}

.rl-out {
  position: relative;
  min-width: 0;
  margin: 0;
  overflow: visible;
  border-radius: calc(var(--ui-radius) * 2);
}

/* Each reader's piece of the branch: its share of the stem, then an arm and an arrowhead into the panel. */
.rl-wire {
  position: absolute;
  inset: 0 auto 0 calc(-1 * var(--rl-gutter));
  width: var(--rl-gutter);
  pointer-events: none;
}

.rl-wire::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: calc(-1 * var(--rl-gap) - 1px);
  left: calc(var(--rl-stem) - 1px);
  width: 2px;
  background: var(--rl-wire);
}

.rl-out:last-child .rl-wire::before {
  bottom: auto;
  height: var(--rl-arm-y);
}

.rl-wire::after {
  content: "";
  position: absolute;
  top: var(--rl-arm-y);
  left: calc(var(--rl-stem) - 1px);
  width: calc(var(--rl-gutter) - var(--rl-stem) - 3px);
  height: 2px;
  background: linear-gradient(to right, var(--rl-wire) calc(100% - 7px), transparent 0);
  transform: translateY(-50%);
}

.rl-out figcaption::before {
  content: "";
  position: absolute;
  top: var(--rl-arm-y);
  left: -10px;
  border-block: 5px solid transparent;
  border-left: 8px solid var(--rl-signal);
  transform: translateY(-50%);
}

@media (min-width: 72rem) {
  .rl-out:first-child .rl-wire::before {
    top: var(--rl-arm-y);
  }
}

.rl-out figcaption {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: 0.5rem;
  padding: 0.5rem 0.875rem;
  font-size: 0.8125rem;
  line-height: 1.5;
}

.rl-note {
  flex-basis: 100%;
}

@media (min-width: 40rem) {
  .rl-note {
    flex-basis: auto;
    margin-left: auto;
  }
}

/* The two terminals are dark in both themes, like the demo below. */
.rl-dark {
  border: 1px solid #26292d;
  background: var(--rl-term-bg);
  color: var(--rl-term-ink);
}

.rl-dark figcaption {
  border-bottom: 1px solid #26292d;
  color: var(--rl-term-bold);
}

.rl-dark .rl-note {
  color: var(--rl-term-dim);
}

.rl-out pre {
  margin: 0;
  padding: 0.75rem 0.875rem;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  line-height: 1.6;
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
  border: 1px solid var(--ui-border);
  background: var(--ui-bg-elevated);
}

.rl-actions figcaption {
  border-bottom: 1px solid var(--ui-border);
  color: var(--ui-text-highlighted);
}

.rl-actions .rl-note {
  color: var(--ui-text-muted);
}

.rl-actions ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.rl-actions li {
  display: flex;
  gap: 0.5rem;
  padding: 0.5rem 0.875rem;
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
</style>
