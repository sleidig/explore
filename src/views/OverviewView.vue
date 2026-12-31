<script setup lang="ts">
import { ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import ListDialog from '@/components/ListDialog.vue'
import NicknameField from '@/components/NicknameField.vue'
import SignHeader from '@/components/SignHeader.vue'
import SpaceCard from '@/components/SpaceCard.vue'
import { packs } from '@/packs'
import { useSpacesStore, type ListSettings } from '@/stores/spaces'

const router = useRouter()
const spaces = useSpacesStore()

const creating = ref(false)
const nickname = ref('')
// It can also be set in the share dialog.
watch(
  () => spaces.nickname,
  (saved) => (nickname.value = saved ?? ''),
  { immediate: true },
)
const newList: ListSettings = { name: '', packIds: packs.map((pack) => pack.id) }

async function create(settings: ListSettings) {
  const spaceId = await spaces.create(settings)
  creating.value = false
  await router.push({ name: 'list', params: { spaceId } })
}
</script>

<template>
  <SignHeader>
    <h1 class="title">My lists</h1>
  </SignHeader>
  <main class="wrap page">
    <ul v-if="spaces.all.length">
      <SpaceCard v-for="space in spaces.all" :id="space.id" :key="space.id" :name="space.name" />
    </ul>
    <p v-else>There are no lists on this device yet.</p>
    <div class="buttons">
      <button type="button" class="btn" @click="creating = true">New list</button>
      <RouterLink class="btn" :to="{ name: 'join' }">Import or join a list</RouterLink>
    </div>
    <NicknameField v-model="nickname" @change="spaces.setNickname(nickname)" />
    <ListDialog
      v-if="creating"
      title="New list"
      :initial="newList"
      :save="create"
      @close="creating = false"
    />
  </main>
</template>

<style scoped>
ul {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
