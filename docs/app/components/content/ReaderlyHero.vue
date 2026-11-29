<script setup lang="ts">
// `::readerly-hero`: the headline, a prompt for agents and an install line for people, and the ways in, beside the
// demo that runs one command for each of the five readers.
const slots = useSlots()

const tabs = [
  { slot: 'agents', label: 'For agents' },
  { slot: 'humans', label: 'For humans' },
].filter(tab => slots[tab.slot])
const tab = ref(tabs[0]?.slot)

const tabIds = useId()
const tabButtons = ref<HTMLButtonElement[]>([])

// Arrow keys, Home and End move between tabs, as the ARIA tabs pattern does.
function onTabKey(event: KeyboardEvent, index: number) {
  const next = { ArrowRight: index + 1, ArrowLeft: index - 1, Home: 0, End: tabs.length - 1 }[event.key]
  if (next === undefined) return
  event.preventDefault()
  const target = (next + tabs.length) % tabs.length
  tab.value = tabs[target]!.slot
  tabButtons.value[target]?.focus()
}
</script>

<template>
  <section class="readerly-hero">
    <div class="readerly-hero-copy">
      <slot />

      <div v-if="tabs.length" class="rh-tabs">
        <div role="tablist" aria-label="Start with readerly" class="rh-tablist">
          <button
            v-for="(item, index) in tabs"
            :id="`${tabIds}-tab-${item.slot}`"
            :key="item.slot"
            ref="tabButtons"
            type="button"
            role="tab"
            class="rh-tab"
            :aria-selected="tab === item.slot"
            :aria-controls="`${tabIds}-panel-${item.slot}`"
            :tabindex="tab === item.slot ? 0 : -1"
            @click="tab = item.slot"
            @keydown="onTabKey($event, index)"
          >
            {{ item.label }}
          </button>
        </div>
        <div
          v-for="item in tabs"
          v-show="tab === item.slot"
          :id="`${tabIds}-panel-${item.slot}`"
          :key="item.slot"
          role="tabpanel"
          class="rh-panel docs-content"
          :aria-labelledby="`${tabIds}-tab-${item.slot}`"
        >
          <slot :name="item.slot" />
        </div>
      </div>

      <div class="readerly-hero-links">
        <UButton to="/guide" color="primary" size="lg" trailing-icon="i-lucide-arrow-right">
          Get started
        </UButton>
        <UButton to="/playground" color="neutral" variant="outline" size="lg" icon="i-lucide-play">
          Playground
        </UButton>
      </div>
    </div>

    <ReaderlyDemo class="readerly-hero-demo" />
  </section>
</template>

<style scoped>
.readerly-hero {
  display: grid;
  /* minmax(0, …) so a long line in a code block wraps inside its frame instead of widening the column. */
  grid-template-columns: minmax(0, 1fr);
  gap: 2.5rem;
  align-items: center;
  width: 100%;
  max-width: 76rem;
  margin-inline: auto;
  padding: 2.5rem 1rem 3.5rem;
}

@media (min-width: 40rem) {
  .readerly-hero {
    padding-inline: 1.5rem;
  }
}

@media (min-width: 64rem) {
  .readerly-hero {
    grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
    gap: 4rem;
    padding-block: 4.5rem 4rem;
  }
}

.readerly-hero-copy :deep(h1) {
  max-width: 20ch;
  color: var(--ui-text-highlighted);
  font-size: clamp(2.25rem, 4.5vw, 3.25rem);
  font-weight: 600;
  line-height: 1.05;
  letter-spacing: -0.03em;
  text-wrap: balance;
}

.readerly-hero-copy > :deep(p) {
  max-width: 60ch;
  margin-top: 1.25rem;
  color: var(--ui-text-muted);
  font-size: 1.125rem;
  text-wrap: pretty;
}

/* The audience switch and its snippet share one frame, drawn like the docs' code frames: the switch is the frame's
   header, and the code block or install tabs inside drop their own frame. */
.rh-tabs {
  --rh-frame-border: color-mix(in oklab, var(--ui-primary) 20%, var(--ui-border));
  position: relative;
  max-width: 36rem;
  margin-top: 1.75rem;
  overflow: hidden;
  border: 1px solid var(--rh-frame-border);
  border-radius: calc(var(--ui-radius) * 2);
  background: var(--ui-bg-muted);
  box-shadow: 0 18px 40px -28px color-mix(in oklab, var(--ui-primary) 45%, transparent);
}

.rh-tablist {
  display: flex;
  gap: 0.125rem;
  padding: 0.375rem;
  border-bottom: 1px solid var(--rh-frame-border);
}

.rh-tab {
  padding: 0.3125rem 0.75rem;
  border-radius: 0.4375rem;
  color: var(--ui-text-muted);
  font-size: 0.8125rem;
  font-weight: 500;
  cursor: pointer;
  transition: color 0.15s, background-color 0.15s, box-shadow 0.15s;
}

@media (hover: hover) {
  .rh-tab:hover {
    color: var(--ui-text-highlighted);
  }
}

.rh-tab[aria-selected="true"] {
  background: var(--ui-bg);
  color: var(--ui-text-highlighted);
  box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--ui-primary) 35%, var(--ui-border)), 0 0 14px -6px color-mix(in oklab, var(--ui-primary) 70%, transparent);
}

.rh-tabs .rh-panel > :deep(*) {
  margin-block: 0;
}

.rh-panel :deep(:is(.ck, .ct)) {
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.rh-tabs .rh-panel :deep(:is(.ck, .ct))::before {
  display: none;
}

/* The prompt's "text" label says nothing, so its bar leaves the code and its copy button sits at the right end of the
   audience switch, in the frame's header. The install tabs keep their copy button in their own tab row. */
.rh-panel :deep(.ck-title) {
  display: none;
}

.rh-panel > :deep(div.ck) {
  --_ck-bar: 0.375rem;
  position: static;
}

.rh-panel > :deep(div.ck) > .ck-bar {
  --_comark-border: transparent;
  top: 0;
  right: 0;
  left: auto;
  height: calc(2 * 0.375rem + 1.8125rem);
  padding: 0 0.375rem;
  background: transparent;
}

/* The agent prompt is prose for copying, so it wraps instead of scrolling out of the box. */
.rh-panel :deep(pre) {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.readerly-hero-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-top: 1.75rem;
}
</style>
