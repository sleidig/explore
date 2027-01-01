<script setup lang="ts">
// For browsers that don't let the app copy a link by itself.
defineProps<{ text: string }>()
</script>

<template>
  <label class="field">
    Link
    <textarea
      readonly
      rows="3"
      :value="text"
      @focus="($event.target as HTMLTextAreaElement).select()"
    />
  </label>
</template>
