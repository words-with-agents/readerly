<!-- `::readerly-hero`: the headline, the pitch and the install line in the default slot, then the ways in and the mark. -->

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

/* The install line sits under the pitch, as wide as a short command needs. */
.rl-hero-copy > :deep(:not(h1, p)) {
  max-width: 36rem;
  margin-top: 1.75rem;
}

/* The hero sits outside the page's .docs-content, which frames code blocks everywhere else, so frame it the same way. */
.rl-hero-copy :deep(.ct .ck) {
  overflow: visible;
  border-radius: 0 0 calc(var(--ui-radius) * 2) calc(var(--ui-radius) * 2);
  background: var(--ui-bg-muted);
  box-shadow: inset 0 0 0 1px var(--ui-border);
}

.rl-hero-copy :deep(.ck > pre) {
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
</style>
