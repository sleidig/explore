<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { today } from '@/format'
import { normalise } from '@/packs/filter'
import { copyText, download, tryShare } from '@/platform'
import { useSpacesStore } from '@/stores/spaces'
import { toFileText, toLink } from '@/sync/envelope'
import AppDialog from './AppDialog.vue'
import NicknameField from './NicknameField.vue'

/** Telegram allows 4096 characters per message, others show long links badly. */
const MAX_LINK_LENGTH = 4000

const props = defineProps<{ spaceId: string }>()
const emit = defineEmits<{ close: [] }>()
const spaces = useSpacesStore()

const askNickname = spaces.nickname === null
const nickname = ref('')
const exported = shallowRef<{ file: File; link: string } | null>(null)
const message = ref('Preparing…')
const linkToCopy = ref('')
const isLong = computed(() => !!exported.value && exported.value.link.length > MAX_LINK_LENGTH)

// Prepared in advance: browsers only open the share sheet right after a tap.
async function prepare() {
  try {
    const envelope = await spaces.exportSpace(props.spaceId)
    const name = normalise(envelope.name).replace(/ /g, '-')
    // Not .json: Chrome refuses to share it.
    const fileName = `explore-${name || 'list'}-${today()}.txt`
    exported.value = {
      file: new File([toFileText(envelope)], fileName, { type: 'text/plain' }),
      link: toLink(envelope, location.origin + location.pathname),
    }
    message.value = ''
  } catch (error) {
    console.error('Could not export the list', error)
    message.value = 'This list could not be read. Please reopen the app and try again.'
  }
}
void prepare()

function saveNickname() {
  if (askNickname) spaces.setNickname(nickname.value)
}

async function sendFile() {
  if (!exported.value) return
  saveNickname()
  const { file } = exported.value
  if (await tryShare({ files: [file] })) return
  download(file)
  message.value = `Saved as ${file.name}. Send this file, or keep it as a backup.`
}

async function sendLink() {
  if (!exported.value) return
  saveNickname()
  if (!(await tryShare({ url: exported.value.link }))) await copyLink()
}

async function copyLink() {
  if (!exported.value) return
  saveNickname()
  const { link } = exported.value
  const copied = await copyText(link)
  linkToCopy.value = copied ? '' : link
  message.value = copied ? 'Link copied.' : 'Please copy the link yourself:'
}

const canShare = 'share' in navigator
</script>

<template>
  <AppDialog title="Share this list" @close="emit('close')">
    <p>
      <strong>Anyone with this file or link can see and join this list.</strong> Only send it to
      people you want to keep the list with.
    </p>
    <p class="muted">
      It contains the list as it is now. To pass on later ticks, send it again: importing adds them.
    </p>
    <NicknameField v-if="askNickname" v-model="nickname" />
    <p v-if="isLong">This list is too long for a link in some messengers. The file always works.</p>
    <div class="buttons">
      <button
        type="button"
        class="btn"
        :class="{ primary: isLong }"
        :disabled="!exported"
        @click="sendFile"
      >
        {{ canShare ? 'Send file' : 'Save file' }}
      </button>
      <button
        v-if="canShare"
        type="button"
        class="btn"
        :class="{ primary: !isLong }"
        :disabled="!exported"
        @click="sendLink"
      >
        Send link
      </button>
      <button
        type="button"
        class="btn"
        :class="{ primary: !isLong && !canShare }"
        :disabled="!exported"
        @click="copyLink"
      >
        Copy link
      </button>
    </div>
    <p role="status">{{ message }}</p>
    <label v-if="linkToCopy" class="field">
      Link
      <textarea
        readonly
        rows="3"
        :value="linkToCopy"
        @focus="($event.target as HTMLTextAreaElement).select()"
      />
    </label>
    <div class="buttons">
      <button type="button" class="btn" @click="emit('close')">Close</button>
    </div>
  </AppDialog>
</template>

<style scoped>
[role='status']:empty {
  margin: 0;
}
</style>
