import { defineStore } from 'pinia'
import {
  clearLibrary,
  deleteTracks,
  getAllTracks,
  getCover,
  updateTrackMeta,
} from '@/lib/localDb'
import { importFiles, type ImportProgress } from '@/lib/importer'
import {
  NativeLibrary,
  nativeFileUrl,
  useNativeLibrary,
  type NativeImportResult,
} from '@/lib/native'
import { localTrackToPlayable, type LocalTrackMeta } from '@/lib/types'
import { useSettingsStore } from './settings'

export interface FolderSummary {
  name: string
  count: number
  duration: number
  /** 代表カバー（フォルダ内で最初にカバーを持つ曲） */
  coverTrackId?: string
}

/** カバー画像の Object URL キャッシュ（IndexedDB から何度も読まないため） */
const coverUrlCache = new Map<string, string>()
const coverPending = new Map<string, Promise<string | null>>()

export const compareTracks = (
  sort: string,
): ((a: LocalTrackMeta, b: LocalTrackMeta) => number) => {
  const str = (a?: string, b?: string) =>
    (a ?? '').localeCompare(b ?? '', 'ja', { numeric: true })
  switch (sort) {
    case 'title':
      return (a, b) => str(a.title, b.title)
    case 'artist':
      return (a, b) =>
        str(a.artist, b.artist) ||
        str(a.album, b.album) ||
        (a.trackNo ?? 0) - (b.trackNo ?? 0)
    case 'addedAt':
      return (a, b) => b.addedAt - a.addedAt
    case 'fileName':
      return (a, b) => str(a.fileName, b.fileName)
    case 'trackNo':
    default:
      return (a, b) =>
        str(a.album, b.album) ||
        (a.discNo ?? 0) - (b.discNo ?? 0) ||
        (a.trackNo ?? 0) - (b.trackNo ?? 0) ||
        str(a.fileName, b.fileName)
  }
}

