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
</template>

<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import { useSettingsStore } from '@/stores/settings'

useHead({ title: '外観 | Dopamine' })

const settings = useSettingsStore()

const themes = [
  { value: 'system', label: 'システム', icon: 'mdi-brightness-auto' },
  { value: 'light', label: 'ライト', icon: 'mdi-brightness-7' },
  { value: 'dark', label: 'ダーク', icon: 'mdi-brightness-3' },
] as const
</script>
