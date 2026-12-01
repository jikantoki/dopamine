/**
 * 楽曲詳細ページ用の情報（ファイル情報と歌詞）を集める
 *
 * - ローカル（Web）: IndexedDB に保存したファイルを music-metadata で読む
 * - ローカル（Android）: content:// の URI を WebView から読み、music-metadata で先頭だけ読む
 * - Subsonic: getSong と歌詞 API
 */
import { Capacitor } from '@capacitor/core'
import { parseBlob, parseWebStream, type IAudioMetadata } from 'music-metadata'
import { getTrackFile } from './localDb'
import {
  decodeText,
  lyricsFromSubsonic,
  lyricsFromTags,
  parseLyricsText,
  type Lyrics,
} from './lyrics'
import { subsonicApi, type SubsonicConfig, type SubsonicSongDetail } from './subsonic'
import type { LocalTrackMeta } from './types'

export interface DetailRow {
  label: string
  value: string
  /** パスなど、等幅で折り返して表示する */
  mono?: boolean
}

export interface DetailGroup {
  title: string
  rows: DetailRow[]
}

export interface TrackDetailResult {
  groups: DetailGroup[]
  lyrics: Lyrics[]
  /** 取得できなかった部分の説明 */
  warnings: string[]
}

// ================= 表示用の整形 =================

