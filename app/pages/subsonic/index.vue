<template lang="pug">
.page
  PageHeader(title="Subsonic" :subtitle="serverLabel")
    v-btn(
      v-if="configured"
      icon="mdi-refresh"
      variant="text"
      aria-label="再読み込み"
      :loading="loading"
      @click="reload"
    )
    v-btn(
      icon="mdi-cog-outline"
      variant="text"
      aria-label="サーバー設定"
      @click="$router.push('/settings/subsonic')"
    )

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
      v-tab(value="random") ランダム

    .page-body(ref="body")
      .page-narrow
        v-alert.my-3(
          v-if="error"
          type="error"
          variant="tonal"
          density="compact"
        )
          | {{ error }}
          template(#append)
            v-btn(size="small" variant="text" @click="reload") 再試行

        //- ===== アルバム =====
        template(v-if="tab === 'albums'")
          .chips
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

        //- ===== アーティスト =====
        template(v-else-if="tab === 'artists'")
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

        //- ===== フォルダ =====
        template(v-else-if="tab === 'folders'")
          v-select.mt-3(
            v-if="musicFolders.length > 1"
            v-model="musicFolderId"
            :items="[{ title: 'すべて', value: '' }, ...musicFolders.map((f) => ({ title: f.name || String(f.id), value: String(f.id) }))]"
            label="ミュージックフォルダ"
            variant="outlined"
            density="compact"
            hide-details
          )
          .d-flex.justify-center.my-6(v-if="loading && !indexes")
            v-progress-circular(indeterminate color="primary")
          template(v-if="indexes")
            template(v-for="g in indexes.index" :key="g.name")
              p.section-title {{ g.name }}
              v-list.bg-transparent.py-0(density="compact")
                v-list-item(
                  v-for="a in g.artist"
                  :key="a.id"
                  :title="a.name"
                  prepend-icon="mdi-folder-outline"
                  rounded="lg"
                  @click="$router.push(`/subsonic/dir/${a.id}`)"
                )
            template(v-if="indexTracks.length")
              p.section-title 直下のファイル
              TrackList(:tracks="indexTracks")

        //- ===== ランダム =====
        template(v-else-if="tab === 'random'")
          .d-flex.ga-2.my-3
            v-btn(
              color="primary"
              rounded="pill"
              prepend-icon="mdi-play"
              :disabled="!randomTracks.length"
              @click="player.playList(randomTracks, 0, { shuffle: false })"
            ) すべて再生
            v-btn(
              variant="tonal"
              rounded="pill"
              prepend-icon="mdi-dice-multiple-outline"
              :loading="loading"
              @click="loadRandom"
            ) 入れ替える
          TrackList(:tracks="randomTracks")
</template>

<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import CoverArt from '@/components/media/CoverArt.vue'
import TrackList from '@/components/media/TrackList.vue'
import AlbumGrid from '@/components/subsonic/AlbumGrid.vue'
import NotConfigured from '@/components/subsonic/NotConfigured.vue'
import {
  isConfigured,
  normalizeServerUrl,
  subsonicApi,
  subsonicSongToPlayable,
  type AlbumListType,
  type SubsonicAlbum,
  type SubsonicArtist,
  type SubsonicIndexes,
  type SubsonicMusicFolder,
} from '@/lib/subsonic'
import type { PlayableTrack } from '@/lib/types'
import { usePlayerStore } from '@/stores/player'
import { useSettingsStore } from '@/stores/settings'

useHead({ title: 'Subsonic | Dopamine' })

const settings = useSettingsStore()
const player = usePlayerStore()
const route = useRoute()
const router = useRouter()

const cfg = computed(() => settings.subsonic)
const configured = computed(() => isConfigured(cfg.value))
const serverLabel = computed(() =>
  configured.value
    ? `${cfg.value.username} @ ${normalizeServerUrl(cfg.value.url).replace(/^https?:\/\//, '')}`
    : '未接続',
)

type Tab = 'albums' | 'artists' | 'folders' | 'random'
const tab = ref<Tab>((route.query.tab as Tab) || 'albums')
watch(tab, (t) => {
  router.replace({ query: { ...route.query, tab: t } })
})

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

// ---- フォルダ ----
const musicFolders = ref<SubsonicMusicFolder[]>([])
const musicFolderId = ref('')
const indexes = ref<SubsonicIndexes | null>(null)
const indexTracks = computed<PlayableTrack[]>(() =>
  (indexes.value?.child ?? [])
    .filter((c) => !c.isDir)
    .map(subsonicSongToPlayable),
)
const loadFolders = async () => {
  loading.value = true
  error.value = ''
  try {
    if (!musicFolders.value.length) {
      musicFolders.value = await subsonicApi
        .getMusicFolders(cfg.value)
        .catch(() => [])
    }
    indexes.value = await subsonicApi.getIndexes(
      cfg.value,
      musicFolderId.value || undefined,
    )
  } catch (e: any) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}
watch(musicFolderId, () => {
  indexes.value = null
  loadFolders()
})

// ---- ランダム ----
const randomTracks = ref<PlayableTrack[]>([])
const loadRandom = async () => {
  loading.value = true
  error.value = ''
  try {
    const songs = await subsonicApi.getRandomSongs(cfg.value, 50)
    randomTracks.value = songs.map(subsonicSongToPlayable)
  } catch (e: any) {
    error.value = e.message
  } finally {
    loading.value = false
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
      if (force || !indexes.value) loadFolders()
      break
    case 'random':
      if (force || !randomTracks.value.length) loadRandom()
      break
  }
}

const reload = () => loadTab(true)

watch(tab, () => loadTab())
onMounted(() => loadTab())
</script>

<style lang="scss" scoped>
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
