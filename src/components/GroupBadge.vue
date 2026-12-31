<script setup lang="ts">
import type { PackGroup } from '@/packs/types'

defineProps<{ group: PackGroup }>()
</script>

<template>
  <span
    class="badge"
    :style="{ background: group.color, color: group.color && (group.textColor ?? '#fff') }"
  >
    {{ group.name }}
  </span>
</template>

<style scoped>
.badge {
  min-width: 32px;
  padding: 4px 6px;
  border-radius: 3px;
  background: var(--sign);
  color: #fff;
  font: 700 15px/1 var(--condensed);
  text-align: center;
}
</style>
