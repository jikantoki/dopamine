<template lang="pug">
.page.track-page
  PageHeader(title="曲の詳細" back fallback="/")
  .page-body
    .page-narrow
      v-alert.my-3(v-if="notFound" type="error" variant="tonal" density="compact")
        | 曲が見つかりませんでした（ライブラリから削除された可能性があります）
      template(v-else-if="track")
        //- 曲名・ジャケット
        .hero
          CoverArt(
            :source="track.source"
            :cover-id="track.coverId"
            :server-id="track.serverId"
            :size="128"
            radius="16px"
            :request-size="400"
          )
          .hero-info
            p.name {{ track.title }}
            p.artist {{ track.artist || 'アーティスト不明' }}
            p.album(
              v-if="track.album"
              :class="{ link: canOpenAlbum }"
              @click="openAlbum"
            ) {{ track.album }}
            .hero-actions
              v-btn(
                color="primary"
                rounded="pill"
                size="small"
                :prepend-icon="isCurrent && player.isPlaying ? 'mdi-pause' : 'mdi-play'"
                @click="playThis"
              ) {{ isCurrent ? (player.isPlaying ? '一時停止' : '再生') : 'この曲を再生' }}
              v-btn(
                variant="tonal"
                rounded="pill"
                size="small"
                icon="mdi-playlist-play"
                aria-label="次に再生"
                @click="player.playNext([track]); ui.notify('次に再生します')"
              )
              v-btn(
                variant="tonal"
                rounded="pill"
                size="small"
                icon="mdi-playlist-plus"
                aria-label="キューに追加"
                @click="player.addToQueue([track]); ui.notify('キューに追加しました')"
              )

        v-tabs.detail-tabs(v-model="tab" color="primary" grow)
          v-tab(value="lyrics")
            v-icon(start size="18") mdi-microphone-variant
            | 歌詞
          v-tab(value="info")
            v-icon(start size="18") mdi-file-music-outline
            | ファイル情報

        .d-flex.justify-center.pa-10(v-if="loading")
          v-progress-circular(indeterminate color="primary")
        v-window.detail-window(v-else v-model="tab" :touch="true")
          //- ================= 歌詞 =================
          v-window-item(value="lyrics")
            template(v-if="currentLyrics")
              .lyrics-head
                .lyrics-sources(v-if="result && result.lyrics.length > 1")
                  button.src-chip(
                    v-for="(l, i) in result.lyrics"
                    :key="i"
                    type="button"
                    :class="{ active: i === lyricsIndex }"
                    @click="lyricsIndex = i"
                  ) {{ l.source }}{{ l.lang ? `（${l.lang}）` : '' }}
                p.lyrics-meta(v-else)
                  v-icon(size="14") {{ currentLyrics.synced ? 'mdi-timer-music-outline' : 'mdi-text' }}
                  span {{ currentLyrics.source }}{{ currentLyrics.synced ? '（時間に合わせて表示）' : '' }}
                v-btn(
                  v-if="currentLyrics.synced && isCurrent"
                  size="small"
                  variant="text"
                  :color="follow ? 'primary' : undefined"
                  prepend-icon="mdi-crosshairs-gps"
                  @click="resumeFollow"
                ) 追従
              .lyrics(
                ref="lyricsBox"
                :class="{ synced: currentLyrics.synced, live: currentLyrics.synced && isCurrent }"
                @wheel.passive="pauseFollow"
                @touchmove.passive="pauseFollow"
              )
                p.line(
                  v-for="(l, i) in currentLyrics.lines"
                  :key="i"
                  :data-i="i"
                  :class="{ active: i === activeIndex, past: activeIndex >= 0 && i < activeIndex, empty: !l.text.trim() }"
                  @click="seekLine(l.time)"
                ) {{ l.text || '♪' }}
              p.lyrics-hint(v-if="currentLyrics.synced && !isCurrent")
                | この曲を再生すると、歌っている行が光ります。行をタップするとその位置へ移動します。
            .empty-state(v-else)
              v-icon(size="48") mdi-microphone-off
              p.title 歌詞が見つかりませんでした
              p.hint(v-if="track.source === 'local'")
                | 音声ファイルに埋め込まれた歌詞（ID3 の USLT/SYLT、FLAC・Ogg の LYRICS）か、
                | 同じフォルダ・同じ名前の .lrc ファイルを読み込みます。.lrc を使うときは、フォルダごと取り込み直してください。
              p.hint(v-else)
                | サーバーに登録されている歌詞（ファイルに埋め込まれた歌詞や .lrc ファイル）を表示します。

          //- ================= ファイル情報 =================
          v-window-item(value="info")
            v-alert.mb-3(
              v-for="w in result?.warnings ?? []"
              :key="w"
              type="warning"
              variant="tonal"
              density="compact"
            ) {{ w }}
            .info-group(v-for="g in result?.groups ?? []" :key="g.title")
              template(v-if="g.rows.length")
                p.section-title {{ g.title }}
                .info-panel
                  .info-row(v-for="r in g.rows" :key="r.label")
                    span.label {{ r.label }}
                    span.value(:class="{ mono: r.mono }") {{ r.value }}
                    v-btn(
                      v-if="r.mono"
                      icon="mdi-content-copy"
                      variant="text"
                      size="x-small"
                      :aria-label="`${r.label}をコピー`"
                      @click="copy(r.value)"
                    )