export const useLibraryStore = defineStore('library', {
  state: () => ({
    tracks: [] as LocalTrackMeta[],
    loaded: false,
    importing: false,
    importProgress: null as ImportProgress | null,
    /** Android: カバー画像の保存先 */
    nativeCoversDir: '',
  }),
  getters: {
    folders(state): FolderSummary[] {
      const map = new Map<string, FolderSummary>()
      for (const t of state.tracks) {
        let f = map.get(t.folder)
        if (!f) {
          f = { name: t.folder, count: 0, duration: 0 }
          map.set(t.folder, f)
        }
        f.count++
        f.duration += t.duration ?? 0
        if (!f.coverTrackId && t.hasCover) f.coverTrackId = t.id
      }
      return [...map.values()].sort((a, b) =>
        a.name.localeCompare(b.name, 'ja', { numeric: true }),
      )
    },
    totalSize(state) {
      return state.tracks.reduce((s, t) => s + t.size, 0)
    },
  },
  actions: {
    async load(force = false) {
      if (this.loaded && !force) return
      try {
        if (useNativeLibrary()) {
          const r = await NativeLibrary.list()
          this.nativeCoversDir = r.coversDir
          this.tracks = r.tracks
        } else {
          this.tracks = await getAllTracks()
        }
      } catch (e) {
        console.error('[library] 読み込み失敗', e)
        this.tracks = []
      }
      this.loaded = true
    },

    tracksInFolder(folder: string) {
      const settings = useSettingsStore()
      return this.tracks
        .filter((t) => t.folder === folder)
        .sort(compareTracks(settings.library.sort))
    },

    playableInFolder(folder: string) {
      return this.tracksInFolder(folder).map(localTrackToPlayable)
    },

    async import(files: File[], folder: string, keepStructure: boolean) {
      this.importing = true
      this.importProgress = { done: 0, total: 0, current: '', errors: [] }
      try {
        const result = await importFiles(files, folder, keepStructure, (p) => {
          this.importProgress = p
        })
        this.tracks.push(...result.imported)
        return result
      } finally {
        this.importing = false
      }
    },

    /**
     * Android: システムのファイル選択画面から取り込む（ファイルはコピーせず参照する）
     * @param mode files = ファイルを選んで folder の名前でまとめる / folder = フォルダ構成ごと
     */
    async importNative(mode: 'files' | 'folder', folder: string) {
      this.importing = true
      this.importProgress = { done: 0, total: 0, current: '', errors: [] }
      const handle = await NativeLibrary.addListener('importProgress', (p) => {
        this.importProgress = { ...p, errors: [] }
      })
      try {
        let result: NativeImportResult
        try {
          result =
            mode === 'folder'
              ? await NativeLibrary.pickFolder()
              : await NativeLibrary.pickFiles({ folder })
        } catch (e: any) {
          if (e?.code === 'CANCELED' || /cancel/i.test(e?.message ?? '')) {
            return null
          }
          throw e
        }
        this.tracks.push(...result.tracks)
        return {
          imported: result.tracks,
          skipped: result.skipped,
          duplicates: result.duplicates,
          errors: result.errors,
        }
      } finally {
        handle.remove()
        this.importing = false
      }
    },

    async remove(ids: string[]) {
      if (useNativeLibrary()) {
        await NativeLibrary.remove({ ids })
        const set = new Set(ids)
        this.tracks = this.tracks.filter((t) => !set.has(t.id))
        return
      }
      await deleteTracks(ids)
      const set = new Set(ids)
      this.tracks = this.tracks.filter((t) => !set.has(t.id))
      for (const id of ids) {
        const url = coverUrlCache.get(id)
        if (url) URL.revokeObjectURL(url)
        coverUrlCache.delete(id)
      }
    },

    async removeFolder(folder: string) {
      await this.remove(
        this.tracks.filter((t) => t.folder === folder).map((t) => t.id),
      )
    },

    async moveTracks(ids: string[], folder: string) {
      const name = folder.trim()
      if (!name) return
      const set = new Set(ids)
      const changed: LocalTrackMeta[] = []
      for (const t of this.tracks) {
        if (set.has(t.id)) {
          t.folder = name
          changed.push(t)
        }
      }
      if (useNativeLibrary()) {
        await NativeLibrary.update({
          tracks: changed.map((t) => ({ id: t.id, folder: t.folder })),
        })
        return
      }
      for (const t of changed) await updateTrackMeta({ ...t })
    },

    async renameFolder(from: string, to: string) {
      await this.moveTracks(
        this.tracks.filter((t) => t.folder === from).map((t) => t.id),
        to,
      )
    },

    /** 再生中に読み取れた正確な再生時間を保存 */
    async saveDuration(id: string, duration: number) {
      const t = this.tracks.find((x) => x.id === id)
      if (!t || !Number.isFinite(duration)) return
      if (t.duration && Math.abs(t.duration - duration) < 1) return
      t.duration = duration
      if (useNativeLibrary()) {
        await NativeLibrary.update({ tracks: [{ id, duration }] })
        return
      }
      await updateTrackMeta({ ...t })
    },

    async clearAll() {
      if (useNativeLibrary()) await NativeLibrary.clear()
      else await clearLibrary()
      this.tracks = []
      for (const url of coverUrlCache.values()) URL.revokeObjectURL(url)
      coverUrlCache.clear()
    },

    /** ローカル曲のカバー画像 URL（無ければ null） */
    async coverUrl(id: string): Promise<string | null> {
      if (useNativeLibrary()) {
        if (!this.nativeCoversDir) await this.load()
        return this.nativeCoversDir
          ? nativeFileUrl(`${this.nativeCoversDir}/${id}.jpg`)
          : null
      }
      const cached = coverUrlCache.get(id)
      if (cached) return cached
      let pending = coverPending.get(id)
      if (!pending) {
        pending = getCover(id)
          .then((blob) => {
            if (!blob) return null
            const url = URL.createObjectURL(blob)
            coverUrlCache.set(id, url)
            return url
          })
          .catch(() => null)
          .finally(() => coverPending.delete(id))
        coverPending.set(id, pending)
      }
      return pending
    },
  },
})
