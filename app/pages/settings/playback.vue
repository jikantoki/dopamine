<template lang="pug">
.page
  PageHeader(title="再生" back fallback="/settings")
  .page-body
    .wrap
      p.section-title 再生速度
      .panel
        SpeedControl

      p.section-title イコライザ
      .panel
        EqualizerControl

      p.section-title その他
      .panel
        v-switch(
          v-model="settings.playback.resetRateOnTrackChange"
          color="primary"
          inset
          hide-details
          label="曲が変わったら速度を 1.00x に戻す"
        )
      p.text-caption.text-medium-emphasis.px-2.mt-3
        | Web 版のキーボード操作: Space 再生/一時停止、← → 5秒移動、Shift+← → 前/次の曲、[ ] 速度 −/＋0.05、\ 速度リセット
</template>

<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import EqualizerControl from '@/components/player/EqualizerControl.vue'
import SpeedControl from '@/components/player/SpeedControl.vue'
import { useSettingsStore } from '@/stores/settings'

useHead({ title: '再生 | Dopamine' })

const settings = useSettingsStore()
</script>

<style lang="scss" scoped>
.wrap {
  max-width: 560px;
  margin: 0 auto;
}

.panel {
  padding: 16px;
  border-radius: 16px;
  background: rgba(var(--v-theme-on-surface), 0.04);
}
</style>
