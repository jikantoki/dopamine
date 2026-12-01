<template lang="pug">
.page
  PageHeader(
    title="ライブラリ"
    :subtitle="library.tracks.length ? `${library.tracks.length}曲・${library.folders.length}フォルダ` : 'ローカルの音楽'"
  )
    v-btn(
      icon="mdi-magnify"
      variant="text"
      aria-label="検索"
      @click="$router.push('/search')"
    )
    v-btn(
      icon="mdi-plus"
      variant="tonal"
      color="primary"
      aria-label="音楽を取り込む"
      @click="importOpen = true"
    )

  .page-body
    .page-narrow
      //- 空のとき
      .empty-state(v-if="library.loaded && library.tracks.length === 0")
        v-icon(size="72") mdi-music-box-multiple-outline
        p.title まだ曲がありません
        p.desc 端末の音楽ファイルを取り込むと、フォルダごとに整理して再生できます。
        v-btn(
          color="primary"
          size="large"
          rounded="pill"
          prepend-icon="mdi-plus"
          @click="importOpen = true"
        ) 音楽を取り込む
        v-btn(
          variant="text"
          prepend-icon="mdi-server-network"
          @click="$router.push('/subsonic')"
        ) Subsonic サーバーで聴く

      template(v-else-if="library.tracks.length")
        //- すべての曲
        .all-card(v-ripple @click="$router.push({ path: '/folder', query: { all: '1' } })")
          .all-icon
            v-icon(size="28") mdi-music-note-eighth
          .all-text
            p.t すべての曲
            p.s {{ library.tracks.length }}曲 ・ {{ formatTotalDuration(totalDuration) }}
          v-btn(
            icon="mdi-shuffle-variant"
            color="primary"
            variant="flat"
            aria-label="すべてシャッフル再生"
            @click.stop="shuffleAll"
          )

        p.section-title フォルダ
        .folder-grid
          .folder-card(
            v-for="f in library.folders"
            :key="f.name"
            v-ripple
            @click="openFolder(f.name)"
          )
            CoverArt(
              :cover-id="f.coverTrackId"
              size="100%"
              radius="14px"
              icon="mdi-folder-music"
            )
            p.name {{ folderLeaf(f.name) }}
            p.meta
              span {{ f.count }}曲
              span(v-if="f.duration")  ・ {{ formatTotalDuration(f.duration) }}
            p.parent(v-if="folderParent(f.name)") {{ folderParent(f.name) }}

      .d-flex.justify-center.pa-12(v-else)
        v-progress-circular(indeterminate color="primary")

  ImportDialog(v-model="importOpen")
</template>

<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import CoverArt from '@/components/media/CoverArt.vue'
import ImportDialog from '@/components/library/ImportDialog.vue'
import { localTrackToPlayable } from '@/lib/types'
import { compareTracks, useLibraryStore } from '@/stores/library'
import { usePlayerStore } from '@/stores/player'

useHead({ title: 'ライブラリ | Dopamine' })

const library = useLibraryStore()
const player = usePlayerStore()
const router = useRouter()
const importOpen = ref(false)

const totalDuration = computed(() =>
  library.tracks.reduce((s, t) => s + (t.duration ?? 0), 0),
)

const openFolder = (name: string) => {
  router.push({ path: '/folder', query: { name } })
}

const shuffleAll = () => {
  const list = [...library.tracks]
    .sort(compareTracks('trackNo'))
    .map(localTrackToPlayable)
  player.shufflePlay(list)
}
</script>

<style lang="scss" scoped>
.all-card {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 14px 14px 16px;
  margin-top: 4px;
  border-radius: 18px;
  cursor: pointer;
  background: linear-gradient(
    120deg,
    rgba(var(--v-theme-primary), 0.22),
    rgba(var(--v-theme-secondary), 0.18)
  );

  .all-icon {
    width: 52px;
    height: 52px;
    border-radius: 14px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgb(var(--v-theme-primary));
    color: #fff;
  }

  .all-text {
    flex: 1;
    min-width: 0;

    p {
      margin: 0;
    }

    .t {
      font-weight: 900;
      font-size: 1.1rem;
    }

    .s {
      font-size: 0.8rem;
      opacity: 0.7;
    }
  }
}

.folder-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 14px;
  padding: 0 4px;

  .folder-card {
    cursor: pointer;
    border-radius: 16px;
    padding: 6px;
    min-width: 0;

    .cover-art {
      aspect-ratio: 1;
      height: auto !important;
    }

    p {
      margin: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .name {
      font-weight: 800;
      font-size: 0.92rem;
      margin-top: 8px;
    }

    .meta {
      font-size: 0.75rem;
      opacity: 0.6;
    }

    .parent {
      font-size: 0.68rem;
      opacity: 0.45;
    }
  }
}
</style>
