<template lang="pug">
.eq-control(:class="{ off: !eq.enabled }")
  .eq-head
    v-switch(
      v-model="eq.enabled"
      color="primary"
      inset
      hide-details
      density="compact"
      label="イコライザ"
    )
    v-spacer
    v-btn(
      variant="text"
      size="small"
      prepend-icon="mdi-restore"
      :disabled="isFlat"
      @click="reset"
    ) リセット

  v-alert.mt-2(
    v-if="blocked"
    type="warning"
    variant="tonal"
    density="compact"
  ) このサーバーは CORS に対応していないため、Web 版ではこの曲にイコライザを使えません（Android アプリでは使えます）。

  //- プリセット
  .presets
    button.preset(
      v-for="p in EQ_PRESETS"
      :key="p.id"
      type="button"
      :class="{ active: eq.preset === p.id }"
      @click="applyPreset(p)"
    ) {{ p.label }}
    span.preset.active.custom(v-if="eq.preset === 'custom'") カスタム

  //- 周波数特性のグラフ＋各バンドのスライダー
  .eq-board
    svg.curve(
      :viewBox="`0 0 ${GRAPH_W} ${GRAPH_H}`"
      preserveAspectRatio="none"
      aria-hidden="true"
    )
      line.zero(x1="0" :x2="GRAPH_W" :y1="GRAPH_H / 2" :y2="GRAPH_H / 2")
      path.fill(:d="curveFill")
      path.line(:d="curvePath")
    .bands
      .band(v-for="(f, i) in EQ_FREQUENCIES" :key="f")
        span.val {{ formatDb(eq.gains[i] ?? 0) }}
        v-slider.band-slider(
          :model-value="eq.gains[i] ?? 0"
          direction="vertical"
          :min="EQ_MIN_DB"
          :max="EQ_MAX_DB"
          :step="EQ_STEP_DB"
          color="primary"
          track-color="rgba(var(--v-theme-on-surface), 0.18)"
          track-fill-color="transparent"
          thumb-size="16"
          hide-details
          :aria-label="`${formatFrequency(f)}Hz`"
          @update:model-value="(v: number) => setGain(i, v)"
        )
        span.freq {{ formatFrequency(f) }}
    .scale
      span +12
      span 0
      span -12

  //- プリアンプ
  .preamp
    .preamp-label
      v-icon(size="18") mdi-volume-medium
      span プリアンプ
    v-slider(
      :model-value="eq.preamp"
      :min="EQ_MIN_DB"
      :max="EQ_MAX_DB"
      :step="EQ_STEP_DB"
      color="primary"
      hide-details
      density="compact"
      aria-label="プリアンプ"
      @update:model-value="setPreamp"
    )
    span.preamp-val {{ formatDb(eq.preamp) }} dB
  p.note
    | 音が割れるときはプリアンプを下げてください。設定はすべての曲（Android Auto での再生を含む）に効きます。
</template>

<script setup lang="ts">
import {
  EQ_FREQUENCIES,
  EQ_MAX_DB,
  EQ_MIN_DB,
  EQ_PRESETS,
  EQ_STEP_DB,
  formatFrequency,
  frequencyResponse,
  matchPreset,
  presetPreamp,
  type EqPreset,
} from '@/lib/equalizer'
import { usePlayerStore } from '@/stores/player'
import { useSettingsStore } from '@/stores/settings'

const settings = useSettingsStore()
const player = usePlayerStore()
const eq = computed(() => settings.equalizer)

const GRAPH_W = 300
const GRAPH_H = 120

const formatDb = (v: number) => (v > 0 ? `+${v}` : `${v}`)

const isFlat = computed(
  () => eq.value.preamp === 0 && eq.value.gains.every((g) => g === 0),
)

/** Web 版で、再生中のサーバーが CORS 非対応のため使えないとき */
const blocked = computed(() => {
  const t = player.current
  return (
    eq.value.enabled &&
    t?.source === 'subsonic' &&
    player.eqBlockedServers.includes(t.serverId ?? '')
  )
})

const setGain = (i: number, v: number) => {
  const gains = [...eq.value.gains]
  gains[i] = v
  eq.value.gains = gains
  eq.value.preset = matchPreset(gains)
  eq.value.enabled = true
}

const setPreamp = (v: number) => {
  eq.value.preamp = v
  eq.value.enabled = true
}

