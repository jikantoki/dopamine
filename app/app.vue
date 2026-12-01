<template lang="pug">
v-app
  common-splash(v-show="splashScreen")
  .app-shell
    .status-bar-padding(:class="settings.hidden.isAndroid15OrHigher ? 'android-15-or-higher' : ''")
    .page-area
      NuxtPage
    MiniPlayer
    BottomNav
    .nav-bar-padding(:class="settings.hidden.isAndroid15OrHigher ? 'android-15-or-higher' : ''")
  NowPlaying
  PlayerSheets
  v-snackbar(
    v-model="ui.snackbar"
    :color="ui.snackbarColor"
    timeout="2500"
    location="bottom"
    :style="{ marginBottom: snackbarOffset }"
  ) {{ ui.snackbarText }}
</template>

<script setup lang="ts">
import { App as CapApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { StatusBar, Style } from '@capacitor/status-bar'
import { useTheme } from 'vuetify'
import CommonSplash from '@/components/common/commonSplash.vue'
import BottomNav from '@/components/common/BottomNav.vue'
import MiniPlayer from '@/components/player/MiniPlayer.vue'
import NowPlaying from '@/components/player/NowPlaying.vue'
import PlayerSheets from '@/components/player/PlayerSheets.vue'
import { setKeepScreenOn } from '@/lib/keepAwake'
import { setActiveSubsonicServer } from '@/lib/subsonic'
import { useAlarmStore } from '@/stores/alarms'
import { useLibraryStore } from '@/stores/library'
import { usePlayerStore } from '@/stores/player'
import { useSettingsStore } from '@/stores/settings'
import { useUiStore } from '@/stores/ui'

const settings = useSettingsStore()
const library = useLibraryStore()
const player = usePlayerStore()
const ui = useUiStore()
const alarms = useAlarmStore()
const theme = useTheme()
const router = useRouter()

const splashScreen = ref(true)

// Subsonic サーバー（以前の版の 1 台だけの設定を一覧へ移す）
settings.migrateServers()
watch(
  () => settings.activeServerId,
  (id) => setActiveSubsonicServer(id),
  { immediate: true },
)

// 前回のキューを復元して、以降の変更を保存する
player.restore()
player.startPersist()

// イコライザの設定を再生エンジンへ
watch(
  () => settings.equalizer,
  () => player.applyEqualizer(),
  { deep: true },
)

const snackbarOffset = computed(() => (player.current ? '140px' : '72px'))

const applyTheme = (mode: 'system' | 'light' | 'dark') => {
  const isDark =
    mode === 'dark' ||
    (mode === 'system' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches)
  theme.change(isDark ? 'dark' : 'light')
  if (Capacitor.getPlatform() !== 'web') {
    StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light }).catch(
      () => {},
    )
    StatusBar.setBackgroundColor({
      color: isDark ? '#0d0b12' : '#f7f5fa',
    }).catch(() => {})
  }
}

watch(
  () => settings.display.theme,
  (mode) => applyTheme(mode),
)

/** Android 15 以降の Edge-to-Edge 表示ではステータスバー分の余白が必要 */
const detectAndroid15 = () => {
  const override = settings.developerOptions.statusBarNotch
  if (override !== 'default') {
    settings.hidden.isAndroid15OrHigher = override === 'true'
    return
  }
  if (Capacitor.getPlatform() !== 'android') {
    settings.hidden.isAndroid15OrHigher = false
    return
  }
  const m = navigator.userAgent.match(/Android (\d+)/)
  settings.hidden.isAndroid15OrHigher = !!m && Number(m[1]) >= 15
}

watch(() => settings.developerOptions.statusBarNotch, detectAndroid15)

/** 画面の常時点灯（常に／再生中のみ） */
watch(
  () => [settings.display.keepScreenOn, player.isPlaying] as const,
  ([mode, playing]) => {
    setKeepScreenOn(mode === 'always' || (mode === 'playing' && playing))
  },
  { immediate: true },
)

/** Web 用のキーボードショートカット */
const onKeydown = (e: KeyboardEvent) => {
  const target = e.target as HTMLElement | null
  if (
    target &&
    (target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.isContentEditable)
  ) {
    return
  }
  if (!player.current) return
  switch (e.key) {
    case ' ':
      e.preventDefault()
      player.toggle()
      break
    case 'ArrowLeft':
      if (e.shiftKey) player.prev()
      else player.seekBy(-5)
      break
    case 'ArrowRight':
      if (e.shiftKey) player.next()
      else player.seekBy(5)
      break
    case '[':
      player.stepRate(-1)
      break
    case ']':
      player.stepRate(1)
      break
    case '\\':
      player.setRate(1)
      break
  }
}

