/**
 * ローカル音声ファイルの取り込み
 * - music-metadata で ID3 / Vorbis コメント / MP4 タグなどを読む
 * - カバー画像は縮小して保存（メモリ節約）
 */
import { parseBlob } from 'music-metadata'
import { decodeText } from './lyrics'
import { putTrack } from './localDb'
import type { LocalTrackMeta } from './types'

export const AUDIO_EXTENSIONS = [
  'mp3',
  'm4a',
  'aac',
  'flac',
  'ogg',
  'oga',
  'opus',
  'wav',
  'webm',
  'weba',
  'mp4',
  'caf',
  'aif',
  'aiff',
]

/** ファイル選択ダイアログ用の accept 属性 */
export const AUDIO_ACCEPT = [
  'audio/*',
  ...AUDIO_EXTENSIONS.map((e) => `.${e}`),
  // 同じ名前の歌詞ファイルも一緒に選べるように
  '.lrc',
].join(',')

const isLrcFile = (file: File) => /\.lrc$/i.test(file.name)

/** 拡張子を除いた相対パス（小文字）。同じ名前の .lrc を探すのに使う */
const baseKey = (file: File) => {
  const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name
  return rel.replace(/\.[^./]+$/, '').toLowerCase()
}

export const DEFAULT_FOLDER = '未分類'

export const isAudioFile = (file: File) => {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (AUDIO_EXTENSIONS.includes(ext)) return true
  return file.type.startsWith('audio/')
}

const newId = () => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

const stripExtension = (name: string) => name.replace(/\.[^.]+$/, '')

/** webkitRelativePath からフォルダ部分を取り出す（"A/B/song.mp3" → "A/B"） */
export const folderFromRelativePath = (file: File) => {
  const rel = (file as File & { webkitRelativePath?: string })
    .webkitRelativePath
  if (!rel || !rel.includes('/')) return null
  return rel.slice(0, rel.lastIndexOf('/'))
}

/** カバー画像を最大 size px の JPEG に縮小 */
const makeThumbnail = async (
  data: Uint8Array,
  mime: string,
  size = 400,
): Promise<Blob | null> => {
  try {
    const source = new Blob([data as BlobPart], { type: mime || 'image/jpeg' })
    const bitmap = await createImageBitmap(source)
    const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height))
    const w = Math.max(1, Math.round(bitmap.width * scale))
    const h = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return source
    ctx.drawImage(bitmap, 0, 0, w, h)
    bitmap.close()
    return await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b ?? source), 'image/jpeg', 0.85),
    )
  } catch {
    return null
  }
}

/** 1ファイル分のタグを読み取る（失敗してもファイル名だけで登録できるようにする） */
export const readTags = async (file: File) => {
  const base = {
    title: '',
    artist: '',
    album: '',
    albumArtist: '',
    trackNo: undefined as number | undefined,
    discNo: undefined as number | undefined,
    year: undefined as number | undefined,
    genre: undefined as string | undefined,
    duration: undefined as number | undefined,
    cover: null as Blob | null,
  }
  try {
    const meta = await parseBlob(file, { duration: false })
    const c = meta.common
    base.title = c.title ?? ''
    base.artist = c.artist ?? c.artists?.join(', ') ?? ''
    base.album = c.album ?? ''
    base.albumArtist = c.albumartist ?? ''
    base.trackNo = c.track?.no ?? undefined
    base.discNo = c.disk?.no ?? undefined
    base.year = c.year ?? undefined
    base.genre = c.genre?.[0]
    base.duration = meta.format.duration
    const pic = c.picture?.[0]
    if (pic) {
      base.cover = await makeThumbnail(pic.data, pic.format)
    }
  } catch (e) {
    console.warn('[import] タグの読み取りに失敗:', file.name, e)
  }
  return base
}

export interface ImportProgress {
  done: number
  total: number
  current: string
  errors: string[]
}

/**
 * ファイル群をライブラリに取り込む
 * @param files 選択されたファイル
 * @param fallbackFolder フォルダ構造が無い場合に使うフォルダ名
 * @param keepStructure フォルダ選択で取り込んだときに相対パスをフォルダ名として使うか
 */
export const importFiles = async (
  files: File[],
  fallbackFolder: string,
  keepStructure: boolean,
  onProgress?: (p: ImportProgress) => void,
) => {
  const audioFiles = files.filter(isAudioFile)
  const progress: ImportProgress = {
    done: 0,
    total: audioFiles.length,
    current: '',
    errors: [],
  }
  const imported: LocalTrackMeta[] = []
  const folderName = fallbackFolder.trim() || DEFAULT_FOLDER
  const lrcFiles = new Map(files.filter(isLrcFile).map((f) => [baseKey(f), f]))

  for (const file of audioFiles) {
    progress.current = file.name
    onProgress?.({ ...progress })
    try {
      const tags = await readTags(file)
      const folder =
        (keepStructure ? folderFromRelativePath(file) : null) ?? folderName
      const meta: LocalTrackMeta = {
        id: newId(),
        folder,
        fileName: file.name,
        title: tags.title || stripExtension(file.name),
        artist: tags.artist,
        album: tags.album,
        albumArtist: tags.albumArtist,
        trackNo: tags.trackNo,
        discNo: tags.discNo,
        year: tags.year,
        genre: tags.genre,
        duration: tags.duration,
        mime: file.type || 'audio/mpeg',
        size: file.size,
        hasCover: !!tags.cover,
        addedAt: Date.now(),
      }
      const lrc = lrcFiles.get(baseKey(file))
      if (lrc) {
        try {
          meta.lrc = decodeText(await lrc.arrayBuffer())
        } catch (e) {
          console.warn('[import] 歌詞ファイルを読めませんでした:', lrc.name, e)
        }
      }
      await putTrack(meta, file, tags.cover)
      imported.push(meta)
    } catch (e) {
      console.error('[import] 取り込み失敗:', file.name, e)
      progress.errors.push(file.name)
    }
    progress.done++
    onProgress?.({ ...progress })
  }

  return {
    imported,
    skipped: files.length - audioFiles.length - lrcFiles.size,
    errors: progress.errors,
  }
}