</template>

<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import CoverArt from '@/components/media/CoverArt.vue'
import { activeLineIndex } from '@/lib/lyrics'
import { subsonicSongToPlayable } from '@/lib/subsonic'
import {
  loadLocalDetails,
  loadSubsonicDetails,
  type TrackDetailResult,
} from '@/lib/trackDetails'
import { localTrackToPlayable, type PlayableTrack } from '@/lib/types'
import { useLibraryStore } from '@/stores/library'
import { usePlayerStore } from '@/stores/player'
import { useSettingsStore } from '@/stores/settings'
import { useUiStore } from '@/stores/ui'

const route = useRoute()
const router = useRouter()
const player = usePlayerStore()
const library = useLibraryStore()
const settings = useSettingsStore()
const ui = useUiStore()

const key = computed(() => String(route.query.key ?? ''))
const tab = ref<'lyrics' | 'info'>(route.query.tab === 'info' ? 'info' : 'lyrics')
watch(tab, (t) => router.replace({ query: { ...route.query, tab: t } }))

const track = ref<PlayableTrack | null>(null)
const notFound = ref(false)
const loading = ref(true)
const result = ref<TrackDetailResult | null>(null)
const lyricsIndex = ref(0)

useHead({ title: computed(() => `${track.value?.title ?? '曲の詳細'} | Dopamine`) })

/** subsonic:<serverId>:<id> / subsonic:<id> / local:<id> */
const parseKey = (k: string) => {
  if (k.startsWith('local:')) return { source: 'local' as const, id: k.slice(6) }
  if (k.startsWith('subsonic:')) {
    const parts = k.split(':')
    if (parts.length >= 3) return { source: 'subsonic' as const, serverId: parts[1]!, id: parts.slice(2).join(':') }
    return { source: 'subsonic' as const, serverId: '', id: parts[1] ?? '' }
  }
  return null
}

const load = async () => {
  loading.value = true
  notFound.value = false
  result.value = null
  lyricsIndex.value = 0
  const p = parseKey(key.value)
  if (!p || !p.id) {
    notFound.value = true
    loading.value = false
    return
  }
  // キューにあればすぐ表示できる
  const known = [player.current, ...player.queue].find((t) => t?.key === key.value) ?? null
  try {
    if (p.source === 'local') {
      await library.load()
      const meta = library.tracks.find((t) => t.id === p.id)
      if (!meta) {
        notFound.value = true
        return
      }
      track.value = known ?? localTrackToPlayable(meta)
      result.value = await loadLocalDetails(
        meta,
        player.current?.key === key.value ? player.duration : undefined,
      )
    } else {
      const serverId = p.serverId || settings.activeServerId
      const server = settings.subsonicServers.find((s) => s.id === serverId)
      track.value = known
      const r = await loadSubsonicDetails(
        settings.serverConfig(serverId),
        p.id,
        server?.name ?? 'Subsonic',
        { title: known?.title ?? '', artist: known?.artist ?? '' },
      )
      if (r.song) track.value = known ?? subsonicSongToPlayable(r.song, serverId)
      else if (!track.value) notFound.value = true
      result.value = r
    }
  } catch (e: any) {
    console.error('[detail]', e)
    result.value = { groups: [], lyrics: [], warnings: [e?.message ?? '読み込みに失敗しました'] }
  } finally {
    loading.value = false
  }
}

watch(key, load, { immediate: true })

const isCurrent = computed(() => !!track.value && player.current?.key === track.value.key)

const canOpenAlbum = computed(() => {
  const t = track.value
  return (
    t?.source === 'subsonic' &&
    !!t.albumId &&
    (!t.serverId || t.serverId === settings.activeServerId)
  )
})
const openAlbum = () => {
  if (canOpenAlbum.value) router.push(`/subsonic/album/${track.value!.albumId}`)
  else if (track.value?.source === 'local' && track.value.folder) {
    router.push({ path: '/folder', query: { name: track.value.folder } })
  }
}

const playThis = () => {
  if (!track.value) return
  if (isCurrent.value) player.toggle()
  else player.playList([track.value], 0)
}

const copy = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text)
    ui.notify('コピーしました')
  } catch {
    ui.notify('コピーできませんでした', 'error')
  }
}

// ================= 歌詞（同期表示） =================
const currentLyrics = computed(() => result.value?.lyrics[lyricsIndex.value] ?? null)

/**
 * 再生位置は数百 ms〜1 秒ごとにしか届かないので、その間は経過時間から補う
 */
const now = ref(performance.now())
let anchor = { pos: 0, at: performance.now() }
watch(
  () => player.currentTime,
  (t) => {
    anchor = { pos: t, at: performance.now() }
  },
  { immediate: true },
)
let raf = 0
const tick = () => {
  now.value = performance.now()
  raf = requestAnimationFrame(tick)
}
onMounted(() => {
  raf = requestAnimationFrame(tick)
})
onBeforeUnmount(() => cancelAnimationFrame(raf))

