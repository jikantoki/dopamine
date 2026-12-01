/**
 * Web 版：ブラウザの Media Session API（OS のメディア操作・ロック画面表示）
 *
 * Android 版はネイティブ再生エンジン（Media3）が通知・ロック画面・Android Auto を扱うので使わない。
 */

export type MediaAction = 'play' | 'pause' | 'next' | 'prev' | 'stop' | 'seek'

export interface MediaState {
  title: string
  artist: string
  album: string
  /** http(s) の画像 URL */
  artworkUrl?: string
  /** blob: URL（ローカル曲のカバー。Web の Media Session 用） */
  artworkBlobUrl?: string
  playing: boolean
  /** 秒 */
  position: number
  /** 秒 */
  duration: number
  rate: number
}

export const mediaControls = {
  async init(handler: (action: MediaAction, position?: number) => void) {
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
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      navigator.mediaSession.metadata = null
      navigator.mediaSession.playbackState = 'none'
    }
  },
}
