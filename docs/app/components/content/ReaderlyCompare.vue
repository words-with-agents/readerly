<!-- `::readerly-compare`: one command's output for a person (`#person`) and a coding agent (`#agent`), side by side on wide
     screens and stacked on narrow ones, so both read without a click. -->
<template>
  <div class="rl-compare">
    <figure>
      <figcaption>A person at a terminal</figcaption>
      <slot name="person" />
    </figure>
    <figure>
      <figcaption>A coding agent</figcaption>
      <slot name="agent" />
    </figure>
  </div>
</template>

<style scoped>
.rl-compare {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1rem;
  margin-block: 1.5rem;
}

@media (min-width: 64rem) {
  .rl-compare {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.rl-compare figure {
  display: flex;
  flex-direction: column;
  min-width: 0;
  margin: 0;
}

.rl-compare figcaption {
  margin-bottom: 0.5rem;
  color: var(--ui-text-muted);
  font-size: 0.875rem;
  font-weight: 500;
}

.rl-compare figure > :deep(*) {
  flex: 1;
  margin-block: 0;
}

.rl-compare :deep(pre) {
  height: 100%;
}
</style>
