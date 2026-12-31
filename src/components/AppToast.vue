<script setup lang="ts">
defineProps<{ text: string | null; action: string }>()
const emit = defineEmits<{ action: [] }>()
</script>

<template>
  <!-- The status element always exists: screen readers only announce changes inside of it. -->
  <div role="status">
    <div v-if="text" class="toast">
      <span>{{ text }}</span>
      <button type="button" @click="emit('action')">{{ action }}</button>
    </div>
  </div>
</template>

<style scoped>
.toast {
  --focus: light-dark(var(--accent), var(--sign));
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 8px;
  padding: 10px 14px;
  border-radius: 8px;
  background: var(--ink);
  color: var(--bg);
  overflow-wrap: anywhere;
  pointer-events: auto;
}
button {
  flex: none;
  min-height: 44px;
  padding: 8px 16px;
  border: 0;
  border-radius: 6px;
  background: var(--accent);
  color: #111;
  font: 700 18px/1 var(--condensed);
  cursor: pointer;
}
</style>
