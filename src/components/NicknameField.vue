<script setup lang="ts">
import { MAX_NICKNAME } from '@/sync/space'

const model = defineModel<string>({ required: true })
</script>

<template>
  <label class="field">
    Your name (optional)
    <input v-model="model" :maxlength="MAX_NICKNAME" autocomplete="nickname" />
    <span class="muted"
      >Shown next to the places you tick and your notes, for everyone who has the list.</span
    >
  </label>
</template>
