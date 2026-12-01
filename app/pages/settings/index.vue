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

      .setting-item(v-ripple @click="$router.push('/settings/alarm')")
        .icon
          v-icon mdi-alarm
        .text
          p.title アラーム・タイマー
          p.description {{ alarmLabel }}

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
          p.description テーマ（{{ themeLabel }}）・画面の常時点灯（{{ keepLabel }}）

      .setting-item(v-ripple @click="$router.push('/about')")
        .icon
          v-icon mdi-information-outline
        .text
          p.title Dopamine について
          p.description バージョン・使い方・ショートカット

      .setting-item(v-ripple @click="$router.push('/settings/creator')")
        .icon
          v-icon mdi-account-circle-outline
        .text
          p.title 製作者情報
          p.description エノキ電気 ENOKI ELECTRONICS

      .setting-item(v-ripple @click="openExternal(PRIVACY_URL)")
        .icon
          v-icon mdi-shield-lock-outline
        .text
          p.title プライバシーポリシー
          p.description {{ PRIVACY_URL }}
        v-icon.external(size="18") mdi-open-in-new

      .setting-item(v-ripple @click="openExternal(TERMS_URL)")
        .icon
          v-icon mdi-file-document-outline
        .text
          p.title 利用規約
          p.description {{ TERMS_URL }}
        v-icon.external(size="18") mdi-open-in-new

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
import { useAlarmStore } from '@/stores/alarms'
import { useLibraryStore } from '@/stores/library'
import { useSettingsStore } from '@/stores/settings'

useHead({ title: '設定 | Dopamine' })

const settings = useSettingsStore()
const library = useLibraryStore()
const alarms = useAlarmStore()

const alarmLabel = computed(() => {
  const a = alarms.next
  if (!a) return '指定した時刻・時間後に再生／停止'
  const d = new Date(a.nextAt)
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return `次: ${time} に${a.action === 'play' ? '再生' : '停止'}（あと ${formatDuration((a.nextAt - alarms.now) / 1000)}）`
})

const PRIVACY_URL = 'https://enoki.xyz/privacy'
const TERMS_URL = 'https://enoki.xyz/terms'

const subsonicLabel = computed(() => {
  if (!isConfigured(settings.subsonic)) return '未設定'
  const count = settings.subsonicServers.length
  const name =
    settings.activeServer?.name ??
    normalizeServerUrl(settings.subsonic.url).replace(/^https?:\/\//, '')
  return `使用中: ${name}${count > 1 ? `（${count}台を登録）` : ''}`
})

const keepLabel = computed(
  () =>
    ({ off: 'オフ', always: '常に', playing: '再生中のみ' })[
      settings.display.keepScreenOn
    ],
)

const themeLabel = computed(
  () =>
    ({ system: 'システム', light: 'ライト', dark: 'ダーク' })[
      settings.display.theme
    ],
)
</script>

<style lang="scss" scoped>
.external {
  opacity: 0.5;
  margin-left: 8px;
}
</style>
