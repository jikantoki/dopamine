/**
 * 歌詞の読み取り
 * - LRC 形式（[mm:ss.xx]歌詞）の同期歌詞と、ふつうのテキストの歌詞
 * - 音声ファイルに埋め込まれた歌詞（ID3 USLT/SYLT、Vorbis/FLAC の LYRICS など。music-metadata で読む）
 * - Subsonic サーバーの歌詞（OpenSubsonic の getLyricsBySongId / 旧来の getLyrics）
 */
import type { ILyricsTag } from 'music-metadata'
import type { SubsonicStructuredLyrics } from './subsonic'

export interface LyricLine {
  /** 表示する時刻（秒）。同期していない歌詞は undefined */
  time?: number
  text: string
}

export interface Lyrics {
  synced: boolean
  lines: LyricLine[]
  /** どこから読んだか（画面の表示用） */
  source: string
  lang?: string
}

const TIME_TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g
const META_TAG = /^\[([a-zA-Z#]+):(.*)\]\s*$/
/** 拡張 LRC の単語ごとの時刻 <mm:ss.xx> */
const WORD_TAG = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g

const toSeconds = (m: string, s: string, frac?: string) => {
  let f = 0
  if (frac) f = Number(frac) / Math.pow(10, frac.length)
  return Number(m) * 60 + Number(s) + f
}

/** LRC またはふつうのテキストを読む。中身が無ければ null */
export const parseLyricsText = (text: string, source: string, lang?: string): Lyrics | null => {
  if (!text || !text.trim()) return null
  const rows = text.replace(/^﻿/, '').split(/\r\n|\r|\n/)
  let offset = 0
  const synced: LyricLine[] = []
  const plain: string[] = []
  for (const raw of rows) {
    const line = raw.trimEnd()
    const meta = line.match(META_TAG)
    if (meta && !/^\d/.test(meta[1]!)) {
      if (meta[1]!.toLowerCase() === 'offset') offset = Number(meta[2]) || 0
      continue
    }
    TIME_TAG.lastIndex = 0
    const times: number[] = []
    let rest = line
    let m: RegExpExecArray | null
    // 行頭に続く時刻タグ（[00:12.00][00:45.00]サビ のように複数のこともある）
    while ((m = TIME_TAG.exec(rest)) && m.index === 0) {
      times.push(toSeconds(m[1]!, m[2]!, m[3]))
      rest = rest.slice(m[0].length)
      TIME_TAG.lastIndex = 0
    }
    if (times.length) {
      const t = rest.replace(WORD_TAG, '').trim()
      for (const time of times) synced.push({ time, text: t })
    } else {
      plain.push(line.replace(WORD_TAG, ''))
    }
  }
  if (synced.length >= 2 || (synced.length > 0 && plain.every((l) => !l.trim()))) {
    // LRC の offset は「正なら早めに表示」
    const shift = offset / 1000
    return {
      synced: true,
      source,
      lang,
      lines: synced
        .map((l) => ({ ...l, time: Math.max(0, (l.time ?? 0) - shift) }))
        .sort((a, b) => a.time! - b.time!),
    }
  }
  const lines = (synced.length ? rows.map((r) => r.replace(TIME_TAG, '')) : plain)
    .map((t) => ({ text: t.trimEnd() }))
  // 前後の空行を落とす
  while (lines.length && !lines[0]!.text.trim()) lines.shift()
  while (lines.length && !lines[lines.length - 1]!.text.trim()) lines.pop()
  if (!lines.length) return null
  return { synced: false, source, lang, lines }
}

/** music-metadata の common.lyrics から */
export const lyricsFromTags = (tags: (ILyricsTag | string)[] | undefined): Lyrics[] => {
  if (!tags?.length) return []
  const out: Lyrics[] = []
  for (const tag of tags) {
    if (typeof tag === 'string') {
      const l = parseLyricsText(tag, 'ファイルに埋め込まれた歌詞')
      if (l) out.push(l)
      continue
    }
    const lang = tag.language && tag.language !== 'XXX' ? tag.language : undefined
    const sync = (tag.syncText ?? []).filter((x) => x.timestamp !== undefined)
    // timeStampFormat 2 = ミリ秒（1 は MPEG フレーム単位でほぼ使われない）
    if (sync.length && Number(tag.timeStampFormat) !== 1) {
      out.push({
        synced: true,
        source: 'ファイルに埋め込まれた同期歌詞',
        lang,
        lines: sync
          .map((x) => ({ time: (x.timestamp ?? 0) / 1000, text: (x.text ?? '').trim() }))
          .sort((a, b) => a.time - b.time),
      })
      continue
    }
    const text = tag.text ?? (tag.syncText ?? []).map((x) => x.text).join('\n')
    const l = parseLyricsText(text ?? '', 'ファイルに埋め込まれた歌詞', lang)
    if (l) out.push(l)
  }
  return out
}

/** Subsonic（OpenSubsonic）の構造化された歌詞から */
export const lyricsFromSubsonic = (list: SubsonicStructuredLyrics[]): Lyrics[] =>
  list
    .map((l): Lyrics | null => {
      const lines = l.line ?? []
      if (!lines.length) return null
      const lang = l.lang && l.lang !== 'xxx' ? l.lang : undefined
      if (l.synced && lines.some((x) => x.start !== undefined)) {
        const shift = (l.offset ?? 0) / 1000
        return {
          synced: true,
          source: 'サーバーの同期歌詞',
          lang,
          lines: lines
            .map((x) => ({ time: Math.max(0, (x.start ?? 0) / 1000 - shift), text: x.value ?? '' }))
            .sort((a, b) => a.time - b.time),
        }
      }
      return {
        synced: false,
        source: 'サーバーの歌詞',
        lang,
        lines: lines.map((x) => ({ text: x.value ?? '' })),
      }
    })
    .filter((l): l is Lyrics => !!l)

/** 同期歌詞で、time 秒の時点で表示する行（まだ始まっていなければ -1） */
export const activeLineIndex = (lyrics: Lyrics, time: number) => {
  if (!lyrics.synced) return -1
  let lo = 0
  let hi = lyrics.lines.length - 1
  let ans = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if ((lyrics.lines[mid]!.time ?? 0) <= time) {
      ans = mid
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return ans
}

/** テキストファイルを読む（UTF-8 で読めなければ Shift_JIS） */
export const decodeText = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    try {
      return new TextDecoder('shift_jis').decode(bytes)
    } catch {
      return new TextDecoder('utf-8').decode(bytes)
    }
  }
}
