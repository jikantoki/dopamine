import { defineStore } from 'pinia'
import { getCover, getTrackFile } from '@/lib/localDb'
import { mediaControls, type MediaAction } from '@/lib/mediaControls'
import { subsonicApi } from '@/lib/subsonic'
import type { PlayableTrack } from '@/lib/types'
import { useLibraryStore } from './library'
import { useSettingsStore } from './settings'

export const RATE_MIN = 0.5
export const RATE_MAX = 4
export const RATE_STEP = 0.05

/** 0.05 刻みに丸めて範囲内に収める */
export const normalizeRate = (rate: number) => {
  const r = Math.round(rate / RATE_STEP) * RATE_STEP
  return Math.min(RATE_MAX, Math.max(RATE_MIN, Number(r.toFixed(2))))
}

export type RepeatMode = 'off' | 'all' | 'one'

/** ストアの外に置く（リアクティブにしない）再生エンジン */
let audio: HTMLAudioElement | null = null
let currentObjectUrl: string | null = null
let loadToken = 0
let consecutiveErrors = 0
let lastMediaUpdate = 0
let lastPositionSave = 0
let scrobbled = false
let mediaInitialized = false

const shuffleArray = <T>(arr: T[]) => {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}

export const usePlayerStore = defineStore('player', {
  state: () => ({
    queue: [] as PlayableTrack[],
    /** シャッフル前の並び（シャッフル解除時に戻す） */
    originalQueue: null as PlayableTrack[] | null,
    index: -1,
    shuffle: false,
    repeat: 'off' as RepeatMode,
    /** 前回終了時の再生位置（秒） */
    savedPosition: 0,

    // ---- 以下は永続化しない ----
    isPlaying: false,
    buffering: false,
    currentTime: 0,
    duration: 0,
    error: '' as string,
    /** 表示中カバーの URL */
    coverUrl: null as string | null,
    nowPlayingOpen: false,
    queueOpen: false,
    speedOpen: false,
  }),

  getters: {
    current(state): PlayableTrack | null {
      return state.queue[state.index] ?? null
    },
    hasNext(state): boolean {
      return state.index < state.queue.length - 1 || state.repeat === 'all'
    },
    hasPrev(state): boolean {
      return state.index > 0 || state.repeat === 'all'
    },
  },

  actions: {
    // ================= 初期化 =================
    ensureAudio(): HTMLAudioElement {
      if (audio) return audio
      const settings = useSettingsStore()
      audio = new Audio()
      audio.preload = 'auto'
      audio.volume = settings.playback.volume
      ;(audio as any).preservesPitch = settings.playback.preservesPitch

      audio.addEventListener('play', () => {
        this.isPlaying = true
        this.pushMediaState(true)
      })
      audio.addEventListener('playing', () => {
        this.buffering = false
        consecutiveErrors = 0
      })
      audio.addEventListener('pause', () => {
        this.isPlaying = false
        this.savedPosition = audio?.currentTime ?? 0
        this.pushMediaState(true)
      })
      audio.addEventListener('waiting', () => {
        this.buffering = true
      })
      audio.addEventListener('loadedmetadata', () => {
        const d = audio?.duration ?? 0
        this.duration = Number.isFinite(d) ? d : this.current?.duration ?? 0
        if (this.current?.source === 'local' && Number.isFinite(d)) {
          useLibraryStore().saveDuration(this.current.id, d)
        }
        this.applyRate()
        this.pushMediaState(true)
      })
      audio.addEventListener('durationchange', () => {
        const d = audio?.duration ?? 0
        if (Number.isFinite(d) && d > 0) this.duration = d
      })
      audio.addEventListener('timeupdate', () => {
        if (!audio) return
        this.currentTime = audio.currentTime
        const now = Date.now()
        if (now - lastPositionSave > 5000) {
          lastPositionSave = now
          this.savedPosition = audio.currentTime
        }
        if (now - lastMediaUpdate > 5000) this.pushMediaState()
        this.maybeScrobble()
      })
      audio.addEventListener('ratechange', () => {
        this.pushMediaState(true)
      })
      audio.addEventListener('ended', () => {
        this.maybeScrobble(true)
        this.onEnded()
      })
      audio.addEventListener('error', () => {
        if (!audio?.src) return
        this.onError()
      })

      if (!mediaInitialized) {
        mediaInitialized = true
        mediaControls.init((action, position) =>
          this.handleMediaAction(action, position),
        )
      }
      return audio
    },

    handleMediaAction(action: MediaAction, position?: number) {
      switch (action) {
        case 'play':
          this.play()
          break
        case 'pause':
          this.pause()
          break
        case 'next':
          this.next()
          break
        case 'prev':
          this.prev()
          break
        case 'stop':
          this.stop()
          break
        case 'seek':
          if (position !== undefined) this.seek(position)
          break
      }
    },

    // ================= キュー操作 =================
    /** リストを置き換えて startIndex から再生 */
    async playList(
      tracks: PlayableTrack[],
      startIndex = 0,
      opts: { shuffle?: boolean } = {},
    ) {
      if (tracks.length === 0) return
      const list = [...tracks]
      const shuffle = opts.shuffle ?? this.shuffle
      if (shuffle) {
        const first = list[startIndex]!
        const rest = shuffleArray(list.filter((_, i) => i !== startIndex))
        this.originalQueue = list
        this.queue = [first, ...rest]
        this.index = 0
        this.shuffle = true
      } else {
        this.originalQueue = null
        this.queue = list
        this.index = startIndex
      }
      this.savedPosition = 0
      await this.loadCurrent(true)
    },

    /** リスト全体をシャッフル再生 */
    async shufflePlay(tracks: PlayableTrack[]) {
      if (tracks.length === 0) return
      const start = Math.floor(Math.random() * tracks.length)
      await this.playList(tracks, start, { shuffle: true })
    },

    async playAt(index: number) {
      if (index < 0 || index >= this.queue.length) return
      this.index = index
      this.savedPosition = 0
      await this.loadCurrent(true)
    },

    playNext(tracks: PlayableTrack[]) {
      if (this.queue.length === 0) {
        this.playList(tracks)
        return
      }
      this.queue.splice(this.index + 1, 0, ...tracks)
      this.originalQueue?.push(...tracks)
    },

    addToQueue(tracks: PlayableTrack[]) {
      if (this.queue.length === 0) {
        this.playList(tracks)
        return
      }
      this.queue.push(...tracks)
      this.originalQueue?.push(...tracks)
    },

    removeFromQueue(i: number) {
      if (i < 0 || i >= this.queue.length) return
      const [removed] = this.queue.splice(i, 1)
      if (this.originalQueue && removed) {
        const oi = this.originalQueue.findIndex((t) => t.key === removed.key)
        if (oi >= 0) this.originalQueue.splice(oi, 1)
      }
      if (i < this.index) {
        this.index--
      } else if (i === this.index) {
        if (this.queue.length === 0) {
          this.stop()
          return
        }
        if (this.index >= this.queue.length) this.index = 0
        this.loadCurrent(this.isPlaying)
      }
    },

    /** 指定した曲をキューからまとめて外す（ライブラリから削除する前に呼ぶ） */
    removeKeys(keys: Set<string>) {
      if (keys.size === 0) return
      const current = this.current
      const wasPlaying = this.isPlaying
      const before = this.queue.slice(0, Math.max(0, this.index))
      this.queue = this.queue.filter((t) => !keys.has(t.key))
      if (this.originalQueue) {
        this.originalQueue = this.originalQueue.filter((t) => !keys.has(t.key))
      }
      if (!current) return
      if (!keys.has(current.key)) {
        this.index = this.queue.findIndex((t) => t.key === current.key)
        return
      }
      if (this.queue.length === 0) {
        this.clearQueue()
        return
      }
      // 削除された曲の位置にあった次の曲を再生対象にする
      const remainingBefore = before.filter((t) => !keys.has(t.key)).length
      this.index = Math.min(remainingBefore, this.queue.length - 1)
      this.savedPosition = 0
      this.loadCurrent(wasPlaying)
    },

    moveInQueue(from: number, to: number) {
      if (from === to) return
      const [item] = this.queue.splice(from, 1)
      if (!item) return
      this.queue.splice(to, 0, item)
      if (this.index === from) this.index = to
      else if (from < this.index && to >= this.index) this.index--
      else if (from > this.index && to <= this.index) this.index++
    },

    clearQueue() {
      this.queue = []
      this.originalQueue = null
      this.index = -1
      this.savedPosition = 0
      this.stop()
    },

    toggleShuffle() {
      const current = this.current
      if (!this.shuffle) {
        this.originalQueue = [...this.queue]
        const rest = shuffleArray(
          this.queue.filter((_, i) => i !== this.index),
        )
        this.queue = current ? [current, ...rest] : rest
        this.index = current ? 0 : -1
        this.shuffle = true
      } else {
        if (this.originalQueue) {
          this.queue = this.originalQueue
          this.index = current
            ? Math.max(
                0,
                this.queue.findIndex((t) => t.key === current.key),
              )
            : -1
        }
        this.originalQueue = null
        this.shuffle = false
      }
    },

    cycleRepeat() {
      this.repeat =
        this.repeat === 'off' ? 'all' : this.repeat === 'all' ? 'one' : 'off'
    },

    // ================= 再生 =================
    async resolveSource(track: PlayableTrack): Promise<string> {
      if (track.source === 'local') {
        const blob = await getTrackFile(track.id)
        if (!blob) throw new Error('ファイルが見つかりません（削除された可能性があります）')
        if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl)
        currentObjectUrl = URL.createObjectURL(blob)
        return currentObjectUrl
      }
      const settings = useSettingsStore()
      return subsonicApi.streamUrl(settings.subsonic, track.id)
    },

    async loadCurrent(autoplay: boolean, startAt = 0) {
      const track = this.current
      const el = this.ensureAudio()
      const token = ++loadToken
      if (!track) {
        el.pause()
        el.removeAttribute('src')
        return
      }
      const settings = useSettingsStore()
      if (settings.playback.resetRateOnTrackChange) {
        settings.playback.rate = 1
      }
      this.error = ''
      this.currentTime = startAt
      this.duration = track.duration ?? 0
      this.buffering = true
      scrobbled = false
      this.updateCover(track)
      try {
        const src = await this.resolveSource(track)
        if (token !== loadToken) return
        el.src = src
        this.applyRate()
        if (startAt > 0) {
          const seekOnce = () => {
            el.currentTime = startAt
            el.removeEventListener('loadedmetadata', seekOnce)
          }
          el.addEventListener('loadedmetadata', seekOnce)
        }
        if (autoplay) {
          await el.play()
        } else {
          el.load()
          this.buffering = false
        }
        if (track.source === 'subsonic') {
          subsonicApi.scrobble(settings.subsonic, track.id, false)
        }
      } catch (e: any) {
        if (token !== loadToken) return
        // play() が中断された場合（素早い曲送りなど）は無視
        if (e?.name === 'AbortError') return
        if (e?.name === 'NotAllowedError') {
          this.buffering = false
          this.isPlaying = false
          return
        }
        console.error('[player] 再生エラー', e)
        this.onError(e?.message)
      }
    },

    async updateCover(track: PlayableTrack) {
      this.coverUrl = null
      if (!track.coverId) return
      if (track.source === 'local') {
        const url = await useLibraryStore().coverUrl(track.coverId)
        if (this.current?.key === track.key) this.coverUrl = url
        this.pushMediaState(true)
      } else {
        const settings = useSettingsStore()
        this.coverUrl = subsonicApi.coverArtUrl(
          settings.subsonic,
          track.coverId,
          512,
        )
      }
    },

    async play() {
      if (!this.current) return
      const el = this.ensureAudio()
      if (!el.src) {
        await this.loadCurrent(true, this.savedPosition)
        return
      }
      try {
        await el.play()
      } catch (e: any) {
        if (e?.name !== 'AbortError') this.onError(e?.message)
      }
    },

    pause() {
      audio?.pause()
    },

    toggle() {
      if (this.isPlaying) this.pause()
      else this.play()
    },

    stop() {
      if (audio) {
        audio.pause()
        audio.removeAttribute('src')
        audio.load()
      }
      if (currentObjectUrl) {
        URL.revokeObjectURL(currentObjectUrl)
        currentObjectUrl = null
      }
      this.isPlaying = false
      this.buffering = false
      this.currentTime = 0
      if (this.queue.length === 0) this.coverUrl = null
      mediaControls.stop()
    },

    /**
     * 次の曲へ
     * @param auto 曲の終了による自動送りなら true
     */
    async next(auto = false) {
      if (this.queue.length === 0) return
      if (this.index < this.queue.length - 1) {
        this.index++
      } else if (this.repeat === 'all') {
        this.index = 0
      } else if (auto) {
        // 最後まで再生し終えた
        this.pause()
        this.seek(0)
        return
      } else {
        // 最後の曲で手動「次へ」→ 先頭に戻って停止
        this.index = 0
        this.savedPosition = 0
        await this.loadCurrent(false)
        return
      }
      this.savedPosition = 0
      await this.loadCurrent(true)
    },

    async prev() {
      if (this.queue.length === 0) return
      if ((audio?.currentTime ?? 0) > 3) {
        this.seek(0)
        return
      }
      if (this.index > 0) this.index--
      else if (this.repeat === 'all') this.index = this.queue.length - 1
      else {
        this.seek(0)
        return
      }
      this.savedPosition = 0
      await this.loadCurrent(true)
    },

    seek(time: number) {
      const el = this.ensureAudio()
      const t = Math.max(0, Math.min(time, this.duration || time))
      if (el.src) el.currentTime = t
      this.currentTime = t
      this.savedPosition = t
      this.pushMediaState(true)
    },

    seekBy(delta: number) {
      this.seek((audio?.currentTime ?? this.currentTime) + delta)
    },

    onEnded() {
      if (this.repeat === 'one') {
        this.seek(0)
        this.play()
        return
      }
      this.next(true)
    },

    onError(message?: string) {
      this.buffering = false
      this.isPlaying = false
      const code = audio?.error?.code
      const reasons: Record<number, string> = {
        1: '読み込みが中断されました',
        2: 'ネットワークエラー',
        3: 'デコードに失敗しました',
        4: 'この形式は再生できません',
      }
      this.error =
        message ?? (code ? reasons[code] : undefined) ?? '再生できませんでした'
      consecutiveErrors++
      // 連続エラーでなければ次の曲へ進む
      if (consecutiveErrors < 3 && this.index < this.queue.length - 1) {
        setTimeout(() => this.next(true), 1200)
      }
    },

    maybeScrobble(force = false) {
      const track = this.current
      if (!track || track.source !== 'subsonic' || scrobbled) return
      const half = this.duration > 0 && this.currentTime > this.duration / 2
      const fourMin = this.currentTime > 240
      if (force || half || fourMin) {
        scrobbled = true
        const settings = useSettingsStore()
        subsonicApi.scrobble(settings.subsonic, track.id, true)
      }
    },

    // ================= 速度・音量 =================
    applyRate() {
      const settings = useSettingsStore()
      const rate = normalizeRate(settings.playback.rate)
      if (!audio) return
      ;(audio as any).preservesPitch = settings.playback.preservesPitch
      ;(audio as any).webkitPreservesPitch = settings.playback.preservesPitch
      audio.defaultPlaybackRate = rate
      audio.playbackRate = rate
    },

    setRate(rate: number) {
      const settings = useSettingsStore()
      settings.playback.rate = normalizeRate(rate)
      this.applyRate()
    },

    stepRate(direction: 1 | -1) {
      const settings = useSettingsStore()
      this.setRate(settings.playback.rate + RATE_STEP * direction)
    },

    setPreservesPitch(value: boolean) {
      const settings = useSettingsStore()
      settings.playback.preservesPitch = value
      this.applyRate()
    },

    setVolume(v: number) {
      const settings = useSettingsStore()
      settings.playback.volume = Math.min(1, Math.max(0, v))
      if (audio) audio.volume = settings.playback.volume
    },

    // ================= 通知・ロック画面 =================
    async pushMediaState(force = false) {
      const track = this.current
      if (!track) return
      const now = Date.now()
      if (!force && now - lastMediaUpdate < 1000) return
      lastMediaUpdate = now
      const settings = useSettingsStore()
      let artworkBlob: Blob | undefined
      if (track.source === 'local' && track.coverId) {
        artworkBlob = (await getCover(track.coverId)) ?? undefined
      }
      await mediaControls.update({
        title: track.title,
        artist: track.artist,
        album: track.album,
        artworkUrl:
          track.source === 'subsonic' && track.coverId
            ? subsonicApi.coverArtUrl(settings.subsonic, track.coverId, 512)
            : undefined,
        artworkBlobUrl:
          track.source === 'local' ? this.coverUrl ?? undefined : undefined,
        artworkBlob,
        playing: !(audio?.paused ?? true),
        position: audio?.currentTime ?? 0,
        duration: this.duration,
        rate: normalizeRate(settings.playback.rate),
      })
    },
  },

  persist: {
    pick: ['queue', 'originalQueue', 'index', 'shuffle', 'repeat', 'savedPosition'],
  },
})
