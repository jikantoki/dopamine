/**
 * 画面の常時点灯
 * - Android: ウィンドウに FLAG_KEEP_SCREEN_ON を付ける（ネイティブ）
 * - Web: Screen Wake Lock API（対応ブラウザのみ。タブを切り替えると解除されるので戻ったら取り直す）
 */
import { NativeSystem, useNativeSystem } from './native'

let wanted = false
let sentinel: { release: () => Promise<void>; released?: boolean } | null = null
let listening = false

const requestWebLock = async () => {
  const nav = navigator as Navigator & {
    wakeLock?: { request: (type: 'screen') => Promise<any> }
  }
  if (!nav.wakeLock || document.visibilityState !== 'visible') return
  if (sentinel && !sentinel.released) return
  try {
    sentinel = await nav.wakeLock.request('screen')
  } catch (e) {
    console.warn('[keepAwake] 画面の常時点灯を有効にできませんでした', e)
  }
}

const releaseWebLock = async () => {
  try {
    await sentinel?.release()
  } catch {
    // ignore
  }
  sentinel = null
}

const onVisibility = () => {
  if (wanted && document.visibilityState === 'visible') requestWebLock()
}

export const isWebWakeLockSupported = () =>
  typeof navigator !== 'undefined' && 'wakeLock' in navigator

export const setKeepScreenOn = async (enabled: boolean) => {
  if (enabled === wanted) return
  wanted = enabled
  if (useNativeSystem()) {
    await NativeSystem.setKeepScreenOn({ enabled }).catch(() => {})
    return
  }
  if (!listening) {
    listening = true
    document.addEventListener('visibilitychange', onVisibility)
  }
  if (enabled) await requestWebLock()
  else await releaseWebLock()
}
