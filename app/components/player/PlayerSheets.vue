<template lang="pug">
//- 再生速度・イコライザ
v-bottom-sheet(v-model="player.speedOpen" max-width="560" scrollable)
  v-card.sheet-card(style="max-height: 88vh")
    .sheet-header.tabs-header
      v-tabs(
        v-model="player.speedTab"
        color="primary"
        density="compact"
        style="flex: 0 0 auto"
      )
        v-tab(value="speed") 再生速度
        v-tab(value="eq")
          | イコライザ
          span.eq-dot(v-if="settings.equalizer.enabled" aria-label="オン")
      v-spacer
      v-btn(
        v-if="player.speedTab === 'speed'"
        variant="text"
        size="small"
        prepend-icon="mdi-restore"
        aria-label="1.00x に戻す"
        @click="player.setRate(1)"
      ) 1.00x
    v-card-text
      v-window(v-model="player.speedTab")
        v-window-item(value="speed")
          SpeedControl
        v-window-item(value="eq")
          EqualizerControl

//- 再生キュー
v-bottom-sheet(v-model="player.queueOpen" max-width="640" scrollable)
  v-card.sheet-card(style="max-height: 80vh")
    .sheet-header
      p.sheet-title 再生キュー
      span.count {{ player.queue.length }}曲
      v-spacer
      v-btn(
        variant="text"
        size="small"
        color="error"
        prepend-icon="mdi-playlist-remove"
        :disabled="player.queue.length === 0"
        @click="clearQueue"
      ) クリア
    v-card-text.queue-body(ref="queueBody")
      .queue-row(
        v-for="(t, i) in player.queue"
        :key="t.key + ':' + i"
        :class="{ current: i === player.index }"
        :data-index="i"
        v-ripple
        @click="player.playAt(i)"
      )
        span.idx {{ i + 1 }}
        CoverArt(:source="t.source" :cover-id="t.coverId" :server-id="t.serverId" :size="40" :request-size="100")
        .body
          p.t {{ t.title }}
          p.s {{ t.artist || 'アーティスト不明' }}
        v-btn(
          icon="mdi-arrow-up"
          variant="text"
          size="x-small"
          :disabled="i === 0"
          aria-label="上へ"
          @click.stop="player.moveInQueue(i, i - 1)"
        )
        v-btn(
          icon="mdi-close"
          variant="text"
          size="x-small"
          aria-label="キューから外す"
          @click.stop="player.removeFromQueue(i)"
        )
      p.empty(v-if="player.queue.length === 0") キューは空です
</template>

<script setup lang="ts">
import CoverArt from '@/components/media/CoverArt.vue'
import EqualizerControl from '@/components/player/EqualizerControl.vue'
import SpeedControl from '@/components/player/SpeedControl.vue'
import { usePlayerStore } from '@/stores/player'
import { useSettingsStore } from '@/stores/settings'

const player = usePlayerStore()
const settings = useSettingsStore()
const queueBody = ref<any>(null)

const clearQueue = () => {
  player.clearQueue()
  player.queueOpen = false
}

// キューを開いたら再生中の曲までスクロール
watch(
  () => player.queueOpen,
  async (open) => {
    if (!open) return
    await nextTick()
    setTimeout(() => {
      const root: HTMLElement | undefined = queueBody.value?.$el ?? queueBody.value
      root
        ?.querySelector(`[data-index="${player.index}"]`)
        ?.scrollIntoView({ block: 'center' })
    }, 150)
  },
)
</script>

<style lang="scss" scoped>
.sheet-card {
  border-radius: 24px 24px 0 0 !important;
  padding-bottom: 12px;
}

.sheet-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 16px 16px 0 20px;

  .sheet-title {
    font-size: 1.15rem;
    font-weight: 900;
    margin: 0;
  }

  .count {
    font-size: 0.8rem;
    opacity: 0.6;
  }
}

.tabs-header {
  padding: 8px 12px 0 8px;

  .eq-dot {
    width: 7px;
    height: 7px;
    margin-left: 6px;
    border-radius: 50%;
    background: rgb(var(--v-theme-primary));
  }
}

.queue-body {
  padding: 8px !important;
}

.queue-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 4px 6px 8px;
  border-radius: 12px;
  cursor: pointer;

  &.current {
    background: rgba(var(--v-theme-primary), 0.14);
    .t {
      color: rgb(var(--v-theme-primary));
    }
  }

  .idx {
    width: 24px;
    text-align: right;
    font-size: 0.75rem;
    opacity: 0.5;
    font-variant-numeric: tabular-nums;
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

    .t {
      font-weight: 700;
      font-size: 0.92rem;
    }

    .s {
      font-size: 0.76rem;
      opacity: 0.6;
    }
  }
}

.empty {
  text-align: center;
  opacity: 0.6;
  padding: 32px 0;
}
</style>
