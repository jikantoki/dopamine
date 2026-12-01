<template lang="pug">
.folder-view
  //- 読み込み中
  .loading-state(v-if="store.loading && !store.loaded")
    v-progress-circular(indeterminate color="primary")
    p 曲一覧を読み込んでいます… {{ store.progress ? `${store.progress}曲` : '' }}

  v-alert.my-3(v-else-if="store.error && !store.loaded" type="error" variant="tonal" density="compact")
    | {{ store.error }}
    template(#append)
      v-btn(size="small" variant="text" @click="store.load(true)") 再試行

  template(v-else-if="node")
    v-alert.my-2(
      v-if="!store.realPaths && !path"
      type="info"
      variant="tonal"
      density="compact"
      icon="mdi-information-outline"
    ) このサーバーからは実際のフォルダ構成を取得できなかったため、「アーティスト / アルバム」で表示しています。

    //- このフォルダをまとめて再生
    .folder-actions(v-if="node.total > 0")
      span.count {{ node.folders.length ? `${node.folders.length}フォルダ ・ ` : '' }}{{ node.total }}曲
      v-spacer
      v-btn(
        size="small"
        color="primary"
        rounded="pill"
        prepend-icon="mdi-play"
        @click="playAll(false)"
      ) すべて再生
      v-btn(
        size="small"
        variant="tonal"
        rounded="pill"
        icon="mdi-shuffle-variant"
        aria-label="シャッフル再生"
        @click="playAll(true)"
      )

    //- サブフォルダ
    .folder-list(v-if="node.folders.length")
      .folder-row(
        v-for="f in folders"
        :key="f.path"
        v-ripple
        @click="open(f.path)"
      )
        .folder-icon
          v-icon(size="26") mdi-folder
        .body
          p.name {{ f.name }}
          p.meta {{ f.folders.length ? `${f.folders.length}フォルダ ・ ` : '' }}{{ f.total }}曲
        v-icon.chev(size="20") mdi-chevron-right

    //- 直下の曲
    template(v-if="node.tracks.length")
      p.section-title(v-if="node.folders.length") このフォルダの曲
      TrackList(:tracks="node.tracks")

  p.text-center.text-medium-emphasis.pa-8(v-else-if="store.loaded") フォルダが見つかりません
</template>

<script setup lang="ts">
import TrackList from '@/components/media/TrackList.vue'
import { usePlayerStore } from '@/stores/player'
import {
  useSubsonicLibraryStore,
  type FolderNode,
} from '@/stores/subsonicLibrary'

const props = withDefaults(defineProps<{ path?: string }>(), { path: '' })
const emit = defineEmits<{ open: [path: string] }>()

const store = useSubsonicLibraryStore()
const player = usePlayerStore()

const node = computed(() => store.folder(props.path))
const folders = computed(
  () =>
    (node.value?.folders ?? [])
      .map((p) => store.folder(p))
      .filter(Boolean) as FolderNode[],
)

const open = (path: string) => emit('open', path)

/** サブフォルダも含めて再生 */
const playAll = (shuffle: boolean) => {
  const list = store.tracksUnder(props.path)
  if (shuffle) player.shufflePlay(list)
  else player.playList(list, 0, { shuffle: false })
}

onMounted(() => store.ensure())
</script>

<style lang="scss" scoped>
.loading-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 48px 0;

  p {
    margin: 0;
    font-size: 0.85rem;
    opacity: 0.7;
  }
}

.folder-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 4px 8px 8px;

  .count {
    font-size: 0.8rem;
    opacity: 0.65;
  }
}

.folder-list {
  display: flex;
  flex-direction: column;
}

.folder-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 8px 8px 12px;
  border-radius: 12px;
  cursor: pointer;

  &:hover {
    background: rgba(var(--v-theme-on-surface), 0.04);
  }

  .folder-icon {
    width: 44px;
    height: 44px;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(var(--v-theme-primary), 0.14);
    color: rgb(var(--v-theme-primary));
    flex-shrink: 0;
  }

  .body {
    flex: 1;
    min-width: 0;

    p {
      margin: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .name {
      font-weight: 700;
      font-size: 0.98rem;
    }

    .meta {
      font-size: 0.78rem;
      opacity: 0.6;
    }
  }

  .chev {
    opacity: 0.4;
  }
}
</style>
