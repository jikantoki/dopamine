<template lang="pug">
.page
  PageHeader(title="外観" back fallback="/settings")
  .page-body
    .settings-list
      p.section-title テーマ
      .setting-button-item
        .li(
          v-for="t in themes"
          :key="t.value"
          v-ripple
          :class="settings.display.theme === t.value ? 'selected' : null"
          @click="settings.display.theme = t.value"
        )
          v-icon(size="x-large") {{ t.icon }}
          p {{ t.label }}

      p.section-title 画面の常時点灯
      p.text-caption.text-medium-emphasis.px-2.mb-2 アプリを表示している間、画面が自動で消えないようにします。
      .setting-button-item
        .li(
          v-for="k in keepOptions"
          :key="k.value"
          v-ripple
          :class="settings.display.keepScreenOn === k.value ? 'selected' : null"
          @click="settings.display.keepScreenOn = k.value"
        )
          v-icon(size="x-large") {{ k.icon }}
          p {{ k.label }}
      p.text-caption.text-medium-emphasis.px-2(v-if="!isNative && !webSupported")
        | ※ このブラウザは画面の常時点灯（Wake Lock API）に対応していません。
</template>

<script setup lang="ts">
import { Capacitor } from '@capacitor/core'
import PageHeader from '@/components/common/PageHeader.vue'
import { isWebWakeLockSupported } from '@/lib/keepAwake'
import { useSettingsStore } from '@/stores/settings'

useHead({ title: '外観 | Dopamine' })

const settings = useSettingsStore()

const isNative = Capacitor.isNativePlatform()
const webSupported = isWebWakeLockSupported()

const keepOptions = [
  { value: 'off', label: 'オフ', icon: 'mdi-cellphone-off' },
  { value: 'always', label: '常に', icon: 'mdi-cellphone-screenshot' },
  { value: 'playing', label: '再生中のみ', icon: 'mdi-cellphone-play' },
] as const

const themes = [
  { value: 'system', label: 'システム', icon: 'mdi-brightness-auto' },
  { value: 'light', label: 'ライト', icon: 'mdi-brightness-7' },
  { value: 'dark', label: 'ダーク', icon: 'mdi-brightness-3' },
] as const
</script>
