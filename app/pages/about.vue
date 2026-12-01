<template lang="pug">
.page
  PageHeader(title="Dopamine について" back fallback="/settings")
  .page-body
    .about
      .brand
        img.logo(src="/icon.png" alt="Dopamine")
        p.name Dopamine
        p.version(@click="tapVersion") Version {{ version }}
        p.tagline Subsonic とローカルファイルに対応したオーディオプレイヤー

      p.section-title できること
      ul.features
        li
          v-icon mdi-server-network
          span Subsonic API 互換サーバー（Navidrome など）のストリーミング再生。アルバム・アーティスト・フォルダ・ランダムで閲覧
        li
          v-icon mdi-folder-music-outline
          span 端末の音楽ファイルを取り込んでフォルダごとに整理（フォルダ構成ごと取り込み可）
        li
          v-icon mdi-magnify
          span ファイル名・タイトル・アーティスト名・アルバム名で横断検索（ID3 などのタグに対応）
        li
          v-icon mdi-speedometer
          span 再生速度を 0.5〜4.0 倍の範囲で 0.05 刻みに変更（ピッチ補正つき）
        li
          v-icon mdi-cellphone-play
          span Android では通知・ロック画面・Bluetooth・Android Auto から操作でき、バックグラウンドでも再生が続きます

      p.section-title 動作環境
      p.text-body-2.px-2 {{ platformLabel }}

      p.copyright © {{ new Date().getFullYear() }} enoki
</template>

<script setup lang="ts">
import { Capacitor } from '@capacitor/core'
import { useSettingsStore } from '@/stores/settings'
import { useUiStore } from '@/stores/ui'

useHead({ title: 'Dopamine について | Dopamine' })

const settings = useSettingsStore()
const ui = useUiStore()
const router = useRouter()
const version = '1.5.0'

const platformLabel = computed(() => {
  const p = Capacitor.getPlatform()
  return p === 'android' ? 'Android アプリ' : p === 'ios' ? 'iOS アプリ' : 'Web ブラウザ'
})

/** バージョンを 7 回タップで開発者オプションを有効化 */
let taps = 0
let tapTimer: ReturnType<typeof setTimeout> | null = null
const tapVersion = () => {
  if (settings.developerOptions.enabled) {
    router.push('/settings/developer-options')
    return
  }
  taps++
  if (tapTimer) clearTimeout(tapTimer)
  tapTimer = setTimeout(() => (taps = 0), 1500)
  if (taps >= 7) {
    settings.developerOptions.enabled = true
    ui.notify('開発者オプションが有効になりました')
    taps = 0
  } else if (taps >= 4) {
    ui.notify(`あと ${7 - taps} 回`)
  }
}
</script>

<style lang="scss" scoped>
.about {
  max-width: 560px;
  margin: 0 auto;
}

.brand {
  text-align: center;
  padding: 16px 0 8px;

  .logo {
    width: 96px;
    height: 96px;
    border-radius: 24px;
    box-shadow: 0 16px 40px rgba(var(--v-theme-primary), 0.4);
  }

  p {
    margin: 0;
  }

  .name {
    font-size: 1.8rem;
    font-weight: 900;
    margin-top: 12px;
  }

  .version {
    font-size: 0.85rem;
    opacity: 0.6;
    cursor: default;
    user-select: none;
  }

  .tagline {
    font-size: 0.9rem;
    margin-top: 8px;
    opacity: 0.8;
  }
}

.features {
  list-style: none;
  padding: 0 8px;
  margin: 0;

  li {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    padding: 8px 0;
    font-size: 0.9rem;

    .v-icon {
      color: rgb(var(--v-theme-primary));
      margin-top: 2px;
    }
  }
}

.copyright {
  text-align: center;
  font-size: 0.75rem;
  opacity: 0.5;
  margin-top: 32px;
}
</style>
