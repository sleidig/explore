<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ChangeSummary from '@/components/ChangeSummary.vue'
import ImportSource from '@/components/ImportSource.vue'
import LiveNotice from '@/components/LiveNotice.vue'
import NicknameField from '@/components/NicknameField.vue'
import OverviewLink from '@/components/OverviewLink.vue'
import ShareDialog from '@/components/ShareDialog.vue'
import SignHeader from '@/components/SignHeader.vue'
import { plural } from '@/format'
import { canSyncLive, copyText, isIosBrowser } from '@/platform'
import { useSpacesStore, type ImportPreview } from '@/stores/spaces'
import { ImportError, MAX_TEXT_LENGTH, type ImportProblem } from '@/sync/envelope'
import { readInvite, type Invite } from '@/sync/invite'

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
/** An invite to a list that this device doesn't have. Its content comes later, by live sync. */
const invite = shallowRef<Invite | null>(null)
const canGoLive = canSyncLive()
const goLive = ref(canGoLive)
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
  invite.value = null
  isMerged.value = false
  try {
    const text = await getText()
    const link = readInvite(text)
    if (link) {
      const isKnown = await spaces.isKnown(link)
      if (current !== latestCheck) return
      if (!isKnown) invite.value = link
      else {
        if (canGoLive) spaces.setLive(link.spaceId, true)
        await openList(link.spaceId)
      }
      return
    }
    const result = await spaces.previewImport(text)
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
    if (accepted.kind === 'join') {
      saveNickname()
      if (canGoLive) spaces.setLive(accepted.spaceId, goLive.value)
    }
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

function saveNickname() {
  if (spaces.nickname === null) spaces.setNickname(nickname.value)
}

async function acceptInvite(accepted: Invite) {
  saveNickname()
  spaces.join(accepted)
  await openList(accepted.spaceId)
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

    <section v-if="showIosHint && (preview || invite) && !isMerged" class="hint">
      <p>
        <strong>Is this app on your Home Screen?</strong> It keeps its own lists, separate from this
        browser. Copy the link and paste it there, or scan the code with the scanner in the app.
      </p>
      <button type="button" class="btn" @click="copyLink">Copy link</button>
      <p role="status">{{ copyMessage }}</p>
    </section>

    <div aria-live="polite">
      <template v-if="invite">
        <h2>Join “{{ invite.name }}”?</h2>
        <template v-if="canGoLive">
          <NicknameField v-if="spaces.nickname === null" v-model="nickname" />
          <LiveNotice />
        </template>
        <p v-else>
          This browser can’t do live sync, which this invite needs. Please ask for the list as a
          file.
        </p>
      </template>
      <template v-else-if="preview?.kind === 'join'">
        <h2>Join “{{ preview.name }}”?</h2>
        <p>
          {{ preview.count.done }} of {{ preview.count.total }} explored{{
            preview.notes ? `, ${plural(preview.notes, 'note')}` : ''
          }}
        </p>
        <p class="muted">{{ preview.packs.map((pack) => pack.title).join(', ') }}</p>
        <NicknameField v-if="spaces.nickname === null" v-model="nickname" />
        <template v-if="canGoLive">
          <label class="live">
            <input v-model="goLive" type="checkbox" />
            Live sync with the others
          </label>
          <LiveNotice v-if="goLive" />
        </template>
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

    <div v-if="invite" class="buttons">
      <button v-if="canGoLive" type="button" class="btn primary" @click="acceptInvite(invite)">
        {{ showIosHint ? 'Join here' : 'Join list' }}
      </button>
      <button type="button" class="btn" @click="cancel">Cancel</button>
    </div>
    <ImportSource v-else-if="!preview" @file="checkFile" @text="(text) => check(() => text)" />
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
      show-copy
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
.live {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 44px;
}
.live input {
  flex: none;
  width: 24px;
  height: 24px;
  margin: 0;
  accent-color: #2a8a3e;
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
