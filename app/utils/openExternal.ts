import { Browser } from '@capacitor/browser'
import { Capacitor } from '@capacitor/core'

/** 外部サイトを開く（Android はアプリ内ブラウザ＝Custom Tabs、Web は新しいタブ） */
export const openExternal = async (url: string) => {
  if (Capacitor.isNativePlatform()) {
    await Browser.open({ url })
    return
  }
  window.open(url, '_blank', 'noopener')
}
