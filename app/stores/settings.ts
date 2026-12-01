import { defineStore } from 'pinia'
import type { SubsonicConfig } from '@/lib/subsonic'

export const useSettingsStore = defineStore('settings', {
  state: () => ({
    /** 表示設定 */
    display: {
      /** テーマ */
      theme: 'system' as 'system' | 'light' | 'dark',
    },
    /** 再生設定 */
    playback: {
      /** 再生速度（0.5〜4.0、0.05刻み） */
      rate: 1,
      /** 速度変更時に音程を保つ */
      preservesPitch: true,
      /** 曲ごとに速度を 1.00x に戻す */
      resetRateOnTrackChange: false,
      /** 音量（0〜1） */
      volume: 1,
    },
    /** Subsonic サーバー */
    subsonic: {
      url: '',
      username: '',
      password: '',
      legacyAuth: false,
      maxBitRate: 0,
    } as SubsonicConfig,
    /** ライブラリ表示 */
    library: {
      /** 曲の並び順 */
      sort: 'trackNo' as 'trackNo' | 'title' | 'artist' | 'addedAt' | 'fileName',
    },
    /** 開発者オプション */
    developerOptions: {
      /** 開発者オプションが有効 */
      enabled: false,
      /** ステータスバーのノッチの切り欠き */
      statusBarNotch: 'default' as 'default' | 'true' | 'false',
    },
    /** 画面からは見えない設定 */
    hidden: {
      /** AndroidかつVer.15以上で自動true */
      isAndroid15OrHigher: false,
    },
  }),
  persist: true,
})
