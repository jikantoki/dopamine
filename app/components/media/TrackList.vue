<template lang="pug">
.track-list
  .track-row(
    v-for="(t, i) in tracks"
    :key="t.key + ':' + i"
    v-ripple
    :class="{ playing: player.current?.key === t.key }"
    @click="onPlay(i)"
  )
    .lead
      CoverArt(
        v-if="showCover"
        :source="t.source"
        :cover-id="t.coverId"
        :server-id="t.serverId"
        :size="44"
        :request-size="120"
      )
      .num(v-else) {{ i + 1 }}
      .eq(v-if="player.current?.key === t.key && player.isPlaying")
        span
        span
        span
    .body
      p.t-title {{ t.title }}
      p.t-sub
        span {{ subtitleOf(t) }}
      .badges(v-if="highlights?.[t.key]?.length")
        span.badge(v-for="f in highlights[t.key]" :key="f") {{ SEARCH_FIELD_LABELS[f] }}
    .dur {{ formatDuration(t.duration) }}
    v-menu(location="bottom end")
      template(#activator="{ props: menuProps }")
        v-btn(
          v-bind="menuProps"
          icon="mdi-dots-vertical"
          variant="text"
          density="comfortable"
          size="small"
          aria-label="メニュー"
          @click.stop
        )
      v-list(density="compact")
        v-list-item(prepend-icon="mdi-information-outline" title="曲の詳細・歌詞" @click="$router.push({ path: '/track', query: { key: t.key } })")
        v-list-item(prepend-icon="mdi-playlist-play" title="次に再生" @click="player.playNext([t]); toast('次に再生します')")
        v-list-item(prepend-icon="mdi-playlist-plus" title="キューに追加" @click="player.addToQueue([t]); toast('キューに追加しました')")
        v-list-item(
          v-if="t.source === 'subsonic' && t.albumId && (!t.serverId || t.serverId === settings.activeServerId)"
          prepend-icon="mdi-album"
          title="アルバムを開く"
          @click="$router.push(`/subsonic/album/${t.albumId}`)"
        )
        v-list-item(
          v-if="t.source === 'local' && t.folder && showFolderLink"
          prepend-icon="mdi-folder-outline"
          title="フォルダを開く"
          @click="$router.push({ path: '/folder', query: { name: t.folder } })"
        )
        template(v-if="t.source === 'local' && editable")
          v-divider
          v-list-item(prepend-icon="mdi-folder-move-outline" title="別のフォルダへ移動" @click="$emit('move', t)")
          v-list-item.text-error(prepend-icon="mdi-delete-outline" title="ライブラリから削除" @click="$emit('remove', t)")
  .empty(v-if="tracks.length === 0")
    slot(name="empty") 曲がありません
</template>

<script setup lang="ts">
import CoverArt from '@/components/media/CoverArt.vue'
import { SEARCH_FIELD_LABELS, type SearchField } from '@/lib/search'
import type { PlayableTrack } from '@/lib/types'
import { usePlayerStore } from '@/stores/player'
import { useSettingsStore } from '@/stores/settings'
import { useUiStore } from '@/stores/ui'

const props = withDefaults(
  defineProps<{
    tracks: PlayableTrack[]
    showCover?: boolean
    showAlbum?: boolean
    showFolder?: boolean
    showFolderLink?: boolean
    editable?: boolean
    highlights?: Record<string, SearchField[]>
    /** 再生するときのキュー（tracks が一部だけ表示している場合に全体を渡す） */
    playList?: PlayableTrack[]
  }>(),
  {
    showCover: true,
    showAlbum: true,
    showFolder: false,
    showFolderLink: false,
    editable: false,
    highlights: undefined,
    playList: undefined,
  },
)

defineEmits<{
  move: [track: PlayableTrack]
  remove: [track: PlayableTrack]
}>()

const player = usePlayerStore()
const settings = useSettingsStore()

const subtitleOf = (t: PlayableTrack) => {
  const parts = [t.artist || 'アーティスト不明']
  if (props.showAlbum && t.album) parts.push(t.album)
  if (props.showFolder && t.folder) parts.push(`📁 ${t.folder}`)
  if (props.highlights?.[t.key]?.includes('fileName') && t.fileName) {
    parts.push(t.fileName)
  }
  return parts.join(' ・ ')
}

const onPlay = (i: number) => {
  player.playList(props.playList ?? props.tracks, i)
}

const ui = useUiStore()
const toast = (text: string) => ui.notify(text)
</script>

<style lang="scss" scoped>
.track-list {
  display: flex;
  flex-direction: column;
}

.track-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px 4px 6px 12px;
  border-radius: 12px;
  cursor: pointer;
  content-visibility: auto;
  contain-intrinsic-size: auto 60px;

  &:hover {
    background: rgba(var(--v-theme-on-surface), 0.04);
  }

  &.playing {
    background: rgba(var(--v-theme-primary), 0.12);
    .t-title {
      color: rgb(var(--v-theme-primary));
    }
  }

  .lead {
    position: relative;
    flex-shrink: 0;
  }

  .num {
    width: 28px;
    text-align: center;
    font-variant-numeric: tabular-nums;
    opacity: 0.6;
    font-size: 0.9rem;
  }

  .eq {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    gap: 2px;
    padding: 10px 8px;
    background: rgba(0, 0, 0, 0.45);
    border-radius: 8px;

    span {
      width: 4px;
      background: #fff;
      border-radius: 2px;
      animation: eq 0.9s ease-in-out infinite;
      &:nth-child(2) {
        animation-delay: -0.3s;
      }
      &:nth-child(3) {
        animation-delay: -0.6s;
      }
    }
  }

  .body {
    flex: 1;
    min-width: 0;
  }

  .t-title,
  .t-sub {
    margin: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .t-title {
    font-weight: 700;
    font-size: 0.98rem;
  }

  .t-sub {
    font-size: 0.8rem;
    opacity: 0.65;
  }

  .badges {
    display: flex;
    gap: 4px;
    margin-top: 2px;
  }

  .badge {
    font-size: 0.65rem;
    padding: 0 6px;
    border-radius: 99px;
    background: rgba(var(--v-theme-secondary), 0.2);
    color: rgb(var(--v-theme-secondary));
  }

  .dur {
    font-size: 0.8rem;
    opacity: 0.6;
    font-variant-numeric: tabular-nums;
  }
}

.empty {
  text-align: center;
  padding: 48px 16px;
  opacity: 0.6;
}

@keyframes eq {
  0%,
  100% {
    height: 20%;
  }
  50% {
    height: 90%;
  }
}
</style>
