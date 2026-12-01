<template lang="pug">
.mini-player(v-if="player.current" @click="player.nowPlayingOpen = true")
  .progress(:style="{ width: progress + '%' }")
  CoverArt(
    :source="player.current.source"
    :cover-id="player.current.coverId"
    :server-id="player.current.serverId"
    :size="44"
    :request-size="120"
  )
  .info
    p.title {{ player.current.title }}
    p.sub(v-if="player.error") ⚠ {{ player.error }}
    p.sub(v-else) {{ player.current.artist || 'アーティスト不明' }}
  button.rate-chip(
    type="button"
    :class="{ changed: Math.abs(settings.playback.rate - 1) > 0.001 }"
    aria-label="再生速度"
    @click.stop="player.speedTab = 'speed'; player.speedOpen = true"
  ) {{ formatRate(settings.playback.rate) }}
  v-btn(
    :icon="player.isPlaying ? 'mdi-pause' : 'mdi-play'"
    variant="text"
    :loading="player.buffering && player.isPlaying"
    :aria-label="player.isPlaying ? '一時停止' : '再生'"
    @click.stop="player.toggle()"
  )
  v-btn(
    icon="mdi-skip-next"
    variant="text"
    aria-label="次の曲"
    :disabled="!player.hasNext"
    @click.stop="player.next()"
  )
</template>

<script setup lang="ts">
import CoverArt from '@/components/media/CoverArt.vue'
import { usePlayerStore } from '@/stores/player'
import { useSettingsStore } from '@/stores/settings'

const player = usePlayerStore()
const settings = useSettingsStore()

const progress = computed(() =>
  player.duration > 0
    ? Math.min(100, (player.currentTime / player.duration) * 100)
    : 0,
)
</script>

<style lang="scss" scoped>
.mini-player {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 8px 6px;
  padding: 8px 4px 8px 8px;
  border-radius: 16px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.25);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  cursor: pointer;
  overflow: hidden;
  flex-shrink: 0;

  .progress {
    position: absolute;
    left: 0;
    bottom: 0;
    height: 3px;
    background: linear-gradient(
      90deg,
      rgb(var(--v-theme-primary)),
      rgb(var(--v-theme-secondary))
    );
    transition: width 0.25s linear;
  }

  .info {
    flex: 1;
    min-width: 0;

    p {
      margin: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .title {
      font-weight: 700;
      font-size: 0.95rem;
    }

    .sub {
      font-size: 0.78rem;
      opacity: 0.65;
    }
  }

  .rate-chip {
    font-size: 0.75rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    padding: 4px 8px;
    border-radius: 99px;
    background: rgba(var(--v-theme-on-surface), 0.08);
    color: rgba(var(--v-theme-on-surface), 0.75);

    &.changed {
      background: rgba(var(--v-theme-primary), 0.18);
      color: rgb(var(--v-theme-primary));
    }
  }
}
</style>