onMounted(async () => {
  applyTheme(settings.display.theme)
  window
    .matchMedia('(prefers-color-scheme: dark)')
    .addEventListener('change', () => {
      if (settings.display.theme === 'system') applyTheme('system')
    })
  detectAndroid15()
  window.addEventListener('keydown', onKeydown)

  // Android の戻るボタン：開いているシート → 画面 → アプリを背面へ
  if (Capacitor.isNativePlatform()) {
    CapApp.addListener('backButton', ({ canGoBack }) => {
      if (player.speedOpen) player.speedOpen = false
      else if (player.queueOpen) player.queueOpen = false
      else if (player.nowPlayingOpen) player.nowPlayingOpen = false
      else if (canGoBack && window.history.state?.back) router.back()
      else CapApp.minimizeApp()
    })
  }

  // Android はネイティブ再生エンジン（バックグラウンド再生・Android Auto 対応）に接続
  player.initNative().then(() => player.applyEqualizer())
  // アラーム・タイマー
  alarms.init()
  await library.load()
  // 前回のキューを復元（自動再生はしない）
  if (player.current && !player.isPlaying) {
    player.updateCover(player.current)
    player.currentTime = player.savedPosition
    player.duration = player.current.duration ?? 0
  }

  window.setTimeout(() => {
    splashScreen.value = false
  }, 300)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<style lang="scss">
@use 'sass:map';

* {
  font-family: 'Zen Maru Gothic', 'Hiragino Maru Gothic ProN', sans-serif;
}

html,
body,
#__nuxt,
.v-application {
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
}

.app-shell {
  height: 100vh;
  height: 100dvh;
  min-width: 320px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.page-area {
  flex: 1;
  min-height: 0;
  position: relative;
  overflow: hidden;
}

.status-bar-padding.android-15-or-higher {
  height: 40px;
  flex-shrink: 0;
  background-color: rgb(var(--v-theme-surface));
}

.nav-bar-padding.android-15-or-higher {
  height: 16px;
  flex-shrink: 0;
  background-color: rgb(var(--v-theme-surface));
}

/** 各ページ共通レイアウト */
.page {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: rgb(var(--v-theme-background));
}

.page-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0 12px 24px;
  -webkit-overflow-scrolling: touch;
}

.page-narrow {
  max-width: 760px;
  margin: 0 auto;
  width: 100%;
}

.section-title {
  font-size: 0.8rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  opacity: 0.6;
  margin: 16px 8px 8px;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 8px;
  padding: 56px 24px;

  .v-icon {
    opacity: 0.4;
  }

  .title {
    font-size: 1.1rem;
    font-weight: 800;
    margin: 8px 0 0;
  }

  .desc {
    font-size: 0.85rem;
    opacity: 0.65;
    margin: 0 0 8px;
  }
}

.v-btn {
  text-transform: none !important;
  letter-spacing: 0.02em;
}

button {
  font: inherit;
  cursor: pointer;
}

/** 自作ボタンのブラウザ標準スタイルを消す（Vuetify のボタンには影響させない） */
button:not(.v-btn) {
  border: none;
  background: none;
  color: inherit;
  padding: 0;
}

/** 設定画面系の共通スタイル */
.settings-list {
  max-width: 640px;
  margin: 0 auto;

  .setting-item {
    display: flex;
    align-items: center;
    padding: 14px 16px;
    border-radius: 14px;
    margin-bottom: 8px;
    cursor: pointer;
    background: rgba(var(--v-theme-on-surface), 0.04);

    &:hover {
      background: rgba(var(--v-theme-on-surface), 0.07);
    }

    .icon {
      width: 42px;
      height: 42px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-right: 14px;
      background: rgba(var(--v-theme-primary), 0.14);
      color: rgb(var(--v-theme-primary));
      flex-shrink: 0;
    }

    .text {
      flex: 1;
      min-width: 0;

      .title {
        font-size: 1rem;
        font-weight: 800;
        margin: 0 0 2px;
      }

      .description {
        font-size: 0.8rem;
        opacity: 0.65;
        margin: 0;
      }
    }
  }

  .setting-button-item {
    display: flex;
    gap: 8px;
    margin-bottom: 16px;

    .li {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: 14px 8px;
      border-radius: 14px;
      cursor: pointer;
      background: rgba(var(--v-theme-on-surface), 0.04);
      border: 2px solid transparent;

      p {
        margin: 0;
        font-size: 0.85rem;
        font-weight: 700;
      }

      &.selected {
        border-color: rgb(var(--v-theme-primary));
        background: rgba(var(--v-theme-primary), 0.1);
        color: rgb(var(--v-theme-primary));
      }
    }
  }
}
</style>
