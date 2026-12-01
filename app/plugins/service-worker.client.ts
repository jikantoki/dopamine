import { Capacitor } from '@capacitor/core'

/** Web 版（本番ビルド）のみ Service Worker を登録して PWA としてインストール可能にする */
export default defineNuxtPlugin(() => {
  if (import.meta.dev || Capacitor.isNativePlatform()) return
  if (!('serviceWorker' in navigator)) return
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((e) => {
      console.warn('[sw] 登録に失敗しました', e)
    })
  })
})
