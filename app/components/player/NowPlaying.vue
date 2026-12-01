<template lang="pug">
v-dialog(
  v-model="player.nowPlayingOpen"
  fullscreen
  transition="dialog-bottom-transition"
  scrim="false"
)
  .now-playing(v-if="track")
    .backdrop(:style="player.coverUrl ? { backgroundImage: `url(${player.coverUrl})` } : {}")
    .np-inner(:class="settings.hidden.isAndroid15OrHigher ? 'android-15-or-higher' : ''")
      header.np-header
        v-btn(icon="mdi-chevron-down" variant="text" aria-label="閉じる" @click="player.nowPlayingOpen = false")
        .np-header-title
          p.label 再生中
          p.source
            v-icon(size="14") {{ track.source === 'subsonic' ? 'mdi-server-network' : 'mdi-folder-music-outline' }}
            span {{ track.source === 'subsonic' ? 'Subsonic' : (track.folder || 'ローカル') }}
        v-btn(icon="mdi-playlist-music" variant="text" aria-label="再生キュー" @click="player.queueOpen = true")

      .np-cover
        CoverArt(
          :src="player.coverUrl"
          size="100%"
          radius="20px"
          icon="mdi-music-circle"
        )

      .np-meta
        h2.np-title {{ track.title }}
        p.np-artist {{ track.artist || 'アーティスト不明' }}
        p.np-album(
          v-if="track.album"
          :class="{ link: track.source === 'subsonic' && track.albumId }"
          @click="openAlbum"
        ) {{ track.album }}
        p.np-error(v-if="player.error") ⚠ {{ player.error }}

      .np-seek
        v-slider(
          :model-value="seekValue"
          :max="Math.max(player.duration, 1)"
          :step="0.1"
          color="primary"
          track-color="rgba(var(--v-theme-on-surface), 0.25)"
          hide-details
          @update:model-value="onSeekInput"
          @start="dragging = true"
          @end="onSeekEnd"
        )
        .times
          span {{ formatDuration(seekValue) }}
          span.remain(v-if="player.duration > 0") -{{ formatDuration((player.duration - seekValue) / settings.playback.rate) }} ({{ formatRate(settings.playback.rate) }})
          span {{ formatDuration(player.duration) }}

      .np-controls
        v-btn(
          icon="mdi-shuffle-variant"
          variant="text"
          :color="player.shuffle ? 'primary' : undefined"
          aria-label="シャッフル"
          @click="player.toggleShuffle()"
        )
        v-btn(icon="mdi-skip-previous" variant="text" size="x-large" aria-label="前の曲" @click="player.prev()")
        v-btn.play-btn(
          :icon="player.isPlaying ? 'mdi-pause' : 'mdi-play'"
          color="primary"
          size="x-large"
          :loading="player.buffering && player.isPlaying"
          :aria-label="player.isPlaying ? '一時停止' : '再生'"
          @click="player.toggle()"
        )
        v-btn(icon="mdi-skip-next" variant="text" size="x-large" aria-label="次の曲" :disabled="!player.hasNext" @click="player.next()")
        v-btn(
          :icon="player.repeat === 'one' ? 'mdi-repeat-once' : 'mdi-repeat'"
          variant="text"
          :color="player.repeat !== 'off' ? 'primary' : undefined"
          aria-label="リピート"
          @click="player.cycleRepeat()"
        )

      .np-sub-controls
        v-btn(icon="mdi-rewind-10" variant="text" aria-label="10秒戻る" @click="player.seekBy(-10)")
        button.speed-btn(type="button" @click="player.speedOpen = true")
          v-icon(size="18") mdi-speedometer
          span {{ formatRate(settings.playback.rate) }}
        v-btn(icon="mdi-fast-forward-10" variant="text" aria-label="10秒進む" @click="player.seekBy(10)")

      .np-volume(v-if="!isNative")
        v-icon(size="18") mdi-volume-low
        v-slider(
          :model-value="settings.playback.volume"
          :min="0"
          :max="1"
          :step="0.01"
          hide-details
          density="compact"
          color="primary"
          @update:model-value="(v: number) => player.setVolume(v)"
        )
        v-icon(size="18") mdi-volume-high
