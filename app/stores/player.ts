import { defineStore } from 'pinia'
import { watch } from 'vue'
import { getTrackFile } from '@/lib/localDb'
import { mediaControls, type MediaAction } from '@/lib/mediaControls'
import { NativePlayer, useNativeEngine } from '@/lib/native'
import { subsonicApi } from '@/lib/subsonic'
import { webEqualizer } from '@/lib/webEqualizer'
import type { PlayableTrack } from '@/lib/types'
import { useLibraryStore } from './library'
import { useSettingsStore } from './settings'
import { useUiStore } from './ui'

export const RATE_MIN = 0.5
export const RATE_MAX = 4
export const RATE_STEP = 0.05

/** 0.05 刻みに丸めて範囲内に収める */
export const normalizeRate = (rate: number) => {
  const r = Math.round(rate / RATE_STEP) * RATE_STEP
  return Math.min(RATE_MAX, Math.max(RATE_MIN, Number(r.toFixed(2))))
}

export type RepeatMode = 'off' | 'all' | 'one'

const STORAGE_KEY = 'player'

/** ストアの外に置く（リアクティブにしない）再生エンジン */
let audio: HTMLAudioElement | null = null
let currentObjectUrl: string | null = null
let loadToken = 0
let consecutiveErrors = 0
let lastMediaUpdate = 0
let lastPositionSave = 0
let scrobbled = false
let mediaInitialized = false
/** Web: イコライザ（CORS）で読み込みに失敗したら、イコライザなしで 1 回だけ読み直す */
let corsFallbackToken = -1

// ---- Android ネイティブ再生エンジン ----
const native = () => useNativeEngine()
let nativeInitialized = false
/** ネイティブ側にキューを渡したことがあるか（起動直後の空キュー通知で復元分を消さないため） */
let nativeLoaded = false
let lastNativeKey: string | null = null
let lastNativeSave = 0