const estimatedTime = computed(() => {
  if (!player.isPlaying) return player.currentTime
  return anchor.pos + ((now.value - anchor.at) / 1000) * settings.playback.rate
})

const activeIndex = computed(() => {
  const l = currentLyrics.value
  if (!l?.synced || !isCurrent.value) return -1
  return activeLineIndex(l, estimatedTime.value + 0.15)
})

// 歌っている行を真ん中へ（指でスクロールしたら少しの間止める）
const lyricsBox = ref<HTMLElement | null>(null)
const follow = ref(true)
let followTimer: ReturnType<typeof setTimeout> | undefined
const pauseFollow = () => {
  if (!currentLyrics.value?.synced) return
  follow.value = false
  clearTimeout(followTimer)
  followTimer = setTimeout(() => (follow.value = true), 5000)
}
const resumeFollow = () => {
  clearTimeout(followTimer)
  follow.value = true
  scrollToActive(true)
}
const scrollToActive = (force = false) => {
  if (!follow.value && !force) return
  const el = lyricsBox.value?.querySelector<HTMLElement>(`[data-i="${activeIndex.value}"]`)
  el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
}
watch(activeIndex, () => scrollToActive())
onBeforeUnmount(() => clearTimeout(followTimer))

const seekLine = (time?: number) => {
  if (time === undefined || !isCurrent.value) return
  player.seek(time)
  resumeFollow()
}
</script>

<style lang="scss" scoped>
.hero {
  display: flex;
  gap: 16px;
  padding: 8px 8px 14px;
  align-items: flex-end;

  .hero-info {
    flex: 1;
    min-width: 0;

    p {
      margin: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .name {
      font-size: 1.2rem;
      font-weight: 900;
      line-height: 1.3;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }

    .artist {
      opacity: 0.85;
      white-space: nowrap;
    }

    .album {
      font-size: 0.85rem;
      opacity: 0.6;
      white-space: nowrap;

      &.link {
        cursor: pointer;
        text-decoration: underline;
      }
    }
  }

  .hero-actions {
    display: flex;
    gap: 6px;
    margin-top: 10px;
    flex-wrap: wrap;
  }
}

.detail-tabs {
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  margin-bottom: 8px;
}

.lyrics-head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 0 4px;

  .lyrics-meta {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 4px;
    margin: 0;
    font-size: 0.75rem;
    opacity: 0.6;
  }

  .lyrics-sources {
    flex: 1;
    display: flex;
    gap: 6px;
    overflow-x: auto;

    .src-chip {
      flex: 0 0 auto;
      padding: 4px 10px;
      border-radius: 99px;
      font-size: 0.75rem;
      background: rgba(var(--v-theme-on-surface), 0.08);

      &.active {
        background: rgb(var(--v-theme-primary));
        color: rgb(var(--v-theme-on-primary));
      }
    }
  }
}

.lyrics {
  padding: 8px 8px 40vh;

  .line {
    margin: 0;
    padding: 2px 0;
    font-size: 1rem;
    line-height: 1.85;
    white-space: pre-wrap;
    word-break: break-word;

    &.empty {
      opacity: 0.35;
    }
  }

  &.synced .line {
    font-size: 1.2rem;
    font-weight: 800;
    line-height: 1.5;
    padding: 8px 0;
    opacity: 0.85;
  }

  &.live .line {
    cursor: pointer;
    opacity: 0.35;
    transition:
      opacity 0.25s,
      transform 0.25s,
      color 0.25s;
    transform-origin: left center;

    &.past {
      opacity: 0.45;
    }

    &.active {
      opacity: 1;
      color: rgb(var(--v-theme-primary));
      transform: scale(1.04);
    }
  }
}

.lyrics-hint {
  font-size: 0.75rem;
  opacity: 0.6;
  padding: 0 8px;
}

.empty-state {
  text-align: center;
  padding: 40px 16px;
  opacity: 0.85;

  .v-icon {
    opacity: 0.4;
  }

  .title {
    font-weight: 800;
    margin: 12px 0 6px;
  }

  .hint {
    font-size: 0.8rem;
    opacity: 0.65;
    margin: 0;
  }
}

.info-panel {
  border-radius: 16px;
  background: rgba(var(--v-theme-on-surface), 0.04);
  padding: 4px 12px;
  margin-bottom: 8px;
}

.info-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 9px 0;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);

  &:last-child {
    border-bottom: none;
  }

  .label {
    flex: 0 0 38%;
    font-size: 0.8rem;
    opacity: 0.6;
  }

  .value {
    flex: 1;
    min-width: 0;
    font-size: 0.88rem;
    font-weight: 600;
    white-space: pre-wrap;
    word-break: break-word;

    &.mono {
      font-family: ui-monospace, Menlo, Consolas, monospace;
      font-size: 0.78rem;
      font-weight: 500;
      word-break: break-all;
    }
  }

  .v-btn {
    margin: -4px -6px 0 0;
  }
}
</style>
