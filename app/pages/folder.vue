<template lang="pug">
.page
  PageHeader(
    :title="isAll ? 'すべての曲' : folderLeaf(folderName)"
    :subtitle="`${!isAll && folderParent(folderName) ? folderParent(folderName) + ' ・ ' : ''}${tracks.length}曲${totalDuration ? ' ・ ' + formatTotalDuration(totalDuration) : ''}`"
    back
    fallback="/"
  )
    v-menu
      template(#activator="{ props: p }")
        v-btn(v-bind="p" icon="mdi-sort" variant="text" aria-label="並び替え")
      v-list(density="compact")
        v-list-subheader 並び替え
        v-list-item(
          v-for="s in sortOptions"
          :key="s.value"
          :title="s.label"
          :active="settings.library.sort === s.value"
          color="primary"
          @click="settings.library.sort = s.value"
        )
    v-menu(v-if="!isAll")
      template(#activator="{ props: p }")
        v-btn(v-bind="p" icon="mdi-dots-vertical" variant="text" aria-label="メニュー")
      v-list(density="compact")
        v-list-item(prepend-icon="mdi-plus" title="このフォルダに曲を追加" @click="importOpen = true")
        v-list-item(prepend-icon="mdi-pencil-outline" title="フォルダ名を変更" @click="openRename")
        v-list-item.text-error(prepend-icon="mdi-delete-outline" title="フォルダを削除" @click="deleteFolderDialog = true")

  .page-body
    .page-narrow
      .hero(v-if="tracks.length")
        CoverArt(
          :cover-id="heroCover"
          :size="112"
          radius="18px"
          :icon="isAll ? 'mdi-music-note-eighth' : 'mdi-folder-music'"
        )
        .hero-actions
          v-btn(
            color="primary"
            rounded="pill"
            prepend-icon="mdi-play"
            size="large"
            @click="player.playList(tracks, 0, { shuffle: false })"
          ) 再生
          v-btn(
            variant="tonal"
            rounded="pill"
            prepend-icon="mdi-shuffle-variant"
            size="large"
            @click="player.shufflePlay(tracks)"
          ) シャッフル

      TrackList(
        :tracks="tracks"
        :show-folder="isAll"
        :show-folder-link="isAll"
        editable
        @move="openMove"
        @remove="openRemove"
      )
        template(#empty)
          .empty-state
            v-icon(size="56") mdi-folder-open-outline
            p.title このフォルダは空です
            v-btn(color="primary" prepend-icon="mdi-plus" @click="importOpen = true") 曲を追加

  ImportDialog(v-model="importOpen" :default-folder="isAll ? undefined : folderName")

  //- フォルダ名変更
  v-dialog(v-model="renameDialog" max-width="420")
    v-card(rounded="xl")
      v-card-title.font-weight-black フォルダ名を変更
      v-card-text
        v-text-field(v-model="renameValue" label="新しいフォルダ名" variant="outlined" autofocus hide-details)
        p.text-caption.mt-2 既存のフォルダ名を指定すると、そのフォルダにまとめられます。
      v-card-actions
        v-spacer
        v-btn(variant="text" @click="renameDialog = false") キャンセル
        v-btn(color="primary" variant="flat" :disabled="!renameValue.trim()" @click="doRename") 変更

  //- 曲の移動
  v-dialog(v-model="moveDialog" max-width="420")
    v-card(rounded="xl")
      v-card-title.font-weight-black 別のフォルダへ移動
      v-card-text
        p.mb-3.text-body-2 「{{ targetTrack?.title }}」の移動先
        v-combobox(
          v-model="moveValue"
          :items="library.folders.map((f) => f.name)"
          label="フォルダ名"
          variant="outlined"
          hide-details
        )
      v-card-actions
        v-spacer
        v-btn(variant="text" @click="moveDialog = false") キャンセル
        v-btn(color="primary" variant="flat" :disabled="!moveValue?.trim()" @click="doMove") 移動

  //- 曲の削除
  v-dialog(v-model="removeDialog" max-width="420")
    v-card(rounded="xl")
      v-card-title.font-weight-black 曲を削除しますか？
      v-card-text 「{{ targetTrack?.title }}」をライブラリから削除します。アプリ内にコピーしたファイルも消えます（取り込み元のファイルは残ります）。
      v-card-actions
        v-spacer
        v-btn(variant="text" @click="removeDialog = false") キャンセル
        v-btn(color="error" variant="flat" @click="doRemove") 削除

  //- フォルダ削除
  v-dialog(v-model="deleteFolderDialog" max-width="420")
    v-card(rounded="xl")
      v-card-title.font-weight-black フォルダを削除しますか？
      v-card-text 「{{ folderName }}」の {{ tracks.length }} 曲をライブラリから削除します。この操作は取り消せません。
      v-card-actions
        v-spacer
        v-btn(variant="text" @click="deleteFolderDialog = false") キャンセル
        v-btn(color="error" variant="flat" @click="doDeleteFolder") 削除
</template>

<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import CoverArt from '@/components/media/CoverArt.vue'
import TrackList from '@/components/media/TrackList.vue'
import ImportDialog from '@/components/library/ImportDialog.vue'
import { localTrackToPlayable, type PlayableTrack } from '@/lib/types'
import { compareTracks, useLibraryStore } from '@/stores/library'
import { usePlayerStore } from '@/stores/player'
import { useSettingsStore } from '@/stores/settings'
import { useUiStore } from '@/stores/ui'

const route = useRoute()
const router = useRouter()
const library = useLibraryStore()
const player = usePlayerStore()
const settings = useSettingsStore()
const ui = useUiStore()

const isAll = computed(() => route.query.all === '1')
const folderName = computed(() => String(route.query.name ?? ''))

useHead({
  title: computed(() =>
    `${isAll.value ? 'すべての曲' : folderName.value} | Dopamine`,
  ),
})

const sortOptions = [
  { value: 'trackNo', label: 'アルバム・トラック番号順' },
  { value: 'title', label: 'タイトル順' },
  { value: 'artist', label: 'アーティスト順' },
  { value: 'fileName', label: 'ファイル名順' },
  { value: 'addedAt', label: '追加が新しい順' },
] as const

const localTracks = computed(() => {
  const list = isAll.value
    ? [...library.tracks]
    : library.tracks.filter((t) => t.folder === folderName.value)
  return list.sort(compareTracks(settings.library.sort))
})

const tracks = computed(() => localTracks.value.map(localTrackToPlayable))

const totalDuration = computed(() =>
  localTracks.value.reduce((s, t) => s + (t.duration ?? 0), 0),
)

const heroCover = computed(
  () => localTracks.value.find((t) => t.hasCover)?.id,
)

// ---- フォルダ名変更 ----
const renameDialog = ref(false)
const renameValue = ref('')
const openRename = () => {
  renameValue.value = folderName.value
  renameDialog.value = true
}
const doRename = async () => {
  const to = renameValue.value.trim()
  if (!to || to === folderName.value) {
    renameDialog.value = false
    return
  }
  await library.renameFolder(folderName.value, to)
  renameDialog.value = false
  ui.notify('フォルダ名を変更しました')
  router.replace({ path: '/folder', query: { name: to } })
}

// ---- 曲の移動・削除 ----
const targetTrack = ref<PlayableTrack | null>(null)
const moveDialog = ref(false)
const moveValue = ref('')
const removeDialog = ref(false)

const openMove = (t: PlayableTrack) => {
  targetTrack.value = t
  moveValue.value = ''
  moveDialog.value = true
}
const doMove = async () => {
  if (!targetTrack.value || !moveValue.value?.trim()) return
  await library.moveTracks([targetTrack.value.id], moveValue.value)
  moveDialog.value = false
  ui.notify(`「${moveValue.value.trim()}」へ移動しました`)
}

const openRemove = (t: PlayableTrack) => {
  targetTrack.value = t
  removeDialog.value = true
}
const doRemove = async () => {
  if (!targetTrack.value) return
  player.removeKeys(new Set([targetTrack.value.key]))
  await library.remove([targetTrack.value.id])
  removeDialog.value = false
  ui.notify('削除しました')
}

// ---- フォルダ削除 ----
const deleteFolderDialog = ref(false)
const doDeleteFolder = async () => {
  player.removeKeys(new Set(tracks.value.map((t) => t.key)))
  await library.removeFolder(folderName.value)
  deleteFolderDialog.value = false
  ui.notify('フォルダを削除しました')
  router.replace('/')
}

const importOpen = ref(false)
</script>

<style lang="scss" scoped>
.hero {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 8px 8px 16px;

  .hero-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
}
</style>
