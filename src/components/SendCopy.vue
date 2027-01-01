<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { today } from '@/format'
import { normalise } from '@/packs/filter'
import { appUrl, copyText, download, tryShare } from '@/platform'
import { useSpacesStore } from '@/stores/spaces'
import { toFileText, toLink } from '@/sync/envelope'
import CopyField from './CopyField.vue'

/** Telegram allows 4096 characters per message, others show long links badly. */
const MAX_LINK_LENGTH = 4000

const props = defineProps<{
  spaceId: string
  /** Whether this is the main way to share, not just a fallback. */
  isMain: boolean
}>()
const emit = defineEmits<{ send: [] }>()
const spaces = useSpacesStore()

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
      link: toLink(envelope, appUrl()),
    }
    message.value = ''
  } catch (error) {
    console.error('Could not export the list', error)
    message.value = 'This list could not be read. Please reopen the app and try again.'
  }
}
void prepare()

async function sendFile() {
  if (!exported.value) return
  emit('send')
  const { file } = exported.value
  if (await tryShare({ files: [file] })) return
  download(file)
  message.value = `Saved as ${file.name}. Send this file, or keep it as a backup.`
}

async function sendLink() {
  if (!exported.value) return
  emit('send')
  if (!(await tryShare({ url: exported.value.link }))) await copyLink()
}

async function copyLink() {
  if (!exported.value) return
  emit('send')
  const { link } = exported.value
  const copied = await copyText(link)
  linkToCopy.value = copied ? '' : link
  message.value = copied ? 'Link copied.' : 'Please copy the link yourself:'
}

const canShare = 'share' in navigator
</script>

<template>
  <p>
    <strong>Anyone with this file or link can see and join this list.</strong> Only send it to
    people you want to keep the list with.
  </p>
  <p class="muted">
    It contains the list as it is now. To pass on later ticks and notes, send it again: importing
    adds them.
  </p>
  <p v-if="isLong">This list is too long for a link in some messengers. The file always works.</p>
  <div class="buttons">
    <button
      type="button"
      class="btn"
      :class="{ primary: isMain && isLong }"
      :disabled="!exported"
      @click="sendFile"
    >
      {{ canShare ? 'Send file' : 'Save file' }}
    </button>
    <button
      v-if="canShare"
      type="button"
      class="btn"
      :class="{ primary: isMain && !isLong }"
      :disabled="!exported"
      @click="sendLink"
    >
      Send link
    </button>
    <button
      type="button"
      class="btn"
      :class="{ primary: isMain && !isLong && !canShare }"
      :disabled="!exported"
      @click="copyLink"
    >
      Copy link
    </button>
  </div>
  <p role="status">{{ message }}</p>
  <CopyField v-if="linkToCopy" :text="linkToCopy" />
</template>

<style scoped>
[role='status']:empty {
  margin: 0;
}
</style>
