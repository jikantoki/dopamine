import { defineStore } from 'pinia'
import { defaultEqualizer, type EqualizerSettings } from '@/lib/equalizer'
import {
  isConfigured,
  normalizeServerUrl,
  type SubsonicConfig,
} from '@/lib/subsonic'

/** 保存した Subsonic サーバー */
export interface SubsonicServer extends SubsonicConfig {
  id: string
  /** 表示名 */
  name: string
}

const EMPTY_SUBSONIC: SubsonicConfig = {
  url: '',
  username: '',
  password: '',
  legacyAuth: false,
  maxBitRate: 0,
}

const newServerId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`

/** サーバー名の初期値（URL のホスト名） */
export const defaultServerName = (url: string) =>
  normalizeServerUrl(url).replace(/^https?:\/\//, '').replace(/\/.*$/, '') ||
  'Subsonic'

const toConfig = (s: SubsonicServer): SubsonicConfig => ({
  url: s.url,
  username: s.username,
  password: s.password,
  legacyAuth: s.legacyAuth,
  maxBitRate: s.maxBitRate,
})

export const useSettingsStore = defineStore('settings', {
  state: () => ({
    /** 表示設定 */
    display: {
      /** テーマ */
      theme: 'system' as 'system' | 'light' | 'dark',
      /** 画面の常時点灯 */
      keepScreenOn: 'off' as 'off' | 'always' | 'playing',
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
    /** イコライザ */
    equalizer: defaultEqualizer() as EqualizerSettings,
    /** 使用中の Subsonic サーバーの接続設定（subsonicServers のうち activeServerId のもの） */
    subsonic: { ...EMPTY_SUBSONIC } as SubsonicConfig,
    /** 保存した Subsonic サーバー */
    subsonicServers: [] as SubsonicServer[],
    /** 使用中のサーバー */
    activeServerId: '',
    /** ライブラリ表示 */
    library: {
      /** メイン画面で表示する音源 */
      source: 'local' as 'local' | 'subsonic',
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
  getters: {
    activeServer(state): SubsonicServer | null {
      return state.subsonicServers.find((s) => s.id === state.activeServerId) ?? null
    },
  },

  actions: {
    /** 曲が属するサーバーの接続設定（見つからなければ使用中のサーバー） */
    serverConfig(serverId?: string): SubsonicConfig {
      if (serverId && serverId !== this.activeServerId) {
        const s = this.subsonicServers.find((x) => x.id === serverId)
        if (s) return toConfig(s)
      }
      return this.subsonic
    },

    /** 以前の版（サーバー 1 台）の設定をサーバー一覧へ移す */
    migrateServers() {
      if (this.subsonicServers.length === 0 && isConfigured(this.subsonic)) {
        const id = newServerId()
        this.subsonicServers.push({
          ...this.subsonic,
          id,
          name: defaultServerName(this.subsonic.url),
        })
        this.activeServerId = id
      }
      // 使用中のサーバーが消えていたら先頭に
      if (!this.activeServer && this.subsonicServers.length > 0) {
        this.activateServer(this.subsonicServers[0]!.id)
      }
    },

    activateServer(id: string) {
      const s = this.subsonicServers.find((x) => x.id === id)
      if (!s) return
      this.activeServerId = id
      this.subsonic = toConfig(s)
    },

    /** 追加・更新。id が無ければ新規 */
    saveServer(data: Omit<SubsonicServer, 'id'> & { id?: string }) {
      const server: SubsonicServer = {
        ...data,
        id: data.id || newServerId(),
        url: normalizeServerUrl(data.url),
        username: data.username.trim(),
        name: data.name.trim() || defaultServerName(data.url),
      }
      const i = this.subsonicServers.findIndex((x) => x.id === server.id)
      if (i >= 0) this.subsonicServers.splice(i, 1, server)
      else this.subsonicServers.push(server)
      if (server.id === this.activeServerId || !this.activeServer) {
        this.activateServer(server.id)
      }
      return server
    },

    removeServer(id: string) {
      this.subsonicServers = this.subsonicServers.filter((x) => x.id !== id)
      if (this.activeServerId === id) {
        const next = this.subsonicServers[0]
        if (next) this.activateServer(next.id)
        else {
          this.activeServerId = ''
          this.subsonic = { ...EMPTY_SUBSONIC }
        }
      }
    },
  },

  persist: true,
})
