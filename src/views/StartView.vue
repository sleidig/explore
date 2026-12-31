<script setup lang="ts">
import { onScopeDispose, ref } from 'vue'
import { useRouter } from 'vue-router'
import SignHeader from '@/components/SignHeader.vue'
import { packs } from '@/packs'
import { statusText } from '@/statusText'
import { SLOW_AFTER_MS, type Status } from '@/stores/progress'
import { useSpacesStore } from '@/stores/spaces'

// Only reached without any list: creates one, so that the app is usable without any setup.
const router = useRouter()
const spaces = useSpacesStore()

const status = ref<Status>('loading')
const slow = setTimeout(() => (status.value = 'slow'), SLOW_AFTER_MS)
onScopeDispose(() => clearTimeout(slow))

async function createFirstList() {
  try {
    const packIds = packs.map((pack) => pack.id)
    const spaceId = await spaces.create({ name: 'My list', packIds })
    await router.replace({ name: 'list', params: { spaceId } })
  } catch (error) {
    console.error('Could not create the first list', error)
    clearTimeout(slow)
    status.value = 'storage-error'
  }
}
void createFirstList()
</script>

<template>
  <SignHeader>
    <h1 class="title">Explore</h1>
    <p role="status">{{ statusText[status] }}</p>
  </SignHeader>
</template>
