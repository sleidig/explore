<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { RouterLink } from 'vue-router'
import { plural } from '@/format'
import { statusText, syncText } from '@/statusText'
import { useSpacesStore, type ListSettings, type Summary } from '@/stores/spaces'
import DeleteDialog from './DeleteDialog.vue'
import ListDialog from './ListDialog.vue'
import ProgressBar from './ProgressBar.vue'
import ShareDialog from './ShareDialog.vue'

const props = defineProps<{ id: string; name: string }>()
const spaces = useSpacesStore()

const summary = shallowRef<Summary | null>(null)
const failed = ref(false)
const dialog = ref<'share' | 'edit' | 'delete' | null>(null)

const status = computed(() => (failed.value ? 'storage-error' : summary.value?.status))
const isEmpty = computed(() => status.value === 'missing' || status.value === 'waiting')
const space = computed(() => spaces.find(props.id))
const settings = computed<ListSettings>(() => ({
  name: props.name,
  packIds: summary.value?.packs.map((pack) => pack.id) ?? [],
}))

async function refresh() {
  try {
    summary.value = await spaces.summarise(props.id)
  } catch (error) {
    console.error('Could not read a list', error)
    failed.value = true
  }
}
void refresh()

async function closeShare() {
  dialog.value = null
  // Others may have changed the list meanwhile.
  await refresh()
}

async function save(changed: ListSettings) {
  await spaces.edit(props.id, changed)
  dialog.value = null
  await refresh()
}

async function remove() {
  dialog.value = null
  await spaces.remove(props.id)
}
</script>

<template>
  <li>
    <h2>
      <RouterLink :to="{ name: 'list', params: { spaceId: id } }">{{ name }}</RouterLink>
    </h2>
    <template v-if="summary && !isEmpty">
      <p class="muted">{{ summary.packs.map((pack) => pack.title).join(', ') }}</p>
      <ProgressBar
        :value="summary.count.done"
        :max="summary.count.total"
        :aria-label="`${name} explored`"
      />
      <p>
        {{ summary.count.done }} of {{ summary.count.total }} explored{{
          summary.notes ? `, ${plural(summary.notes, 'note')}` : ''
        }}
      </p>
    </template>
    <p v-if="status === 'ready' && space?.live !== undefined" class="muted">
      {{ space.live ? 'Live sync is on.' : '' }} {{ syncText(null, space) }}
    </p>
    <p v-if="!status">{{ statusText.loading }}</p>
    <p v-else-if="status === 'waiting'">Waiting for someone who has this list to open the app.</p>
    <p v-else-if="status !== 'ready'">{{ statusText[status] }}</p>

    <div v-if="summary" class="buttons">
      <button
        v-if="!isEmpty"
        type="button"
        class="btn"
        :aria-label="`Share ${name}`"
        @click="dialog = 'share'"
      >
        Share
      </button>
      <button
        v-if="status === 'ready'"
        type="button"
        class="btn"
        :aria-label="`Edit ${name}`"
        @click="dialog = 'edit'"
      >
        Edit
      </button>
      <button
        v-else-if="status === 'waiting'"
        type="button"
        class="btn"
        :aria-label="`Cancel joining ${name}`"
        @click="remove"
      >
        Cancel joining
      </button>
      <button
        v-else
        type="button"
        class="btn"
        :aria-label="`Delete ${name}`"
        @click="dialog = 'delete'"
      >
        Delete…
      </button>
    </div>

    <ShareDialog v-if="dialog === 'share'" :space-id="id" @close="closeShare" />
    <ListDialog
      v-if="dialog === 'edit'"
      title="Edit list"
      :initial="settings"
      :save="save"
      @close="dialog = null"
    >
      <button type="button" class="btn danger" @click="dialog = 'delete'">Delete list…</button>
    </ListDialog>
    <DeleteDialog
      v-if="dialog === 'delete'"
      :name="name"
      :done="summary?.count.done ?? 0"
      :notes="summary?.notes ?? 0"
      @confirm="remove"
      @close="dialog = null"
    />
  </li>
</template>

<style scoped>
li {
  --bar: #2a8a3e;
  --track: var(--line);
  position: relative;
  padding: 14px 16px;
  border: 2px solid var(--line);
  border-radius: 12px;
  background: var(--card);
  overflow-wrap: anywhere;
}
h2 {
  margin: 0;
  font: 700 26px/1.1 var(--condensed);
}
h2 a {
  color: inherit;
  text-decoration: none;
}
/* The whole card opens the list, except for its buttons. */
h2 a::after {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: 10px;
}
p {
  margin: 6px 0;
}
.buttons {
  position: relative;
  width: fit-content;
  margin-block: 12px 0;
}
.buttons .btn {
  background: var(--bg);
}
</style>
