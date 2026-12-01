<template lang="pug">
.page
  PageHeader(title="検索")
  .search-bar
    v-text-field(
      v-model="query"
      placeholder="曲名・アーティスト・アルバム・ファイル名"
      prepend-inner-icon="mdi-magnify"
      variant="solo-filled"
      flat
      rounded="pill"
      clearable
      hide-details
      autofocus
      density="comfortable"
      @keydown.enter="($event.target as HTMLInputElement).blur()"
    )
  v-tabs.px-2(v-model="target" color="primary" density="compact" style="flex: 0 0 auto")
    v-tab(value="local")
      | ローカル
      v-badge.ml-2(v-if="keywords.length" :content="localResults.length" inline color="primary")
    v-tab(value="subsonic" :disabled="!subsonicConfigured")
      | Subsonic
      v-badge.ml-2(
        v-if="keywords.length && subsonicResult"
        :content="subsonicResult.song.length"
        inline
        color="secondary"
      )

  .page-body
    .page-narrow
      //- ===== ローカル =====
      template(v-if="target === 'local'")
        .chips
          span.chip-label 対象:
          v-chip(
            v-for="f in allFields"
            :key="f"
            :color="fields.includes(f) ? 'primary' : undefined"
            :variant="fields.includes(f) ? 'flat' : 'outlined'"
            size="small"
            @click="toggleField(f)"
          ) {{ SEARCH_FIELD_LABELS[f] }}

        .empty-state(v-if="!keywords.length")
          v-icon(size="56") mdi-text-search
          p.desc
            | ファイル名のほか、タグ（ID3 など）のタイトル・アーティスト名・アルバム名で検索できます。
            br
            | スペース区切りで AND 検索。ひらがな／カタカナ・全角／半角は区別しません。
        template(v-else)
          .d-flex.align-center.px-2.my-2(v-if="localResults.length")
            span.text-body-2.text-medium-emphasis {{ localResults.length }}件
            v-spacer
            v-btn(
              size="small"
              variant="tonal"
              color="primary"
              prepend-icon="mdi-play"
              @click="player.playList(localShown, 0, { shuffle: false })"
            ) 結果をすべて再生
          TrackList(
            :tracks="localShown"
            :highlights="localHighlights"
            show-folder
            show-folder-link
          )
            template(#empty)
              p.text-center.text-medium-emphasis.pa-8 「{{ query }}」に一致する曲はありません
          p.text-center.text-caption.text-medium-emphasis(v-if="localResults.length > LOCAL_LIMIT")
            | 上位 {{ LOCAL_LIMIT }} 件を表示しています。キーワードを追加して絞り込んでください。

      //- ===== Subsonic =====
      template(v-else)
        p.text-caption.text-medium-emphasis.px-2.mt-2 サーバー側でタイトル・アーティスト・アルバム名を検索します。
        .d-flex.justify-center.pa-8(v-if="subsonicLoading")
          v-progress-circular(indeterminate color="primary")
        v-alert.my-3(v-else-if="subsonicError" type="error" variant="tonal" density="compact") {{ subsonicError }}
        template(v-else-if="subsonicResult && keywords.length")
          template(v-if="subsonicResult.artist.length")
            p.section-title アーティスト
            .artist-row
              .artist-chip(
                v-for="a in subsonicResult.artist"
                :key="a.id"
                v-ripple
                @click="$router.push(`/subsonic/artist/${a.id}`)"
              )
                CoverArt(source="subsonic" :cover-id="a.coverArt" :size="56" radius="50%" :request-size="120" icon="mdi-account-music")
                span {{ a.name }}
          p.section-title 曲
          TrackList(:tracks="subsonicTracks")
            template(#empty)
              p.text-center.text-medium-emphasis.pa-8 一致する曲はありません
          template(v-if="subsonicResult.album.length")
            p.section-title アルバム
            AlbumGrid(:albums="subsonicResult.album")
</template>

<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import CoverArt from '@/components/media/CoverArt.vue'
import TrackList from '@/components/media/TrackList.vue'
import AlbumGrid from '@/components/subsonic/AlbumGrid.vue'
import {
  SEARCH_FIELD_LABELS,
  matchFields,
  splitKeywords,
  type SearchField,
} from '@/lib/search'
import {
  isConfigured,
  subsonicApi,
  subsonicSongToPlayable,
} from '@/lib/subsonic'
import { localTrackToPlayable, type PlayableTrack } from '@/lib/types'
import { compareTracks, useLibraryStore } from '@/stores/library'
import { usePlayerStore } from '@/stores/player'
import { useSettingsStore } from '@/stores/settings'

useHead({ title: '検索 | Dopamine' })

const route = useRoute()
const router = useRouter()
const library = useLibraryStore()
const player = usePlayerStore()
const settings = useSettingsStore()

const LOCAL_LIMIT = 300

const query = ref(String(route.query.q ?? ''))
const debounced = ref(query.value)
let timer: ReturnType<typeof setTimeout> | null = null
watch(query, (q) => {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    debounced.value = q ?? ''
    router.replace({ query: { ...route.query, q: q || undefined } })
  }, 250)
})

