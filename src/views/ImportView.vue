<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ChangeSummary from '@/components/ChangeSummary.vue'
import ImportSource from '@/components/ImportSource.vue'
import NicknameField from '@/components/NicknameField.vue'
import OverviewLink from '@/components/OverviewLink.vue'
import ShareDialog from '@/components/ShareDialog.vue'
import SignHeader from '@/components/SignHeader.vue'
import { copyText, isIosBrowser } from '@/platform'
import { useSpacesStore, type ImportPreview } from '@/stores/spaces'
import { ImportError, MAX_TEXT_LENGTH, type ImportProblem } from '@/sync/envelope'

const route = useRoute()
const router = useRouter()
const spaces = useSpacesStore()

const problemText: Record<ImportProblem | 'failed', string> = {
  'unknown-format': 'This is not a list from this app. Nothing was changed.',
  damaged:
    'This list is incomplete or damaged. Nothing was changed. Please ask for it again, best as a file.',
  'too-big': 'This is too big to be a list from this app. Nothing was changed.',
  'needs-update':
    'This list comes from a newer version of the app. Nothing was changed. Please update the app and try again.',
  failed: 'This could not be opened. Please reopen the app and try again.',
}

const problem = ref<ImportProblem | 'failed' | null>(null)
const preview = shallowRef<ImportPreview | null>(null)
const isMerged = ref(false)
const isSharing = ref(false)
const isBusy = ref(false)
const nickname = ref('')

/** The list from the address, if an invite link was opened. */
const openedLink = computed(() => (Object.keys(route.query).length ? `#${route.fullPath}` : null))
const showIosHint = computed(() => openedLink.value !== null && isIosBrowser())
const copyMessage = ref('')

let latestCheck = 0

async function check(getText: () => string | Promise<string>) {
  const current = ++latestCheck
  problem.value = null
  preview.value = null
  isMerged.value = false
  try {
    const result = await spaces.previewImport(await getText())
    if (current === latestCheck) preview.value = result
  } catch (error) {
    if (current !== latestCheck) return
    // Not the error itself: it could contain parts of the list.
    problem.value = error instanceof ImportError ? error.problem : 'failed'
  }
}

function checkFile(file: File) {
  void check(() => {
    if (file.size > MAX_TEXT_LENGTH) throw new ImportError('too-big')
    return file.text()
  })
}

watch(
  openedLink,
  (link) => {
    if (link) void check(() => link)
  },
  { immediate: true },
)

async function apply() {
  const accepted = preview.value
  if (!accepted || isBusy.value) return
  isBusy.value = true
  try {
    await spaces.applyImport(accepted)
    if (accepted.kind === 'join' && spaces.nickname === null) spaces.setNickname(nickname.value)
    if (accepted.kind === 'merge' && accepted.ownHasMore) {
      isMerged.value = true
      await forgetLink()
    } else {
      await openList(accepted.spaceId)
    }
  } catch (error) {
    console.error('Could not import', error instanceof Error ? error.name : '')
    preview.value = null
    problem.value = 'failed'
  } finally {
    isBusy.value = false
  }
}

/** The address holds the whole list and its secret, so it must not stay in the history. */
async function forgetLink() {
  if (openedLink.value) await router.replace({ name: 'join' })
}

function openList(spaceId: string) {
  return router.replace({ name: 'list', params: { spaceId } })
}

function cancel() {
  return router.replace({ name: 'start' })
}

async function copyLink() {
  const copied = await copyText(location.href)
  copyMessage.value = copied
    ? 'Copied. Now open the app and paste it under “Import or join a list”.'
    : 'Copying did not work. Please copy the address of this page instead.'
}
</script>

<template>
  <SignHeader>
    <OverviewLink replace />
    <h1 class="title">Import or join a list</h1>
  </SignHeader>
  <main class="wrap page">
    <p v-if="problem" class="error" role="alert">{{ problemText[problem] }}</p>

    <section v-if="showIosHint && preview && !isMerged" class="hint">
      <p>
        <strong>Is this app on your Home Screen?</strong> It keeps its own lists, separate from this
        browser. Copy the link and paste it there.
      </p>
      <button type="button" class="btn" @click="copyLink">Copy link</button>
      <p role="status">{{ copyMessage }}</p>
    </section>

    <div aria-live="polite">
      <template v-if="preview?.kind === 'join'">
        <h2>Join “{{ preview.name }}”?</h2>
        <p>{{ preview.count.done }} of {{ preview.count.total }} explored</p>
        <p class="muted">{{ preview.packs.map((pack) => pack.title).join(', ') }}</p>
        <NicknameField v-if="spaces.nickname === null" v-model="nickname" />
      </template>
      <template v-else-if="preview && isMerged">
        <h2>“{{ preview.name }}” is up to date here</h2>
        <p>You also have changes that were missing in what you got. Send your version back?</p>
      </template>
      <template v-else-if="preview?.kind === 'merge' && preview.hasNews">
        <h2>Update “{{ preview.name }}”?</h2>
        <ChangeSummary :changes="preview.changes" />
      </template>
      <template v-else-if="preview?.kind === 'merge'">
        <h2>Nothing new for “{{ preview.name }}”</h2>
        <p v-if="preview.ownHasMore">
          But you have changes that are missing in what you got. Send your version back?
        </p>
        <p v-else>You already have everything in it.</p>
      </template>
    </div>

    <ImportSource v-if="!preview" @file="checkFile" @text="(text) => check(() => text)" />
    <div v-else-if="preview.kind === 'join' || (preview.hasNews && !isMerged)" class="buttons">
      <button type="button" class="btn primary" :disabled="isBusy" @click="apply">
        {{ preview.kind === 'merge' ? 'Merge' : showIosHint ? 'Join here' : 'Join list' }}
      </button>
      <button type="button" class="btn" @click="cancel">Cancel</button>
    </div>
    <div v-else class="buttons">
      <button v-if="preview.ownHasMore" type="button" class="btn primary" @click="isSharing = true">
        Send my version
      </button>
      <button type="button" class="btn" @click="openList(preview.spaceId)">Open list</button>
    </div>

    <ShareDialog
      v-if="isSharing && preview"
      :space-id="preview.spaceId"
      @close="isSharing = false"
    />
  </main>
</template>

<style scoped>
main {
  overflow-wrap: anywhere;
}
h2 {
  margin: 0 0 8px;
  font: 700 26px/1.1 var(--condensed);
}
.hint {
  margin-bottom: 20px;
  padding: 14px 16px;
  border: 2px solid var(--line);
  border-radius: 12px;
  background: var(--card);
}
.hint p {
  margin: 0 0 8px;
}
.hint p:empty {
  display: none;
}
</style>
