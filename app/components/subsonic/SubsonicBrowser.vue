<template lang="pug">
.subsonic-browser
  NotConfigured(v-if="!configured")

  template(v-else)
    v-tabs.px-2(
      v-model="tab"
      color="primary"
      density="compact"
      grow
      style="flex: 0 0 auto"
    )
      v-tab(value="albums") アルバム
      v-tab(value="artists") アーティスト
      v-tab(value="folders") フォルダ
      v-tab(value="songs") 全ての曲

    //- 横スワイプでタブを切り替え
    v-window.tab-window(v-model="tab")
      //- ===== アルバム =====
      v-window-item(value="albums")
        .page-body
          .page-narrow
            v-alert.my-3(v-if="error" type="error" variant="tonal" density="compact")
              | {{ error }}
              template(#append)
                v-btn(size="small" variant="text" @click="reload") 再試行
            //- チップの横スクロールではタブを切り替えない
            .chips(@touchstart.stop @touchmove.stop @touchend.stop)
              v-chip(
                v-for="t in albumTypes"
                :key="t.value"
                :color="albumType === t.value ? 'primary' : undefined"
                :variant="albumType === t.value ? 'flat' : 'tonal'"
                size="small"
                @click="albumType = t.value"
              ) {{ t.label }}
            AlbumGrid(:albums="albums")
            .d-flex.justify-center.my-4
              v-btn(
                v-if="albumsHasMore && albums.length"
                variant="tonal"
                :loading="loading"
                @click="loadAlbums(false)"
              ) もっと見る
              v-progress-circular(v-else-if="loading" indeterminate color="primary")
            p.text-center.text-medium-emphasis(v-if="!loading && !albums.length && !error") アルバムがありません
            .fab-space

      //- ===== アーティスト =====
      v-window-item(value="artists")
        .page-body
          .page-narrow
            v-alert.my-3(v-if="error" type="error" variant="tonal" density="compact")
              | {{ error }}
              template(#append)
                v-btn(size="small" variant="text" @click="reload") 再試行
            .d-flex.justify-center.my-6(v-if="loading && !artistGroups.length")
              v-progress-circular(indeterminate color="primary")
            template(v-for="g in artistGroups" :key="g.name")
              p.section-title {{ g.name }}
              v-list.bg-transparent.py-0(density="comfortable")
                v-list-item(
                  v-for="a in g.artist"
                  :key="a.id"
                  :title="a.name"
                  :subtitle="a.albumCount ? `${a.albumCount}枚のアルバム` : undefined"
                  rounded="lg"
                  @click="$router.push(`/subsonic/artist/${a.id}`)"
                )
                  template(#prepend)
                    CoverArt.mr-3(
                      source="subsonic"
                      :cover-id="a.coverArt"
                      :size="40"
                      radius="50%"
                      :request-size="100"
                      icon="mdi-account-music"
                    )
            .fab-space

      //- ===== フォルダ（実際のフォルダ構成）。画面を切り替えずにこの中で階層を移動する =====
      v-window-item(value="folders")
        .page-body(ref="folderBody")
          .page-narrow
            .crumbs(v-if="folderPath")
              v-btn(
                icon="mdi-arrow-up"
                variant="tonal"
                size="small"
                density="comfortable"
                aria-label="上のフォルダへ"
                @click="openFolder(parentPath)"
              )
              .crumb-list(@touchstart.stop @touchmove.stop @touchend.stop)
                button.crumb(type="button" @click="openFolder('')")
                  v-icon(size="16") mdi-folder-home-outline
                template(v-for="(c, i) in crumbs" :key="c.path")
                  v-icon.sep(size="14") mdi-chevron-right
                  button.crumb(
                    type="button"
                    :class="{ current: i === crumbs.length - 1 }"
                    @click="openFolder(c.path)"
                  ) {{ c.name }}
            SubsonicFolderView(:path="folderPath" @open="openFolder")
            .fab-space

      //- ===== 全ての曲（曲名順） =====
      v-window-item(value="songs")
        .page-body
          .page-narrow
            SubsonicAllSongs
            .fab-space

    //- ランダム再生
    v-btn.random-fab(
      color="primary"
      rounded="pill"
      size="large"
      prepend-icon="mdi-shuffle-variant"
      :loading="randomLoading"
      elevation="6"
      @click="playRandom"
    ) ランダム再生
</template>

<script setup lang="ts">
import CoverArt from '@/components/media/CoverArt.vue'
import AlbumGrid from '@/components/subsonic/AlbumGrid.vue'
import NotConfigured from '@/components/subsonic/NotConfigured.vue'
import SubsonicAllSongs from '@/components/subsonic/SubsonicAllSongs.vue'
import SubsonicFolderView from '@/components/subsonic/SubsonicFolderView.vue'
import {
  isConfigured,
  subsonicApi,
  subsonicSongToPlayable,
  type AlbumListType,
  type SubsonicAlbum,
  type SubsonicArtist,
} from '@/lib/subsonic'
import { usePlayerStore } from '@/stores/player'
import { useSettingsStore } from '@/stores/settings'
import { useSubsonicLibraryStore } from '@/stores/subsonicLibrary'
import { useUiStore } from '@/stores/ui'

const settings = useSettingsStore()
const player = usePlayerStore()
const library = useSubsonicLibraryStore()
const ui = useUiStore()
const route = useRoute()
const router = useRouter()

const cfg = computed(() => settings.subsonic)
const configured = computed(() => isConfigured(cfg.value))

type Tab = 'albums' | 'artists' | 'folders' | 'songs'
const TABS: Tab[] = ['albums', 'artists', 'folders', 'songs']
const tab = ref<Tab>(
  TABS.includes(route.query.tab as Tab) ? (route.query.tab as Tab) : 'albums',
)
watch(tab, (t) => {
  router.replace({ query: { ...route.query, tab: t } })
})
watch(
  () => route.query.tab,
  (t) => {
    if (t && t !== tab.value && TABS.includes(t as Tab)) tab.value = t as Tab
  },
)

const loading = ref(false)
const error = ref('')

// ---- アルバム ----
const albumTypes: { value: AlbumListType; label: string }[] = [
  { value: 'newest', label: '新着' },
  { value: 'alphabeticalByName', label: '名前順' },
  { value: 'alphabeticalByArtist', label: 'アーティスト順' },
  { value: 'recent', label: '最近再生' },
  { value: 'frequent', label: 'よく再生' },
  { value: 'starred', label: 'お気に入り' },
  { value: 'random', label: 'ランダム' },
]
const albumType = ref<AlbumListType>('newest')
const albums = ref<SubsonicAlbum[]>([])
const albumsHasMore = ref(true)
const PAGE = 60

const loadAlbums = async (reset: boolean) => {
  loading.value = true
  error.value = ''
  try {
    const offset = reset ? 0 : albums.value.length
    const list = await subsonicApi.getAlbumList2(
      cfg.value,
      albumType.value,
      PAGE,
      offset,
    )
    albums.value = reset ? list : [...albums.value, ...list]
    albumsHasMore.value = list.length === PAGE
  } catch (e: any) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}
watch(albumType, () => loadAlbums(true))

// ---- アーティスト ----
const artistGroups = ref<{ name: string; artist: SubsonicArtist[] }[]>([])
const loadArtists = async () => {
  loading.value = true
  error.value = ''
  try {
    artistGroups.value = await subsonicApi.getArtists(cfg.value)
  } catch (e: any) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

// ---- フォルダ（タブ内で階層移動。戻るボタンで上の階層に戻れるよう URL に持つ） ----
const folderBody = ref<HTMLElement | null>(null)
const folderPath = computed(() => String(route.query.path ?? ''))
const parentPath = computed(() =>
  folderPath.value.split('/').slice(0, -1).join('/'),
)
const crumbs = computed(() => {
  const parts = folderPath.value.split('/').filter(Boolean)
  return parts.map((name, i) => ({
    name,
    path: parts.slice(0, i + 1).join('/'),
  }))
})
const openFolder = (path: string) => {
  if (path === folderPath.value) return
  router.push({
    query: { ...route.query, tab: 'folders', path: path || undefined },
  })
}
watch(folderPath, () => {
  folderBody.value?.scrollTo({ top: 0 })
})

// ---- ランダム再生 ----
const randomLoading = ref(false)
const playRandom = async () => {
  randomLoading.value = true
  try {
    const songs = await subsonicApi.getRandomSongs(cfg.value, 100)
    if (!songs.length) {
      ui.notify('曲が見つかりませんでした')
      return
    }
    await player.playList(songs.map((s) => subsonicSongToPlayable(s)), 0, {
      shuffle: false,
    })
    ui.notify(`ランダムに${songs.length}曲を再生します`)
  } catch (e: any) {
    ui.notify(e?.message ?? 'ランダム再生できませんでした', 'error')
  } finally {
    randomLoading.value = false
  }
}

const loadTab = (force = false) => {
  if (!configured.value) return
  switch (tab.value) {
    case 'albums':
      if (force || !albums.value.length) loadAlbums(true)
      break
    case 'artists':
      if (force || !artistGroups.value.length) loadArtists()
      break
    case 'folders':
    case 'songs':
      if (force) library.load(true)
      else library.ensure()
      break
  }
}

const reload = () => loadTab(true)

watch(tab, () => loadTab())
onMounted(() => loadTab())

// 設定が変わったら読み直す
watch(
  () => [cfg.value.url, cfg.value.username, cfg.value.password, cfg.value.legacyAuth],
  () => {
    albums.value = []
    artistGroups.value = []
    library.clear()
    loadTab()
  },
)

const busy = computed(() => loading.value || library.loading)

defineExpose({ reload, loading: busy })
</script>

<style lang="scss" scoped>
.tab-window {
  flex: 1 1 auto;
  min-height: 0;

  :deep(.v-window__container) {
    height: 100% !important;
  }

  :deep(.v-window-item) {
    height: 100%;
  }

  .page-body {
    height: 100%;
  }
}

.crumbs {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 4px 4px;

  .crumb-list {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 2px;
    overflow-x: auto;
    white-space: nowrap;
    scrollbar-width: none;
  }

  .crumb {
    display: inline-flex;
    align-items: center;
    padding: 4px 8px;
    border-radius: 8px;
    font-size: 0.82rem;
    font-weight: 700;
    opacity: 0.7;

    &.current {
      opacity: 1;
      color: rgb(var(--v-theme-primary));
    }
  }

  .sep {
    opacity: 0.4;
    flex-shrink: 0;
  }
}

.subsonic-browser {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}

.random-fab {
  position: absolute;
  right: 16px;
  bottom: 12px;
  z-index: 5;
  box-shadow: 0 8px 24px rgba(var(--v-theme-primary), 0.45) !important;
}

/** ランダム再生ボタンで最後の行が隠れないように */
.fab-space {
  height: 72px;
}

:deep(.v-tab) {
  min-width: 0 !important;
  padding: 0 6px !important;
  letter-spacing: 0.02em;
}

.chips {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding: 12px 4px;
  scrollbar-width: none;

  .v-chip {
    margin: 0;
    flex-shrink: 0;
  }
}
</style>
