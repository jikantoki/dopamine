import { defineStore } from 'pinia'
import {
  isConfigured,
  navidromeApi,
  subsonicApi,
  subsonicSongToPlayable,
  type SubsonicSong,
} from '@/lib/subsonic'
import type { PlayableTrack } from '@/lib/types'
import { useSettingsStore } from './settings'

/** パス付きの曲（フォルダ表示用） */
export type PathTrack = PlayableTrack & { path: string; trackNo?: number }

export interface FolderNode {
  /** "enoki/001_ときえのき" のようなフルパス（ルートは ""） */
  path: string
  name: string
  /** 直下のフォルダのパス */
  folders: string[]
  /** 直下の曲 */
  tracks: PathTrack[]
  /** 配下（サブフォルダ含む）の曲数 */
  total: number
  /** 代表カバー */
  coverId?: string
}

const collator = new Intl.Collator('ja', { numeric: true, sensitivity: 'base' })

const cfgKey = (c: { url: string; username: string; password: string }) =>
  `${c.url}\n${c.username}\n${c.password}`

export const useSubsonicLibraryStore = defineStore('subsonicLibrary', {
  state: () => ({
    tracks: [] as PathTrack[],
    loading: false,
    loaded: false,
    progress: 0,
    error: '',
    /** 実際のフォルダ構成が取れたか（false なら アーティスト/アルバム の疑似フォルダ） */
    realPaths: false,
    loadedFor: '',
  }),

  getters: {
    /** 全曲（曲名順） */
    byTitle(state): PathTrack[] {
      return [...state.tracks].sort(
        (a, b) =>
          collator.compare(a.title, b.title) ||
          collator.compare(a.artist, b.artist),
      )
    },

    /** パス → フォルダ */
    folderMap(state): Map<string, FolderNode> {
      const map = new Map<string, FolderNode>()
      const node = (path: string) => {
        let n = map.get(path)
        if (!n) {
          n = {
            path,
            name: path.split('/').pop() || '',
            folders: [],
            tracks: [],
            total: 0,
          }
          map.set(path, n)
        }
        return n
      }
      node('')
      for (const t of state.tracks) {
        const dirs = t.path.split('/').filter(Boolean).slice(0, -1)
        let parent = node('')
        parent.total++
        if (!parent.coverId && t.coverId) parent.coverId = t.coverId
        let current = ''
        for (const d of dirs) {
          current = current ? `${current}/${d}` : d
          const isNew = !map.has(current)
          const child = node(current)
          if (isNew) parent.folders.push(current)
          child.total++
          if (!child.coverId && t.coverId) child.coverId = t.coverId
          parent = child
        }
        parent.tracks.push(t)
      }
      for (const n of map.values()) {
        n.folders.sort((a, b) => collator.compare(a, b))
        // フォルダ内はファイル名順（エクスプローラーと同じ並び）
        n.tracks.sort((a, b) => collator.compare(a.path, b.path))
      }
      return map
    },
  },

  actions: {
    /** 設定が変わっていたら読み直す */
    async ensure() {
      const settings = useSettingsStore()
      if (!isConfigured(settings.subsonic)) return
      if (this.loaded && this.loadedFor === cfgKey(settings.subsonic)) return
      await this.load(true)
    },

    async load(force = false) {
      const settings = useSettingsStore()
      const cfg = settings.subsonic
      if (!isConfigured(cfg)) return
      if (this.loading) return
      if (this.loaded && !force) return
      this.loading = true
      this.error = ''
      this.progress = 0
      try {
        let songs: SubsonicSong[] = []
        let real = false
        // Navidrome なら独自 API で実際のファイルパスを取る
        const ping = await subsonicApi.ping(cfg).catch(() => null)
        if (ping?.type === 'navidrome') {
          try {
            songs = await navidromeApi.getAllSongs(cfg, (n) => (this.progress = n))
            real = true
          } catch (e) {
            console.warn('[subsonic] Navidrome API で取得できませんでした', e)
          }
        }
        if (!real) {
          songs = await subsonicApi.getAllSongs(cfg, (n) => (this.progress = n))
          // Navidrome 以外のサーバーは Subsonic API の path が実際のパス
          real = ping?.type !== 'navidrome'
        }
        this.tracks = songs.map((s) => ({
          ...subsonicSongToPlayable(s),
          path: (s.path ?? `${s.artist ?? ''}/${s.album ?? ''}/${s.title}`).replace(/^\/+/, ''),
          trackNo: s.track,
        }))
        this.realPaths = real
        this.loaded = true
        this.loadedFor = cfgKey(cfg)
      } catch (e: any) {
        this.error = e?.message ?? '曲一覧を取得できませんでした'
      } finally {
        this.loading = false
      }
    },

    folder(path: string): FolderNode | undefined {
      return this.folderMap.get(path)
    },

    /** フォルダ配下の全曲（サブフォルダ含む・パス順） */
    tracksUnder(path: string): PathTrack[] {
      const prefix = path ? `${path}/` : ''
      return this.tracks
        .filter((t) => !prefix || t.path.startsWith(prefix))
        .sort((a, b) => collator.compare(a.path, b.path))
    },

    clear() {
      this.tracks = []
      this.loaded = false
      this.loadedFor = ''
    },
  },
})
