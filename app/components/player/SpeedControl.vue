<template lang="pug">
.speed-control
  .rate-display
    v-btn(
      icon="mdi-minus"
      variant="tonal"
      size="large"
      aria-label="0.05倍遅く"
      :disabled="rate <= RATE_MIN"
      @pointerdown="startRepeat(-1)"
      @pointerup="stopRepeat"
      @pointerleave="stopRepeat"
      @pointercancel="stopRepeat"
      @keydown.enter.prevent="player.stepRate(-1)"
    )
    .value
      span.num {{ rate.toFixed(2) }}
      span.x x
    v-btn(
      icon="mdi-plus"
      variant="tonal"
      size="large"
      aria-label="0.05倍速く"
      :disabled="rate >= RATE_MAX"
      @pointerdown="startRepeat(1)"
      @pointerup="stopRepeat"
      @pointerleave="stopRepeat"
      @pointercancel="stopRepeat"
      @keydown.enter.prevent="player.stepRate(1)"
    )

  v-slider.mt-2(
    :model-value="rate"
    :min="RATE_MIN"
    :max="RATE_MAX"
    :step="RATE_STEP"
    color="primary"
    track-color="rgba(var(--v-theme-on-surface), 0.2)"
    hide-details
    thumb-label
    @update:model-value="(v: number) => player.setRate(v)"
  )
    template(#thumb-label="{ modelValue }") {{ Number(modelValue).toFixed(2) }}
  .scale
    span 0.5x
    span 1x
    span 2x
    span 3x
    span 4x

  .presets
    v-chip(
      v-for="p in presets"
      :key="p"
      :color="Math.abs(rate - p) < 0.001 ? 'primary' : undefined"
      :variant="Math.abs(rate - p) < 0.001 ? 'flat' : 'tonal'"
      size="small"
      @click="player.setRate(p)"
    ) {{ p.toFixed(2) }}x

  v-switch.mt-2(
    :model-value="settings.playback.preservesPitch"
    color="primary"
    density="compact"
    hide-details
    inset
    label="音程を保つ（ピッチ補正）"
    @update:model-value="(v: boolean | null) => player.setPreservesPitch(!!v)"
  )
  p.hint 0.5〜4.0倍の範囲で 0.05 刻みに変更できます。−/＋ は長押しで連続変更。
</template>

<script setup lang="ts">
import {
  RATE_MAX,
  RATE_MIN,
  RATE_STEP,
  normalizeRate,
  usePlayerStore,
} from '@/stores/player'
import { useSettingsStore } from '@/stores/settings'

const player = usePlayerStore()
const settings = useSettingsStore()

const rate = computed(() => normalizeRate(settings.playback.rate))
const presets = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4]

let repeatTimer: ReturnType<typeof setTimeout> | null = null
let repeatInterval: ReturnType<typeof setInterval> | null = null

const startRepeat = (dir: 1 | -1) => {
  stopRepeat()
  player.stepRate(dir)
  repeatTimer = setTimeout(() => {
    repeatInterval = setInterval(() => player.stepRate(dir), 90)
  }, 450)
}

const stopRepeat = () => {
  if (repeatTimer) clearTimeout(repeatTimer)
  if (repeatInterval) clearInterval(repeatInterval)
  repeatTimer = null
  repeatInterval = null
}

onBeforeUnmount(stopRepeat)
</script>

<style lang="scss" scoped>
.speed-control {
  .rate-display {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;

    .value {
      flex: 1;
      text-align: center;
      font-variant-numeric: tabular-nums;
      line-height: 1;

      .num {
        font-size: 3.2rem;
        font-weight: 900;
        letter-spacing: -0.02em;
        color: rgb(var(--v-theme-primary));
      }

      .x {
        font-size: 1.4rem;
        font-weight: 700;
        margin-left: 2px;
        opacity: 0.7;
      }
    }
  }

  .scale {
    display: flex;
    justify-content: space-between;
    font-size: 0.7rem;
    opacity: 0.5;
    padding: 0 6px;
    margin-top: -4px;
    // 0.5〜4 の目盛り位置に合わせる
    position: relative;
    height: 1em;

    span {
      position: absolute;
      transform: translateX(-50%);
      &:nth-child(1) {
        left: 0%;
        transform: none;
      }
      &:nth-child(2) {
        left: calc((1 - 0.5) / 3.5 * 100%);
      }
      &:nth-child(3) {
        left: calc((2 - 0.5) / 3.5 * 100%);
      }
      &:nth-child(4) {
        left: calc((3 - 0.5) / 3.5 * 100%);
      }
      &:nth-child(5) {
        right: 0;
        left: auto;
        transform: none;
      }
    }
  }

  .presets {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 16px;

    .v-chip {
      margin: 0;
      font-variant-numeric: tabular-nums;
    }
  }

  .hint {
    font-size: 0.75rem;
    opacity: 0.55;
    margin: 4px 0 0;
  }
}
</style>