/** Pinia の Proxy を外してネイティブへ渡せる形にする */
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v))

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
    /** Android: ネイティブ側の「次へ／前へ」可否 */
    nativeHasNext: false,
    nativeHasPrev: false,
    nowPlayingOpen: false,
    queueOpen: false,
    speedOpen: false,
    /** 再生速度シートで開いているタブ */
    speedTab: 'speed' as 'speed' | 'eq',
    /** Web: CORS 非対応でイコライザを使えなかった Subsonic サーバー */
    eqBlockedServers: [] as string[],
  }),

  getters: {
    current(state): PlayableTrack | null {
      return state.queue[state.index] ?? null
    },
    hasNext(state): boolean {
      if (native() && nativeLoaded) return state.nativeHasNext
      return state.index < state.queue.length - 1 || state.repeat === 'all'
    },
    hasPrev(state): boolean {
      if (native() && nativeLoaded) return state.nativeHasPrev
      return state.index > 0 || state.repeat === 'all'
    },
  },

  actions: {
    // ================= 保存・復元 =================
    /**
     * 前回のキューを復元する
     * （再生位置は頻繁に変わるので、自動永続化ではなく間引いて保存する）
     */
    restore() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY)
        if (!raw) return
        const d = JSON.parse(raw)
        this.$patch({
          queue: Array.isArray(d.queue) ? d.queue : [],
          originalQueue: Array.isArray(d.originalQueue) ? d.originalQueue : null,
          index: typeof d.index === 'number' ? d.index : -1,
          shuffle: !!d.shuffle,
          repeat: d.repeat === 'all' || d.repeat === 'one' ? d.repeat : 'off',
          savedPosition: Number(d.savedPosition) || 0,
        })
      } catch {
        // 壊れていたら無視
      }
    },

    startPersist() {
      let timer: ReturnType<typeof setTimeout> | null = null
      const save = () => {
        if (timer) clearTimeout(timer)
        timer = setTimeout(() => {
          try {
            localStorage.setItem(
              STORAGE_KEY,
              JSON.stringify({
                queue: this.queue,
                originalQueue: this.originalQueue,
                index: this.index,
                shuffle: this.shuffle,
                repeat: this.repeat,
                savedPosition: this.savedPosition,
              }),
            )
          } catch {
            // 容量オーバーなどは無視
          }
        }, 800)
      }
      watch(
        () => ({
          queue: this.queue,
          originalQueue: this.originalQueue,
          index: this.index,
          shuffle: this.shuffle,
          repeat: this.repeat,
          savedPosition: this.savedPosition,
        }),
        save,
        { deep: true },
      )
      window.addEventListener('pagehide', () => {
        if (timer) {
          clearTimeout(timer)
          timer = null
        }
        try {
          localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({
              queue: this.queue,
              originalQueue: this.originalQueue,
              index: this.index,
              shuffle: this.shuffle,
              repeat: this.repeat,
              savedPosition: this.savedPosition,
            }),
          )
        } catch {
          // ignore
        }
      })
    },

    // ================= 初期化 =================
    /** Android: ネイティブ再生エンジンと接続する（アプリ起動時に 1 回） */
    async initNative() {
      if (nativeInitialized || !native()) return
      nativeInitialized = true
      const settings = useSettingsStore()

      await NativePlayer.addListener('state', (st) => {
        this.isPlaying = st.playing
        this.buffering = st.buffering && st.playWhenReady
        if (st.count > 0) {
          nativeLoaded = true
          this.index = st.index
          this.currentTime = st.position
          if (st.duration > 0) this.duration = st.duration
          const now = Date.now()
          if (now - lastNativeSave > 5000) {
            lastNativeSave = now
            this.savedPosition = st.position
          }
        }
        this.shuffle = st.shuffle
        this.repeat = st.repeat
        this.nativeHasNext = st.hasNext
        this.nativeHasPrev = st.hasPrev
        if (st.key !== lastNativeKey) {
          const changed = lastNativeKey !== null && st.key !== null
          lastNativeKey = st.key
          scrobbled = false
          this.error = ''
          if (changed && settings.playback.resetRateOnTrackChange) {
            this.setRate(1)
          }
          const t = this.current
          if (t && t.key === st.key) {
            this.updateCover(t)
            if (t.source === 'subsonic') {
              subsonicApi.scrobble(settings.serverConfig(t.serverId), t.id, false)
            }
          }
        }
        this.maybeScrobble(st.ended)
      })

      await NativePlayer.addListener('queue', (q) => {
        if (q.tracks.length === 0 && !nativeLoaded) return
        const same =
          q.tracks.length === this.queue.length &&
          q.tracks.every((t, i) => t.key === this.queue[i]?.key)
        if (!same) {
          this.queue = q.tracks
          this.originalQueue = null
        }
        this.index = q.index
        if (q.tracks.length > 0) nativeLoaded = true
        const t = this.current
        if (t) this.updateCover(t)
      })

      await NativePlayer.addListener('error', (e) => {
        this.error = e.message
      })

      // Android Auto などアプリ画面が無いときにも Subsonic を使えるよう設定を渡す
      watch(
        () => ({
          servers: plain(settings.subsonicServers),
          activeId: settings.activeServerId,
        }),
        (v) => {
          NativePlayer.setSubsonicServers(v).catch(() => {})
        },
        { immediate: true, deep: true },
      )
      this.applyRate()

      // アプリを閉じている間もネイティブ側で再生していた場合はそちらを正とする
      try {
        const st = await NativePlayer.getState()
        if (st.connected && st.tracks && st.tracks.length > 0) {
          nativeLoaded = true
          this.queue = st.tracks
          this.index = st.index ?? 0
          this.isPlaying = !!st.playing
          this.currentTime = st.position ?? 0
          this.duration = st.duration ?? 0
          if (this.current) this.updateCover(this.current)
        }
      } catch {
        // 接続前でも queue イベントで同期される
      }
    },

    /** Android: 現在のキューをネイティブへ送る */
    syncNative(
      opts: { play?: boolean; keepCurrent?: boolean; position?: number } = {},
    ) {
      nativeLoaded = true
      if (this.queue.length === 0) {
        NativePlayer.stop().catch(() => {})
        return
      }
      NativePlayer.setQueue({
        tracks: plain(this.queue),
        index: Math.max(0, this.index),
        position: opts.position ?? 0,
        play: opts.play ?? this.isPlaying,
        keepCurrent: opts.keepCurrent ?? false,
      }).catch((e) => {
        this.error = e?.message ?? '再生できませんでした'
      })
    },

    ensureAudio(): HTMLAudioElement {
      if (audio) return audio
      const settings = useSettingsStore()
      const el = new Audio()
      audio = el
      audio.preload = 'auto'
      audio.volume = settings.playback.volume
      ;(audio as any).preservesPitch = settings.playback.preservesPitch

      el.addEventListener('play', () => {
        if (audio !== el) return
        this.isPlaying = true
        this.pushMediaState(true)
      })
      el.addEventListener('playing', () => {
        if (audio !== el) return
        this.buffering = false
        consecutiveErrors = 0
      })
      el.addEventListener('pause', () => {
        if (audio !== el) return
        this.isPlaying = false
        this.savedPosition = audio?.currentTime ?? 0
        this.pushMediaState(true)
      })
      el.addEventListener('waiting', () => {
        if (audio !== el) return
        this.buffering = true
      })
      el.addEventListener('loadedmetadata', () => {
        if (audio !== el) return
        const d = audio?.duration ?? 0
        this.duration = Number.isFinite(d) ? d : this.current?.duration ?? 0
        if (this.current?.source === 'local' && Number.isFinite(d)) {
          useLibraryStore().saveDuration(this.current.id, d)
        }
        this.applyRate()
        this.pushMediaState(true)
      })
      el.addEventListener('durationchange', () => {
        if (audio !== el) return
        const d = audio?.duration ?? 0
        if (Number.isFinite(d) && d > 0) this.duration = d
      })
      el.addEventListener('timeupdate', () => {
        if (audio !== el) return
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
      el.addEventListener('ratechange', () => {
        if (audio !== el) return
        this.pushMediaState(true)
      })
      el.addEventListener('ended', () => {
        if (audio !== el) return
        this.maybeScrobble(true)
        this.onEnded()
      })
      el.addEventListener('error', () => {
        if (audio !== el) return
        if (!el.src) return
        // イコライザ用に CORS ありで読み込んで失敗した Subsonic の曲は、イコライザなしで読み直す
        const t = this.current
        if (
          webEqualizer.isAttached(el) &&
          t?.source === 'subsonic' &&
          corsFallbackToken !== loadToken
        ) {
          corsFallbackToken = loadToken
          console.warn('[eq] CORS で読み込めないため、イコライザなしで再生します')
          if (!this.eqBlockedServers.includes(t.serverId ?? '')) {
            this.eqBlockedServers.push(t.serverId ?? '')
          }
          useUiStore().notify('このサーバーは Web 版のイコライザに対応していないため、イコライザなしで再生します')
          this.loadCurrent(true, this.currentTime, true)
          return
        }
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
      if (native()) {
        // シャッフル順はネイティブ側（今の曲 → 残りをランダム）で作る
        this.queue = list
        this.originalQueue = null
        this.index = startIndex
        this.savedPosition = 0
        if (opts.shuffle !== undefined && opts.shuffle !== this.shuffle) {
          this.shuffle = opts.shuffle
          await NativePlayer.setShuffle({ enabled: opts.shuffle })
        }
        this.updateCover(list[startIndex]!)
        this.syncNative({ play: true })
        return
      }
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
      if (native() && nativeLoaded) {
        await NativePlayer.skipTo({ index })
        return
      }
      await this.loadCurrent(true)
    },

    playNext(tracks: PlayableTrack[]) {
      if (this.queue.length === 0) {
        this.playList(tracks)
        return
      }
      this.queue.splice(this.index + 1, 0, ...tracks)
      this.originalQueue?.push(...tracks)
      if (native()) this.syncNative({ keepCurrent: true })
    },

    addToQueue(tracks: PlayableTrack[]) {
      if (this.queue.length === 0) {
        this.playList(tracks)
        return
      }
      this.queue.push(...tracks)
      this.originalQueue?.push(...tracks)
      if (native()) this.syncNative({ keepCurrent: true })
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
        if (native()) this.syncNative({ keepCurrent: true })
      } else if (i === this.index) {
        if (this.queue.length === 0) {
          this.stop()
          return
        }
        if (this.index >= this.queue.length) this.index = 0
        this.loadCurrent(this.isPlaying)
      } else if (native()) {
        this.syncNative({ keepCurrent: true })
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
        if (native()) this.syncNative({ keepCurrent: true })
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
      if (native()) this.syncNative({ keepCurrent: true })
    },

    clearQueue() {
      this.queue = []
      this.originalQueue = null
      this.index = -1
      this.savedPosition = 0
      this.stop()
    },

    toggleShuffle() {
      if (native()) {
        this.shuffle = !this.shuffle
        NativePlayer.setShuffle({ enabled: this.shuffle }).catch(() => {})
        return
      }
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
      if (native()) NativePlayer.setRepeat({ mode: this.repeat }).catch(() => {})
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
      return subsonicApi.streamUrl(settings.serverConfig(track.serverId), track.id)
    },

    /**
     * @param reload 同じ曲を読み直すだけ（イコライザの切り替えなど）。速度リセットや再生通知をしない
     */
    async loadCurrent(autoplay: boolean, startAt = 0, reload = false) {
      if (native()) {
        const t = this.current
        if (t) this.updateCover(t)
        this.error = ''
        this.syncNative({ play: autoplay, position: startAt })
        return
      }
      const track = this.current
      let el = this.ensureAudio()
      const token = ++loadToken
      if (!track) {
        el.pause()
        el.removeAttribute('src')
        return
      }
      const settings = useSettingsStore()
      if (settings.playback.resetRateOnTrackChange && !reload) {
        settings.playback.rate = 1
      }
      el = this.prepareWebEq(el, track)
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
          webEqualizer.resume()
          await el.play()
        } else {
          el.load()
          this.buffering = false
        }
        if (track.source === 'subsonic' && !reload) {
          subsonicApi.scrobble(settings.serverConfig(track.serverId), track.id, false)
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

    // ================= イコライザ =================
    /** Web: この曲をイコライザに通せるか */
    webEqWanted(track: PlayableTrack | null) {
      const settings = useSettingsStore()
      if (!settings.equalizer.enabled || !webEqualizer.supported()) return false
      if (track?.source === 'subsonic' && this.eqBlockedServers.includes(track.serverId ?? '')) {
        return false
      }
      return true
    },

    /**
     * Web: 曲を読み込む前に、イコライザへのつなぎ方を決める
     * - 使うのにつながっていない → つなぐ（以降は CORS ありで読み込む）
     * - 使えない曲なのにつながっている → <audio> を作り直す（つないだ要素は外せないため）
     */
    prepareWebEq(el: HTMLAudioElement, track: PlayableTrack): HTMLAudioElement {
      const want = this.webEqWanted(track)
      const attached = webEqualizer.isAttached(el)
      if (want && !attached) {
        el.crossOrigin = 'anonymous'
        if (webEqualizer.attach(el)) webEqualizer.apply(useSettingsStore().equalizer)
        return el
      }
      if (!want && attached && track.source === 'subsonic') {
        return this.recreateAudio()
      }
      return el
    },

    /** Web: <audio> を作り直す（イコライザから外す） */
    recreateAudio(): HTMLAudioElement {
      const old = audio
      audio = null
      if (old) {
        old.pause()
        old.removeAttribute('src')
        old.load()
      }
      webEqualizer.close()
      return this.ensureAudio()
    },

    /** イコライザの設定を再生エンジンへ反映する */
    applyEqualizer() {
      const eq = useSettingsStore().equalizer
      if (native()) {
        NativePlayer.setEqualizer({
          enabled: eq.enabled,
          preamp: eq.preamp,
          gains: [...eq.gains],
        }).catch(() => {})
        return
      }
      const el = audio
      if (!el) return
      if (webEqualizer.isAttached(el)) {
        webEqualizer.apply(eq)
        webEqualizer.resume()
        return
      }
      const track = this.current
      if (!this.webEqWanted(track)) return
      // 再生中の曲を後からつなぐ。Subsonic の曲は CORS ありで読み直す
      const reload = !!el.src && track?.source === 'subsonic'
      const wasPlaying = !el.paused
      const pos = el.currentTime
      el.crossOrigin = 'anonymous'
      if (!webEqualizer.attach(el)) return
      webEqualizer.apply(eq)
      webEqualizer.resume()
      if (reload) this.loadCurrent(wasPlaying, pos, true)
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
          settings.serverConfig(track.serverId),
          track.coverId,
          512,
        )
      }
    },

    async play() {
      if (!this.current) return
      if (native()) {
        if (!nativeLoaded) this.syncNative({ play: true, position: this.savedPosition })
        else await NativePlayer.play()
        return
      }
      const el = this.ensureAudio()
      webEqualizer.resume()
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
      if (native()) {
        NativePlayer.pause().catch(() => {})
        return
      }
      audio?.pause()
    },

    toggle() {
      if (this.isPlaying) this.pause()
      else this.play()
    },

    stop() {
      if (native()) {
        NativePlayer.stop().catch(() => {})
        nativeLoaded = false
        this.isPlaying = false
        this.buffering = false
        this.currentTime = 0
        if (this.queue.length === 0) this.coverUrl = null
        return
      }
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
      if (native() && nativeLoaded) {
        await NativePlayer.next()
        return
      }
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
      if (native() && nativeLoaded) {
        await NativePlayer.previous()
        return
      }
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
      if (native()) {
        const t = Math.max(0, Math.min(time, this.duration || time))
        this.currentTime = t
        this.savedPosition = t
        if (nativeLoaded) NativePlayer.seekTo({ position: t }).catch(() => {})
        return
      }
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
        subsonicApi.scrobble(settings.serverConfig(track.serverId), track.id, true)
      }
    },

    // ================= 速度・音量 =================
    applyRate() {
      const settings = useSettingsStore()
      const rate = normalizeRate(settings.playback.rate)
      if (native()) {
        NativePlayer.setRate({
          rate,
          preservesPitch: settings.playback.preservesPitch,
        }).catch(() => {})
        return
      }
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
      // Android はネイティブ側（Media3）が通知・ロック画面を管理する
      if (native()) return
      const track = this.current
      if (!track) return
      const now = Date.now()
      if (!force && now - lastMediaUpdate < 1000) return
      lastMediaUpdate = now
      const settings = useSettingsStore()
      await mediaControls.update({
        title: track.title,
        artist: track.artist,
        album: track.album,
        artworkUrl:
          track.source === 'subsonic' && track.coverId
            ? subsonicApi.coverArtUrl(settings.serverConfig(track.serverId), track.coverId, 512)
            : undefined,
        artworkBlobUrl:
          track.source === 'local' ? this.coverUrl ?? undefined : undefined,
        playing: !(audio?.paused ?? true),
        position: audio?.currentTime ?? 0,
        duration: this.duration,
        rate: normalizeRate(settings.playback.rate),
      })
    },
  },

})
