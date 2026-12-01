<template lang="pug">
.page
  PageHeader(title="開発者オプション" back fallback="/settings")
  .page-body
    .settings-list
      p.text-body-2.text-medium-emphasis.px-2 一部の設定はアプリの再起動後に反映されます。
      p.section-title ステータスバーの切り欠きを強制変更
      p.text-caption.text-medium-emphasis.px-2 Android 15 以降の Edge-to-Edge 表示で、上下の余白を強制的に表示・非表示にします。
      .setting-button-item
        .li(
          v-for="o in notchOptions"
          :key="o.value"
          v-ripple
          :class="settings.developerOptions.statusBarNotch === o.value ? 'selected' : null"
          @click="settings.developerOptions.statusBarNotch = o.value"
        )
          v-icon(size="x-large") {{ o.icon }}
          p {{ o.label }}

      .setting-item(v-ripple @click="disable")
        .icon(style="background: rgb(var(--v-theme-error)); color: white;")
          v-icon mdi-logout
        .text
          p.title 開発者オプションを無効化
          p.description またお会いしましょう！
</template>

<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import { useSettingsStore } from '@/stores/settings'

useHead({ title: '開発者オプション | Dopamine' })

const settings = useSettingsStore()
const router = useRouter()

const notchOptions = [
  { value: 'default', label: 'デフォルト', icon: 'mdi-sync' },
  { value: 'true', label: '有効', icon: 'mdi-check' },
  { value: 'false', label: '無効', icon: 'mdi-close' },
] as const

const disable = () => {
  settings.developerOptions.enabled = false
  settings.developerOptions.statusBarNotch = 'default'
  router.replace('/settings')
}
</script>