const keywords = computed(() => splitKeywords(debounced.value))

const subsonicConfigured = computed(() => isConfigured(settings.subsonic))
const target = ref<'local' | 'subsonic'>(
  route.query.target === 'subsonic' ? 'subsonic' : 'local',
)
watch(target, (t) => router.replace({ query: { ...route.query, target: t } }))

// ---- ローカル検索 ----
const allFields: SearchField[] = ['title', 'artist', 'album', 'fileName']
const fields = ref<SearchField[]>([...allFields])
const toggleField = (f: SearchField) => {
  if (fields.value.includes(f)) {
    if (fields.value.length > 1) {
      fields.value = fields.value.filter((x) => x !== f)
    }
  } else {
    fields.value = [...fields.value, f]
  }
}

const localMatches = computed(() => {
  if (!keywords.value.length) return []
  const res: { track: PlayableTrack; hits: SearchField[] }[] = []
  const sorted = [...library.tracks].sort(compareTracks('artist'))
  for (const t of sorted) {
    const hits = matchFields(t, keywords.value, fields.value)
    if (hits) res.push({ track: localTrackToPlayable(t), hits })
  }
  return res
})
const localResults = computed(() => localMatches.value.map((m) => m.track))
const localShown = computed(() => localResults.value.slice(0, LOCAL_LIMIT))
const localHighlights = computed(() =>
  Object.fromEntries(localMatches.value.map((m) => [m.track.key, m.hits])),
)

// ---- Subsonic 検索 ----
const subsonicLoading = ref(false)
const subsonicError = ref('')
const subsonicResult = ref<Awaited<
  ReturnType<typeof subsonicApi.search3>
> | null>(null)
const subsonicTracks = computed(() =>
  (subsonicResult.value?.song ?? []).map((s) => subsonicSongToPlayable(s)),
)

let searchSeq = 0
const runSubsonicSearch = async () => {
  if (!subsonicConfigured.value) return
  const q = debounced.value.trim()
  if (!q) {
    subsonicResult.value = null
    return
  }
  const seq = ++searchSeq
  subsonicLoading.value = true
  subsonicError.value = ''
  try {
    const r = await subsonicApi.search3(settings.subsonic, q)
    if (seq === searchSeq) subsonicResult.value = r
  } catch (e: any) {
    if (seq === searchSeq) subsonicError.value = e.message
  } finally {
    if (seq === searchSeq) subsonicLoading.value = false
  }
}

watch([debounced, subsonicConfigured], runSubsonicSearch, { immediate: true })

onMounted(() => library.load())
</script>

<style lang="scss" scoped>
.search-bar {
  padding: 0 12px 8px;
  max-width: 784px;
  width: 100%;
  margin: 0 auto;
  flex-shrink: 0;
}

.chips {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 12px 4px 4px;

  .chip-label {
    font-size: 0.75rem;
    opacity: 0.6;
    margin-right: 2px;
  }

  .v-chip {
    margin: 0;
  }
}

.artist-row {
  display: flex;
  gap: 12px;
  overflow-x: auto;
  padding: 0 4px 8px;

  .artist-chip {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    width: 76px;
    flex-shrink: 0;
    cursor: pointer;
    border-radius: 12px;
    padding: 4px;

    span {
      font-size: 0.75rem;
      font-weight: 700;
      text-align: center;
      width: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }
}
</style>
