/**
 * Android ネイティブ側（android/app/src/main/java/xyz/enoki/dopamine）のプラグイン定義
 *
 * Android では再生を ExoPlayer（Media3）で行い、通知・ロック画面・Bluetooth・Android Auto から操作できる。
 * ローカル曲は Storage Access Framework で選んだファイルをコピーせずに参照する。
 */
import {
  Capacitor,
  registerPlugin,
  type PluginListenerHandle,
} from '@capacitor/core'
import type { LocalTrackMeta, PlayableTrack } from './types'

export interface NativePlayerState {
  playing: boolean
  playWhenReady: boolean
  buffering: boolean
  ended: boolean
  /** 秒 */
  position: number
  /** 秒 */
  duration: number
  index: number
  count: number
  key: string | null
  shuffle: boolean
  repeat: 'off' | 'all' | 'one'
  hasNext: boolean
  hasPrev: boolean
  rate: number
}

interface DopaminePlayerPlugin {
  setQueue(options: {
    tracks: PlayableTrack[]
    index: number
    position?: number
    play?: boolean
    keepCurrent?: boolean
  }): Promise<void>
  play(): Promise<void>
  pause(): Promise<void>
  seekTo(options: { position: number }): Promise<void>
  skipTo(options: { index: number }): Promise<void>
  next(): Promise<void>
  previous(): Promise<void>
  stop(): Promise<void>
  setRate(options: { rate: number; preservesPitch: boolean }): Promise<void>
  setRepeat(options: { mode: 'off' | 'all' | 'one' }): Promise<void>
  /** イコライザ（10 バンド・dB）。アプリを閉じても保存され、Android Auto の再生にも効く */
  setEqualizer(options: {
    enabled: boolean
    preamp: number
    gains: number[]
  }): Promise<void>
  setShuffle(options: { enabled: boolean }): Promise<void>
  /** 保存した Subsonic サーバー一覧と使用中のサーバー（Android Auto でも使う） */
  setSubsonicServers(options: {
    servers: {
      id: string
      name: string
      url: string
      username: string
      password: string
      legacyAuth: boolean
      maxBitRate: number
    }[]
    activeId: string
  }): Promise<void>
  getState(): Promise<
    Partial<NativePlayerState> & { connected: boolean; tracks?: PlayableTrack[] }
  >
  addListener(
    event: 'state',
    fn: (s: NativePlayerState) => void,
  ): Promise<PluginListenerHandle>
  addListener(
    event: 'queue',
    fn: (q: { tracks: PlayableTrack[]; index: number }) => void,
  ): Promise<PluginListenerHandle>
  addListener(
    event: 'error',
    fn: (e: { message: string }) => void,
  ): Promise<PluginListenerHandle>
}

export type NativeLocalTrack = LocalTrackMeta & { uri: string }

export interface NativeImportResult {
  tracks: NativeLocalTrack[]
  errors: string[]
  skipped: number
  duplicates: number
}

interface LocalLibraryPlugin {
  list(): Promise<{ tracks: NativeLocalTrack[]; coversDir: string }>
  update(options: {
    tracks: { id: string; folder?: string; duration?: number }[]
  }): Promise<void>
  remove(options: { ids: string[] }): Promise<void>
  clear(): Promise<void>
  pickFiles(options: { folder: string }): Promise<NativeImportResult>
  pickFolder(): Promise<NativeImportResult>
  addListener(
    event: 'importProgress',
    fn: (p: { done: number; total: number; current: string }) => void,
  ): Promise<PluginListenerHandle>
}

/** アラーム（Web 側と共通の形） */
export interface AlarmData {
  id: string
  enabled: boolean
  /** 再生する / 停止する */
  action: 'play' | 'stop'
  /** 時刻を指定 / ○時間○分後 */
  type: 'at' | 'after'
  hour: number
  minute: number
  /** 毎日くり返す（type = at のみ） */
  repeatDaily: boolean
  /** 何分後か（type = after のみ） */
  durationMin: number
  /** 次に動く時刻（エポックミリ秒） */
  nextAt: number
}

interface DopamineSystemPlugin {
  setKeepScreenOn(options: { enabled: boolean }): Promise<void>
  setAlarms(options: {
    alarms: AlarmData[]
  }): Promise<{ alarms: AlarmData[]; exact: boolean }>
  getAlarms(): Promise<{ alarms: AlarmData[]; exact: boolean }>
  openExactAlarmSettings(): Promise<void>
  addListener(
    event: 'alarmsChanged',
    fn: (data: { alarms: AlarmData[] }) => void,
  ): Promise<PluginListenerHandle>
}

export const NativePlayer = registerPlugin<DopaminePlayerPlugin>('DopaminePlayer')
export const NativeSystem = registerPlugin<DopamineSystemPlugin>('DopamineSystem')

export const useNativeSystem = () =>
  Capacitor.getPlatform() === 'android' &&
  Capacitor.isPluginAvailable('DopamineSystem')
export const NativeLibrary = registerPlugin<LocalLibraryPlugin>('LocalLibrary')

/** Android アプリとして動いていて、ネイティブ再生エンジンが使えるか */
export const useNativeEngine = () =>
  Capacitor.getPlatform() === 'android' &&
  Capacitor.isPluginAvailable('DopaminePlayer')

export const useNativeLibrary = () =>
  Capacitor.getPlatform() === 'android' &&
  Capacitor.isPluginAvailable('LocalLibrary')

/** ネイティブに保存したカバー画像を WebView で表示できる URL に */
export const nativeFileUrl = (path: string) =>
  Capacitor.convertFileSrc(path.startsWith('file://') ? path : `file://${path}`)