export const formatBytes = (n?: number) => {
  if (!n || n <= 0) return ''
  const units = ['B', 'KB', 'MB', 'GB']
  let v = n
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(i === 0 ? 0 : v < 10 ? 2 : 1)} ${units[i]}`
}

const formatTime = (sec?: number) => {
  if (!sec || !Number.isFinite(sec)) return ''
  const s = Math.round(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  return h
    ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
    : `${m}:${String(r).padStart(2, '0')}`
}

const formatDate = (v?: string | number) => {
  if (!v) return ''
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const formatHz = (hz?: number) =>
  hz ? (hz % 1000 === 0 ? `${hz / 1000} kHz` : `${(hz / 1000).toFixed(1)} kHz`) : ''

const formatKbps = (bps?: number) => (bps ? `${Math.round(bps / 1000)} kbps` : '')

const formatChannels = (n?: number) =>
  !n ? '' : n === 1 ? 'モノラル' : n === 2 ? 'ステレオ' : `${n} ch`

const formatDb = (v?: number) =>
  v === undefined || v === null || !Number.isFinite(v) ? '' : `${v > 0 ? '+' : ''}${v.toFixed(2)} dB`

const num = (n?: number | null, total?: number | null) =>
  n ? (total ? `${n} / ${total}` : `${n}`) : ''

/** 空の行を落とす */
const rows = (list: (DetailRow | false | undefined)[]): DetailRow[] =>
  list.filter((r): r is DetailRow => !!r && !!r.value && r.value.trim() !== '')

const row = (label: string, value?: string | number | null, mono = false): DetailRow | false =>
  value === undefined || value === null || value === '' ? false : { label, value: String(value), mono }

// ================= ローカル =================

/** Android: content:// の URI を WebView から読めるか */
const contentUrl = (uri: string) => Capacitor.convertFileSrc(uri)

/** Android: 音声ファイルの先頭からタグと形式を読む（必要なところまでしか読み込まない） */
const parseNativeFile = async (t: LocalTrackMeta): Promise<IAudioMetadata> => {
  const ctrl = new AbortController()
  try {
    const res = await fetch(contentUrl(t.uri!), { signal: ctrl.signal })
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
    return await parseWebStream(
      res.body,
      { mimeType: t.mime, size: t.size || undefined, path: t.fileName },
      { skipCovers: true, skipPostHeaders: true, duration: false },
    )
  } finally {
    ctrl.abort()
  }
}

const readNativeText = async (uri: string) => {
  const res = await fetch(contentUrl(uri))
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return decodeText(await res.arrayBuffer())
}

/** 拡張子とコーデック（同じなら拡張子だけ）。例: MP3（MPEG 1 Layer 3）、M4A（AAC） */
const formatLabel = (ext: string, meta?: IAudioMetadata) => {
  const codec = meta?.format.codec ?? ''
  if (!codec || codec.toUpperCase() === ext) return ext || codec
  return ext ? `${ext}（${codec}）` : codec
}

export const loadLocalDetails = async (
  t: LocalTrackMeta,
  playingDuration?: number,
): Promise<TrackDetailResult> => {
  const warnings: string[] = []
  let meta: IAudioMetadata | undefined
  try {
    if (t.uri) {
      meta = await parseNativeFile(t)
    } else {
      const blob = await getTrackFile(t.id)
      if (!blob) throw new Error('ファイルが見つかりません')
      meta = await parseBlob(blob, { skipCovers: true, duration: !t.duration })
    }
  } catch (e) {
    console.warn('[detail] ファイルを読めませんでした', e)
    warnings.push('ファイルを読み取れなかったため、一部の情報を表示できません')
  }
  const c = meta?.common
  const f = meta?.format

  // ---- 歌詞（ファイル内 → 同じ名前の .lrc） ----
  const lyrics: Lyrics[] = lyricsFromTags(c?.lyrics as any)
  if (t.lrc) {
    const l = parseLyricsText(t.lrc, '.lrc ファイル')
    if (l) lyrics.push(l)
  } else if (t.lrcUri) {
    try {
      const l = parseLyricsText(await readNativeText(t.lrcUri), '.lrc ファイル')
      if (l) lyrics.push(l)
    } catch (e) {
      console.warn('[detail] .lrc を読めませんでした', e)
      warnings.push('.lrc ファイルを読み取れませんでした')
    }
  }

  const duration = t.duration ?? f?.duration ?? playingDuration
  const bitrate =
    f?.bitrate ?? (t.size && duration ? (t.size * 8) / duration : undefined)
  const ext = t.fileName.includes('.') ? t.fileName.split('.').pop()!.toUpperCase() : ''

  const groups: DetailGroup[] = [
    {
      title: '曲の情報',
      rows: rows([
        row('タイトル', c?.title || t.title),
        row('アーティスト', c?.artist || t.artist),
        row('アルバム', c?.album || t.album),
        row('アルバムアーティスト', c?.albumartist || t.albumArtist),
        row('作曲', c?.composer?.join(', ')),
        row('作詞', c?.lyricist?.join(', ')),
        row('トラック', num(c?.track?.no ?? t.trackNo, c?.track?.of)),
        row('ディスク', num(c?.disk?.no ?? t.discNo, c?.disk?.of)),
        row('年', c?.year ?? t.year),
        row('ジャンル', c?.genre?.join(', ') || t.genre),
        row('BPM', c?.bpm ? Math.round(c.bpm) : undefined),
        row('コメント', c?.comment?.map((x: any) => (typeof x === 'string' ? x : x.text)).filter(Boolean).join('\n')),
      ]),
    },
    {
      title: 'ファイル',
      rows: rows([
        row('形式', formatLabel(ext, meta)),
        row('音質', f?.lossless === undefined ? '' : f.lossless ? 'ロスレス' : '非可逆圧縮'),
        row('ビットレート', formatKbps(bitrate) + (f?.bitrate ? '' : bitrate ? '（平均）' : '')),
        row('サンプリング周波数', formatHz(f?.sampleRate)),
        row('ビット深度', f?.bitsPerSample ? `${f.bitsPerSample} bit` : ''),
        row('チャンネル', formatChannels(f?.numberOfChannels)),
        row('長さ', formatTime(duration)),
        row('サイズ', formatBytes(t.size)),
        row('ファイル名', t.fileName, true),
        row('MIME タイプ', t.mime, true),
        row('タグ', meta?.format.tagTypes?.join(', ')),
        row('ReplayGain（トラック）', formatDb(c?.replaygain_track_gain?.dB)),
        row('ReplayGain（アルバム）', formatDb(c?.replaygain_album_gain?.dB)),
      ]),
    },
    {
      title: 'ライブラリ',
      rows: rows([
        row('取得元', t.uri ? 'この端末（元のファイルを参照）' : 'このブラウザ（取り込んだファイル）'),
        row('フォルダ', t.folder),
        row('場所', t.uri ? decodeContentUri(t.uri) : '', true),
        row('追加日', formatDate(t.addedAt)),
      ]),
    },
  ]
  return { groups, lyrics, warnings }
}

/** content://…/tree/primary%3AMusic/document/primary%3AMusic%2Fa.mp3 → primary:Music/a.mp3 */
const decodeContentUri = (uri: string) => {
  try {
    const doc = uri.split('/document/').pop() ?? uri
    return decodeURIComponent(doc)
  } catch {
    return uri
  }
}

// ================= Subsonic =================

export const loadSubsonicDetails = async (
  cfg: SubsonicConfig,
  id: string,
  serverName: string,
  fallback: { title: string; artist: string },
): Promise<TrackDetailResult & { song: SubsonicSongDetail | null }> => {
  const warnings: string[] = []
  let song: SubsonicSongDetail | null = null
  try {
    song = await subsonicApi.getSong(cfg, id)
  } catch (e: any) {
    warnings.push(`曲の情報を取得できませんでした: ${e?.message ?? e}`)
  }

  // ---- 歌詞（OpenSubsonic → 旧来の API） ----
  let lyrics: Lyrics[] = []
  try {
    lyrics = lyricsFromSubsonic(await subsonicApi.getLyricsBySongId(cfg, id))
  } catch {
    // 対応していないサーバー
  }
  if (!lyrics.length) {
    try {
      const text = await subsonicApi.getLyrics(
        cfg,
        song?.artist ?? fallback.artist,
        song?.title ?? fallback.title,
      )
      const l = parseLyricsText(text, 'サーバーの歌詞')
      if (l) lyrics.push(l)
    } catch {
      // 歌詞なし
    }
  }

  const s = song
  const ext = s?.suffix?.toUpperCase() ?? ''
  const groups: DetailGroup[] = [
    {
      title: '曲の情報',
      rows: rows([
        row('タイトル', s?.title ?? fallback.title),
        row('アーティスト', s?.artist ?? fallback.artist),
        row('アルバム', s?.album),
        row('アルバムアーティスト', s?.displayAlbumArtist ?? s?.albumArtists?.map((a) => a.name).join(', ')),
        row('作曲', s?.displayComposer),
        row('トラック', num(s?.track)),
        row('ディスク', num(s?.discNumber)),
        row('年', s?.year || undefined),
        row('ジャンル', s?.genres?.length ? s.genres.map((g) => g.name).join(', ') : s?.genre),
        row('BPM', s?.bpm || undefined),
        row('コメント', s?.comment),
      ]),
    },
    {
      title: 'ファイル',
      rows: rows([
        row('形式', ext),
        row('ビットレート', s?.bitRate ? `${s.bitRate} kbps` : ''),
        row('サンプリング周波数', formatHz(s?.samplingRate)),
        row('ビット深度', s?.bitDepth ? `${s.bitDepth} bit` : ''),
        row('チャンネル', formatChannels(s?.channelCount)),
        row('長さ', formatTime(s?.duration)),
        row('サイズ', formatBytes(s?.size)),
        row('MIME タイプ', s?.contentType, true),
        row('サーバー上のパス', s?.path, true),
        row('ReplayGain（トラック）', formatDb(s?.replayGain?.trackGain)),
        row('ReplayGain（アルバム）', formatDb(s?.replayGain?.albumGain)),
      ]),
    },
    {
      title: 'ライブラリ',
      rows: rows([
        row('取得元', `Subsonic（${serverName}）`),
        row('再生回数', s?.playCount !== undefined ? `${s.playCount} 回` : ''),
        row('最後に再生', formatDate(s?.played)),
        row('追加日', formatDate(s?.created)),
        row('曲 ID', id, true),
      ]),
    },
  ]
  return { groups, lyrics, warnings, song }
}
