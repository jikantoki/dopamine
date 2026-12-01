/**
 * 通知領域・ロック画面・Bluetooth ボタン等からの操作
 *
 * - Android: 自作ネイティブプラグイン `MediaControls`（フォアグラウンドサービス + MediaSession）
 *   → バックグラウンドでも再生が止まらず、通知から操作できる
 * - Web: Media Session API
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'

export type MediaAction = 'play' | 'pause' | 'next' | 'prev' | 'stop' | 'seek'

export interface MediaState {
  title: string
  artist: string
  album: string
  /** http(s) の画像 URL（ネイティブ側でダウンロードする） */
  artworkUrl?: string
  /** blob: URL（ローカル曲のカバー。Web の Media Session 用） */
  artworkBlobUrl?: string
  /** ローカル曲のカバー画像本体（ネイティブへ base64 で渡す） */
  artworkBlob?: Blob
  playing: boolean
  /** 秒 */
  position: number
  /** 秒 */
  duration: number
  rate: number
}

interface MediaControlsPlugin {
  update(options: {
    title: string
    artist: string
    album: string
    artworkUrl?: string
    artworkBase64?: string
    playing: boolean
    position: number
    duration: number
    rate: number
  }): Promise<void>
  stop(): Promise<void>
  addListener(
    eventName: 'action',
    listener: (ev: { action: MediaAction; position?: number }) => void,
  ): Promise<PluginListenerHandle>
}

const NativeMediaControls = registerPlugin<MediaControlsPlugin>('MediaControls')

const isNative = () =>
  Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('MediaControls')

let lastArtworkKey = ''
let lastArtworkBase64: string | undefined

const blobToBase64 = async (blob: Blob) => {
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result)
      resolve(result.slice(result.indexOf(',') + 1))
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export const mediaControls = {
  async init(handler: (action: MediaAction, position?: number) => void) {
    if (isNative()) {
      await NativeMediaControls.addListener('action', (ev) =>
        handler(ev.action, ev.position),
      )
      return
    }
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return
    }
    const ms = navigator.mediaSession
    const set = (
      action: MediaSessionAction,
      fn: MediaSessionActionHandler | null,
    ) => {
      try {
        ms.setActionHandler(action, fn)
      } catch {
        // 未対応のアクションは無視
      }
    }
    set('play', () => handler('play'))
    set('pause', () => handler('pause'))
    set('previoustrack', () => handler('prev'))
    set('nexttrack', () => handler('next'))
    set('stop', () => handler('stop'))
    set('seekto', (d) => handler('seek', d.seekTime ?? 0))
  },

  async update(state: MediaState) {
    if (isNative()) {
      let artworkBase64: string | undefined
      const key = state.artworkBlobUrl ?? state.artworkUrl ?? ''
      if (state.artworkBlob) {
        if (key !== lastArtworkKey) {
          try {
            lastArtworkBase64 = await blobToBase64(state.artworkBlob)
          } catch {
            lastArtworkBase64 = undefined
          }
        }
        artworkBase64 = lastArtworkBase64
      }
      lastArtworkKey = key
      try {
        await NativeMediaControls.update({
          title: state.title,
          artist: state.artist,
          album: state.album,
          artworkUrl: state.artworkUrl,
          artworkBase64,
          playing: state.playing,
          position: Number.isFinite(state.position) ? state.position : 0,
          duration: Number.isFinite(state.duration) ? state.duration : 0,
          rate: state.rate,
        })
      } catch (e) {
        console.warn('[mediaControls] update failed', e)
      }
      return
    }

    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return
    }
    const ms = navigator.mediaSession
    const src = state.artworkBlobUrl ?? state.artworkUrl
    ms.metadata = new MediaMetadata({
      title: state.title,
      artist: state.artist,
      album: state.album,
      artwork: src ? [{ src, sizes: '300x300', type: 'image/jpeg' }] : [],
    })
    ms.playbackState = state.playing ? 'playing' : 'paused'
    if (
      state.duration > 0 &&
      Number.isFinite(state.duration) &&
      state.position <= state.duration
    ) {
      try {
        ms.setPositionState({
          duration: state.duration,
          position: Math.max(0, state.position),
          playbackRate: state.rate,
        })
      } catch {
        // ignore
      }
    }
  },

  async stop() {
    if (isNative()) {
      try {
        await NativeMediaControls.stop()
      } catch {
        // ignore
      }
      return
    }
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      navigator.mediaSession.metadata = null
      navigator.mediaSession.playbackState = 'none'
    }
  },
}
