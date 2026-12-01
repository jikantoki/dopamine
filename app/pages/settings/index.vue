<template lang="pug">
.page
  PageHeader(title="設定")
  .page-body
    .settings-list
      .setting-item(v-ripple @click="$router.push('/settings/subsonic')")
        .icon
          v-icon mdi-server-network
        .text
          p.title Subsonic サーバー
          p.description {{ subsonicLabel }}

      .setting-item(v-ripple @click="$router.push('/settings/playback')")
        .icon
          v-icon mdi-speedometer
        .text
          p.title 再生
          p.description 再生速度 {{ formatRate(settings.playback.rate) }} ・ ピッチ補正 {{ settings.playback.preservesPitch ? 'オン' : 'オフ' }}

      .setting-item(v-ripple @click="$router.push('/settings/library')")
        .icon
          v-icon mdi-folder-music-outline
        .text
          p.title ローカルライブラリ
          p.description {{ library.tracks.length }}曲 ・ {{ formatBytes(library.totalSize) }}

      .setting-item(v-ripple @click="$router.push('/settings/display')")
        .icon
          v-icon mdi-palette-outline
        .text
          p.title 外観
          p.description テーマ（{{ themeLabel }}）

      .setting-item(v-ripple @click="$router.push('/about')")
        .icon
          v-icon mdi-information-outline
        .text
          p.title Dopamine について
          p.description バージョン・使い方・ショートカット

      .setting-item(
        v-if="settings.developerOptions.enabled"
        v-ripple
        @click="$router.push('/settings/developer-options')"
      )
        .icon(style="background-color: rgb(var(--v-theme-primary)); color: white;")
          v-icon mdi-bug-outline
        .text
          p.title 開発者オプション
          p.description Android 15 ステータスバー切り欠き設定など
</template>

<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import { isConfigured, normalizeServerUrl } from '@/lib/subsonic'
import { useLibraryStore } from '@/stores/library'
import { useSettingsStore } from '@/stores/settings'

useHead({ title: '設定 | Dopamine' })

const settings = useSettingsStore()
const library = useLibraryStore()

const subsonicLabel = computed(() =>
  isConfigured(settings.subsonic)
    ? `${settings.subsonic.username} @ ${normalizeServerUrl(settings.subsonic.url).replace(/^https?:\/\//, '')}`
    : '未設定',
)

const themeLabel = computed(
  () =>
    ({ system: 'システム', light: 'ライト', dark: 'ダーク' })[
      settings.display.theme
    ],
)
</script>