</template>

<script setup lang="ts">
import { Capacitor } from '@capacitor/core'
import CoverArt from '@/components/media/CoverArt.vue'
import { usePlayerStore } from '@/stores/player'
import { useSettingsStore } from '@/stores/settings'

const player = usePlayerStore()
const settings = useSettingsStore()
const router = useRouter()

const isNative = Capacitor.isNativePlatform()
const track = computed(() => player.current)

const dragging = ref(false)
const dragValue = ref(0)
const seekValue = computed(() =>
  dragging.value ? dragValue.value : player.currentTime,
)

const onSeekInput = (v: number) => {
  dragValue.value = v
  if (!dragging.value) player.seek(v)
}

const onSeekEnd = (v: number) => {
  dragging.value = false
  player.seek(v)
}

const openAlbum = () => {
  const t = track.value
  if (t?.source === 'subsonic' && t.albumId) {
    player.nowPlayingOpen = false
    router.push(`/subsonic/album/${t.albumId}`)
  }
}

// 曲が無くなったら閉じる
watch(track, (t) => {
  if (!t) player.nowPlayingOpen = false
})
</script>

<style lang="scss" scoped>
.now-playing {
  position: relative;
  width: 100%;
  height: 100%;
  background: rgb(var(--v-theme-background));
  overflow: hidden;

  .backdrop {
    position: absolute;
    inset: -40px;
    background-size: cover;
    background-position: center;
    filter: blur(48px) saturate(1.4);
    opacity: 0.45;
    background-image: radial-gradient(
        circle at 20% 20%,
        rgba(var(--v-theme-primary), 0.6),
        transparent 55%
      ),
      radial-gradient(
        circle at 80% 70%,
        rgba(var(--v-theme-secondary), 0.6),
        transparent 55%
      );
  }

  .np-inner {
    position: relative;
    height: 100%;
    max-width: 520px;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    padding: 8px 20px 24px;
    overflow-y: auto;

    &.android-15-or-higher {
      padding-top: 48px;
      padding-bottom: 40px;
    }
  }

  .np-header {
    display: flex;
    align-items: center;
    margin: 0 -12px;

    .np-header-title {
      flex: 1;
      text-align: center;
      min-width: 0;

      p {
        margin: 0;
      }

      .label {
        font-size: 0.7rem;
        letter-spacing: 0.2em;
        opacity: 0.6;
      }

      .source {
        font-size: 0.85rem;
        font-weight: 700;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }
  }

  .np-cover {
    width: min(100%, 42vh);
    aspect-ratio: 1;
    margin: 16px auto 20px;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
    border-radius: 20px;
  }

  .np-meta {
    text-align: center;

    p,
    h2 {
      margin: 0;
    }

    .np-title {
      font-size: 1.45rem;
      font-weight: 900;
      line-height: 1.3;
    }

    .np-artist {
      font-size: 1rem;
      opacity: 0.8;
      margin-top: 4px;
    }

    .np-album {
      font-size: 0.85rem;
      opacity: 0.55;

      &.link {
        text-decoration: underline;
        cursor: pointer;
      }
    }

    .np-error {
      color: rgb(var(--v-theme-error));
      font-size: 0.85rem;
      margin-top: 4px;
    }
  }

  .np-seek {
    margin-top: 16px;

    .times {
      display: flex;
      justify-content: space-between;
      font-size: 0.75rem;
      font-variant-numeric: tabular-nums;
      opacity: 0.7;
      padding: 0 4px;

      .remain {
        opacity: 0.8;
      }
    }
  }

  .np-controls {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 8px;

    .play-btn {
      width: 76px;
      height: 76px;
      box-shadow: 0 10px 30px rgba(var(--v-theme-primary), 0.45);
    }
  }

  .np-sub-controls {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 24px;
    margin-top: 12px;

    .speed-btn {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 8px 18px;
      border-radius: 99px;
      background: rgba(var(--v-theme-primary), 0.16);
      color: rgb(var(--v-theme-primary));
      font-weight: 800;
      font-variant-numeric: tabular-nums;
    }
  }

  .np-volume {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 16px;
    opacity: 0.85;
  }
}
</style>