const applyPreset = (p: EqPreset) => {
  eq.value.gains = [...p.gains]
  eq.value.preamp = presetPreamp(p.gains)
  eq.value.preset = p.id
  eq.value.enabled = true
}

const reset = () => {
  const flat = EQ_PRESETS[0]!
  eq.value.gains = [...flat.gains]
  eq.value.preamp = 0
  eq.value.preset = flat.id
}

// ---- グラフ（スライダーの位置に合わせて 31Hz の半オクターブ下〜16kHz の半オクターブ上。プリアンプは含めない） ----
const points = computed(() => {
  const resp = frequencyResponse(
    { ...eq.value, enabled: true, preamp: 0 },
    80,
    48000,
    EQ_FREQUENCIES[0] / Math.SQRT2,
    EQ_FREQUENCIES[EQ_FREQUENCIES.length - 1]! * Math.SQRT2,
  )
  return resp.map((r, i) => {
    const x = (i / (resp.length - 1)) * GRAPH_W
    // スライダーと同じ ±12dB の目盛りで描く（つまみの位置とそろう）
    const db = Math.max(EQ_MIN_DB, Math.min(EQ_MAX_DB, r.db))
    const y = GRAPH_H / 2 - (db / EQ_MAX_DB) * (GRAPH_H / 2 - 8)
    return [x, y] as const
  })
})
const curvePath = computed(() =>
  points.value.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' '),
)
const curveFill = computed(
  () => `${curvePath.value} L${GRAPH_W},${GRAPH_H / 2} L0,${GRAPH_H / 2} Z`,
)
</script>

<style lang="scss" scoped>
.eq-control {
  &.off {
    .eq-board,
    .preamp {
      opacity: 0.45;
    }
  }
}

.eq-head {
  display: flex;
  align-items: center;
}

.presets {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding: 10px 0 6px;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }

  .preset {
    flex: 0 0 auto;
    padding: 6px 12px;
    border-radius: 99px;
    font-size: 0.8rem;
    font-weight: 700;
    background: rgba(var(--v-theme-on-surface), 0.08);
    white-space: nowrap;

    &.active {
      background: rgb(var(--v-theme-primary));
      color: rgb(var(--v-theme-on-primary));
    }
  }
}

.eq-board {
  position: relative;
  margin-top: 8px;
  padding: 0 22px 0 0;

  .curve {
    position: absolute;
    left: 0;
    right: 22px;
    top: 22px;
    height: 150px;
    width: calc(100% - 22px);
    pointer-events: none;

    .zero {
      stroke: rgba(var(--v-theme-on-surface), 0.2);
      stroke-width: 1;
      stroke-dasharray: 3 3;
      vector-effect: non-scaling-stroke;
    }

    .line {
      fill: none;
      stroke: rgb(var(--v-theme-primary));
      stroke-width: 2;
      vector-effect: non-scaling-stroke;
    }

    .fill {
      fill: rgba(var(--v-theme-primary), 0.12);
    }
  }

  .bands {
    position: relative;
    display: grid;
    grid-template-columns: repeat(10, 1fr);
  }

  .band {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-width: 0;

    .val {
      height: 22px;
      line-height: 22px;
      font-size: 0.66rem;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      opacity: 0.8;
    }

    .band-slider {
      height: 150px;
      margin: 0 !important;
      flex: 0 0 auto;
      // Vuetify の縦スライダーは最低 300px なので、グラフに合わせて縮める
      :deep(.v-input__control) {
        min-height: 150px;
        height: 150px;
      }

      :deep(.v-slider-track) {
        --v-slider-track-size: 3px;
      }
    }

    .freq {
      font-size: 0.66rem;
      opacity: 0.65;
      margin-top: 4px;
    }
  }

  .scale {
    position: absolute;
    right: 0;
    top: 22px;
    height: 150px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    font-size: 0.6rem;
    opacity: 0.5;
    text-align: right;
  }
}

.preamp {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 14px;

  .preamp-label {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 0.85rem;
    font-weight: 700;
    white-space: nowrap;
  }

  .preamp-val {
    width: 64px;
    text-align: right;
    font-size: 0.8rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
}

.note {
  margin: 10px 0 0;
  font-size: 0.75rem;
  opacity: 0.6;
}
</style>
