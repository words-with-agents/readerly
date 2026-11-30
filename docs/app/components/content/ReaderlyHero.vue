<script setup lang="ts">
// `::readerly-hero`: the headline and the pitch, a prompt for agents and an install line for people, the ways in, and
// the mark. The default slot is the headline and pitch; `#agents` and `#humans` fill the two tabs.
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
  <section class="rl-hero">
    <div class="rl-hero-copy">
      <slot />

      <div v-if="tabs.length" class="rl-hero-tabs">
        <div role="tablist" aria-label="Start with readerly" class="rl-hero-tablist">
          <button
            v-for="(item, index) in tabs"
            :id="`${tabIds}-tab-${item.slot}`"
            :key="item.slot"
            ref="tabButtons"
            type="button"
            role="tab"
            class="rl-hero-tab"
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
          class="rl-hero-panel docs-content"
          :aria-labelledby="`${tabIds}-tab-${item.slot}`"
        >
          <slot :name="item.slot" />
        </div>
      </div>

      <div class="rl-hero-links">
        <UButton to="/guide/installation" color="primary" size="lg" trailing-icon="i-lucide-arrow-right">
          Get started
        </UButton>
        <UButton to="https://github.com/words-with-agents/readerly" target="_blank" color="neutral" variant="outline" size="lg" icon="i-simple-icons-github">
          GitHub
        </UButton>
      </div>
    </div>

    <div class="rl-hero-mark" aria-hidden="true">
      <img src="/logo-mark.svg" alt="" class="is-light">
      <img src="/logo-mark-dark.svg" alt="" class="is-dark">
    </div>
  </section>
</template>

<style scoped>
.rl-hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 2rem;
  align-items: center;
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
    grid-template-columns: minmax(0, 1fr) 16rem;
    gap: 4rem;
    padding-block: 4.5rem 1.5rem;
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

.rl-hero-mark {
  display: none;
}

@media (min-width: 64rem) {
  .rl-hero-mark {
    display: block;
  }
}

.rl-hero-mark img {
  width: 100%;
  height: auto;
}

.rl-hero-mark .is-dark,
:global(.dark .rl-hero-mark .is-light) {
  display: none;
}

:global(.dark .rl-hero-mark .is-dark) {
  display: block;
}

/* The audience switch and its snippet share one frame: the switch is the frame's header, and the code block or install
   tabs inside drop their own frame. */
.rl-hero-tabs {
  position: relative;
  max-width: 36rem;
  margin-top: 1.75rem;
  overflow: hidden;
  border: 1px solid var(--ui-border);
  border-radius: calc(var(--ui-radius) * 2);
  background: var(--ui-bg-muted);
}

.rl-hero-tablist {
  display: flex;
  gap: 0.125rem;
  padding: 0.375rem;
  border-bottom: 1px solid var(--ui-border);
}

.rl-hero-tab {
  padding: 0.3125rem 0.75rem;
  border-radius: 0.4375rem;
  color: var(--ui-text-muted);
  font-size: 0.8125rem;
  font-weight: 500;
  cursor: pointer;
  transition: color 0.15s, background-color 0.15s;
}

@media (hover: hover) {
  .rl-hero-tab:hover {
    color: var(--ui-text-highlighted);
  }
}

.rl-hero-tab[aria-selected="true"] {
  background: var(--ui-bg);
  color: var(--ui-text-highlighted);
  box-shadow: inset 0 0 0 1px var(--ui-border-accented);
}

.rl-hero-tabs .rl-hero-panel > :deep(*) {
  margin-block: 0;
}

.rl-hero-panel :deep(:is(.ck, .ct)) {
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.rl-hero-tabs .rl-hero-panel :deep(:is(.ck, .ct))::before {
  display: none;
}

.rl-hero-panel :deep(.ck-title) {
  display: none;
}

.rl-hero-panel > :deep(div.ck) {
  --_ck-bar: 0.375rem;
  position: static;
}

.rl-hero-panel > :deep(div.ck) > .ck-bar {
  --_comark-border: transparent;
  top: 0;
  right: 0;
  left: auto;
  height: calc(2 * 0.375rem + 1.8125rem);
  padding: 0 0.375rem;
  background: transparent;
}

.rl-hero-panel :deep(pre) {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.rl-hero-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-top: 1.75rem;
}
</style>
