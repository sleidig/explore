<script setup lang="ts">
/** Hiding and sorting make no sense on a map. */
defineProps<{ onlySearch?: boolean }>()
const query = defineModel<string>('query', { required: true })
const hideExplored = defineModel<boolean>('hideExplored', { required: true })
const alphabetical = defineModel<boolean>('alphabetical', { required: true })
</script>

<template>
  <div class="controls">
    <!-- Not v-model: it waits for the end of a composition, which on Android is every word. -->
    <input
      type="search"
      placeholder="Search"
      aria-label="Search this list"
      autocomplete="off"
      autocorrect="off"
      spellcheck="false"
      :value="query"
      @input="query = ($event.target as HTMLInputElement).value"
    />
    <template v-if="!onlySearch">
      <button type="button" :aria-pressed="hideExplored" @click="hideExplored = !hideExplored">
        Hide explored
      </button>
      <button
        type="button"
        aria-label="Sort A–Z"
        :aria-pressed="alphabetical"
        @click="alphabetical = !alphabetical"
      >
        A–Z
      </button>
    </template>
  </div>
</template>

<style scoped>
.controls {
  position: sticky;
  top: 0;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-block: max(10px, env(safe-area-inset-top)) 10px;
  border-bottom: 1px solid var(--line);
  background: var(--bg);
}
input,
button {
  min-height: 44px;
  border: 2px solid var(--line);
  background: var(--card);
}
input {
  appearance: none;
  flex: 1 1 116px;
  min-width: 0;
  padding: 8px 12px;
  border-radius: 8px;
  /* Smaller text would make iOS zoom in. */
  font-size: 16px;
}
input::placeholder {
  color: var(--muted);
  opacity: 1;
}
button {
  padding: 8px 14px;
  border-radius: 22px;
  cursor: pointer;
}
@media (max-width: 359px) {
  input {
    flex-basis: 100%;
  }
}
button[aria-pressed='true'] {
  border-color: var(--ink);
  background: var(--ink);
  color: var(--bg);
}
</style>
