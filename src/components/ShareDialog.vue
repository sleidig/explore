<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { canSyncLive } from '@/platform'
import { useProgressStore } from '@/stores/progress'
import { useSpacesStore } from '@/stores/spaces'
import AppDialog from './AppDialog.vue'
import LiveInvite from './LiveInvite.vue'
import NicknameField from './NicknameField.vue'
import SendCopy from './SendCopy.vue'

const props = defineProps<{
  spaceId: string
  /** Show the file and long link right away, e.g. to answer in the same way. */
  showCopy?: boolean
}>()
const emit = defineEmits<{ close: [] }>()
const spaces = useSpacesStore()
const store = useProgressStore()

const askNickname = spaces.nickname === null
const nickname = ref('')

function saveNickname() {
  if (askNickname && spaces.nickname === null) spaces.setNickname(nickname.value)
}

// An open list is connected, so the other person can join right away.
if (store.openId !== props.spaceId) {
  void store.open(props.spaceId)
  onBeforeUnmount(store.close)
}
const canInvite = canSyncLive()
</script>

<template>
  <AppDialog title="Share this list" @close="emit('close')">
    <NicknameField v-if="askNickname && spaces.nickname === null" v-model="nickname" />
    <template v-if="canInvite && store.status !== 'needs-update'">
      <LiveInvite :space-id="spaceId" @start="saveNickname" />
      <details :open="showCopy">
        <summary>Send a copy instead</summary>
        <SendCopy :space-id="spaceId" :is-main="false" @send="saveNickname" />
      </details>
    </template>
    <SendCopy v-else :space-id="spaceId" is-main @send="saveNickname" />
    <div class="buttons">
      <button type="button" class="btn" @click="emit('close')">Close</button>
    </div>
  </AppDialog>
</template>

<style scoped>
details {
  margin-block: 16px;
}
summary {
  display: list-item;
  padding-block: 10px;
  cursor: pointer;
}
</style>
