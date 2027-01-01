<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { appUrl, copyText, tryShare } from '@/platform'
import { useSpacesStore } from '@/stores/spaces'
import { toInviteLink } from '@/sync/invite'
import CopyField from './CopyField.vue'
import LiveNotice from './LiveNotice.vue'
import QrCode from './QrCode.vue'
import SyncStatus from './SyncStatus.vue'

const props = defineProps<{ spaceId: string }>()
/** Before the first contact with anyone else, so that they get to see the name. */
const emit = defineEmits<{ start: [] }>()
const spaces = useSpacesStore()

const isLive = computed(() => spaces.isLive(props.spaceId))
const link = shallowRef('')
const linkToCopy = ref('')
const message = ref('')

async function prepare() {
  try {
    link.value = toInviteLink(await spaces.inviteTo(props.spaceId), appUrl())
  } catch (error) {
    console.error('Could not create an invite', error)
    message.value = 'This list could not be read. Please reopen the app and try again.'
  }
}
void prepare()

function switchOn() {
  emit('start')
  spaces.setLive(props.spaceId, true)
}

async function send() {
  if (!(await tryShare({ url: link.value }))) await copy()
}

async function copy() {
  const copied = await copyText(link.value)
  linkToCopy.value = copied ? '' : link.value
  message.value = copied ? 'Invite link copied.' : 'Please copy the link yourself:'
}

const canShare = 'share' in navigator
</script>

<template>
  <template v-if="isLive && link">
    <p>
      <strong>Scan this code with the other phone</strong>, or send the link. Keep this open until
      you’re connected.
    </p>
    <QrCode :text="link" label="QR code with the invite" />
    <p class="status"><SyncStatus /></p>
    <div class="buttons">
      <button v-if="canShare" type="button" class="btn primary" @click="send">Send invite</button>
      <button type="button" class="btn" :class="{ primary: !canShare }" @click="copy">
        Copy invite
      </button>
    </div>
    <p role="status">{{ message }}</p>
    <CopyField v-if="linkToCopy" :text="linkToCopy" />
    <p class="muted">
      Anyone with this code or link can join and change this list, so only give it to people you
      want to keep the list with.
    </p>
    <button type="button" class="btn" @click="spaces.setLive(spaceId, false)">
      Switch off live sync
    </button>
  </template>
  <template v-else>
    <p>
      Keep this list together: invite someone once, and your devices sync by themselves whenever you
      both have the list open.
    </p>
    <LiveNotice />
    <button type="button" class="btn primary" :disabled="!link" @click="switchOn">
      {{
        spaces.find(spaceId)?.live === undefined ? 'Invite with live sync' : 'Switch on live sync'
      }}
    </button>
    <p role="status">{{ message }}</p>
  </template>
</template>

<style scoped>
.status {
  text-align: center;
}
[role='status']:empty {
  margin: 0;
}
</style>
