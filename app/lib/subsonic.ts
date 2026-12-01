/**
 * Subsonic API クライアント（Navidrome / Airsonic / Gonic などの互換サーバーで動作）
 * http://www.subsonic.org/pages/api.jsp
 */
import { md5 } from './md5'
import type { PlayableTrack } from './types'

export interface SubsonicConfig {
  url: string
  username: string
  password: string
  /** トークン認証に対応していないサーバー（LDAP 連携など）向けの旧方式 */
  legacyAuth: boolean
  /** ストリーミング時の最大ビットレート（kbps）。0 = 無変換 */
  maxBitRate: number
}

export interface SubsonicSong {
  id: string
  parent?: string
  isDir?: boolean
  title: string
  album?: string
  artist?: string
  track?: number
  discNumber?: number
  year?: number
  genre?: string
  coverArt?: string
  size?: number
  contentType?: string
  suffix?: string
  duration?: number
  bitRate?: number
  path?: string
  albumId?: string
  artistId?: string
}

/** getSong で返る、詳細情報つきの曲（OpenSubsonic の追加項目を含む） */
export interface SubsonicSongDetail extends SubsonicSong {
  samplingRate?: number
  bitDepth?: number
  channelCount?: number
  bpm?: number
  comment?: string
  playCount?: number
  created?: string
  played?: string
  displayComposer?: string
  displayAlbumArtist?: string
  albumArtists?: { id: string; name: string }[]
  replayGain?: { trackGain?: number; albumGain?: number; trackPeak?: number; albumPeak?: number }
  genres?: { name: string }[]
}

/** OpenSubsonic の構造化された歌詞（getLyricsBySongId） */
export interface SubsonicStructuredLyrics {
  lang?: string
  synced: boolean
  /** ミリ秒。正の値なら早めに表示する */
  offset?: number
  displayArtist?: string
  displayTitle?: string
  line?: { start?: number; value: string }[]
}

export interface SubsonicAlbum {
  id: string
  name: string
  artist?: string
  artistId?: string
  coverArt?: string
  songCount?: number
  duration?: number
  year?: number
  genre?: string
  song?: SubsonicSong[]
}

export interface SubsonicArtist {
  id: string
  name: string
  coverArt?: string
  albumCount?: number
  album?: SubsonicAlbum[]
}

export interface SubsonicDirectoryChild {
  id: string
  parent?: string
  isDir: boolean
  title: string
  artist?: string
  album?: string
  coverArt?: string
  duration?: number
  path?: string
  track?: number
  albumId?: string
  artistId?: string
}

export interface SubsonicDirectory {
  id: string
  parent?: string
  name: string
  child?: SubsonicDirectoryChild[]
}

export interface SubsonicMusicFolder {
  id: string | number
  name?: string
}

export interface SubsonicIndexes {
  shortcut?: { id: string; name: string }[]
  index?: { name: string; artist?: { id: string; name: string }[] }[]
  child?: SubsonicDirectoryChild[]
}

export type AlbumListType =
  | 'newest'
  | 'alphabeticalByName'
  | 'alphabeticalByArtist'
  | 'frequent'
  | 'recent'
  | 'random'
  | 'starred'

export class SubsonicError extends Error {
  code?: number
  constructor(message: string, code?: number) {
    super(message)
    this.code = code
  }
}

const API_VERSION = '1.16.1'
const CLIENT_NAME = 'Dopamine'

/** URL を正規化（末尾スラッシュ除去・スキーム補完） */
export const normalizeServerUrl = (url: string) => {
  let u = url.trim()
  if (!u) return ''
  if (!/^https?:\/\//i.test(u)) u = `http://${u}`
  return u.replace(/\/+$/, '')
}

export const isConfigured = (cfg: SubsonicConfig) =>
  !!(cfg.url && cfg.username && cfg.password)

const randomSalt = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')

const toHex = (text: string) =>
  Array.from(new TextEncoder().encode(text))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')

/**
 * 画像・音声 URL はキャッシュが効くよう、同じ設定の間は同じソルトを使い回す
 */
let cachedAuth: { key: string; salt: string; token: string } | null = null

const authParams = (cfg: SubsonicConfig, fresh = false) => {
  const params = new URLSearchParams({
    u: cfg.username,
    v: API_VERSION,
    c: CLIENT_NAME,
  })
  if (cfg.legacyAuth) {
    params.set('p', `enc:${toHex(cfg.password)}`)
    return params
  }
  const key = `${cfg.username}\n${cfg.password}`
  if (fresh || !cachedAuth || cachedAuth.key !== key) {
    const salt = randomSalt()
    cachedAuth = { key, salt, token: md5(cfg.password + salt) }
  }
  params.set('t', cachedAuth.token)
  params.set('s', cachedAuth.salt)
  return params
}

const buildUrl = (
  cfg: SubsonicConfig,
  endpoint: string,
  extra: Record<string, string | number | undefined> = {},
) => {
  const params = authParams(cfg)
  for (const [k, v] of Object.entries(extra)) {
    if (v !== undefined && v !== '') params.set(k, String(v))
  }
  return `${normalizeServerUrl(cfg.url)}/rest/${endpoint}.view?${params.toString()}`
}

const request = async <T = any>(
  cfg: SubsonicConfig,
  endpoint: string,
  extra: Record<string, string | number | undefined> = {},
): Promise<T> => {
  if (!isConfigured(cfg)) {
    throw new SubsonicError('Subsonic サーバーが設定されていません')
  }
  const url = buildUrl(cfg, endpoint, { ...extra, f: 'json' })
  let res: Response
  try {
    res = await fetch(url, { headers: { Accept: 'application/json' } })
  } catch (e) {
    throw new SubsonicError(
      `サーバーに接続できません（URL・ネットワーク・CORS 設定を確認してください）: ${(e as Error).message}`,
    )
  }
  if (!res.ok) {
    throw new SubsonicError(`HTTP ${res.status} ${res.statusText}`)
  }
  let json: any
  try {
    json = await res.json()
  } catch {
    throw new SubsonicError(
      'Subsonic API の応答を読み取れませんでした（URL が正しいか確認してください）',
    )
  }
  const body = json?.['subsonic-response']
  if (!body) {
    throw new SubsonicError('Subsonic API の応答ではありません')
  }
  if (body.status !== 'ok') {
    const err = body.error ?? {}
    const messages: Record<number, string> = {
      10: '必須パラメータがありません',
      20: 'クライアントのバージョンが新しすぎます',
      30: 'サーバーのバージョンが古すぎます',
      40: 'ユーザー名またはパスワードが違います',
      41: 'このサーバーはトークン認証に対応していません（「旧方式の認証」をオンにしてください）',
      50: '権限がありません',
      70: '見つかりませんでした',
    }
    throw new SubsonicError(
      messages[err.code] ?? err.message ?? 'エラーが発生しました',
      err.code,
    )
  }
  return body as T
}

const asArray = <T>(v: T | T[] | undefined): T[] =>
  v === undefined ? [] : Array.isArray(v) ? v : [v]

export const subsonicApi = {
  async ping(cfg: SubsonicConfig) {
    const body = await request<{
      version: string
      type?: string
      serverVersion?: string
    }>(cfg, 'ping')
    return body
  },

  async getMusicFolders(cfg: SubsonicConfig) {
    const body = await request(cfg, 'getMusicFolders')
    return asArray<SubsonicMusicFolder>(body.musicFolders?.musicFolder)
  },

  async getIndexes(cfg: SubsonicConfig, musicFolderId?: string) {
    const body = await request(cfg, 'getIndexes', { musicFolderId })
    const idx = body.indexes ?? {}
    return {
      shortcut: asArray(idx.shortcut),
      index: asArray(idx.index).map((i: any) => ({
        name: i.name,
        artist: asArray(i.artist),
      })),
      child: asArray(idx.child),
    } as SubsonicIndexes
  },

  async getMusicDirectory(cfg: SubsonicConfig, id: string) {
    const body = await request(cfg, 'getMusicDirectory', { id })
    const dir = body.directory ?? {}
    return { ...dir, child: asArray(dir.child) } as SubsonicDirectory
  },

  async getArtists(cfg: SubsonicConfig) {
    const body = await request(cfg, 'getArtists')
    const groups = asArray<any>(body.artists?.index)
    return groups.map((g) => ({
      name: g.name as string,
      artist: asArray<SubsonicArtist>(g.artist),
    }))
  },

  async getArtist(cfg: SubsonicConfig, id: string) {
    const body = await request(cfg, 'getArtist', { id })
    const artist = body.artist ?? {}
    return { ...artist, album: asArray(artist.album) } as SubsonicArtist
  },

  async getSong(cfg: SubsonicConfig, id: string) {
    const body = await request(cfg, 'getSong', { id })
    return (body.song ?? null) as SubsonicSongDetail | null
  },

  /** OpenSubsonic の歌詞（同期歌詞にも対応）。対応していないサーバーではエラーになる */
  async getLyricsBySongId(cfg: SubsonicConfig, id: string) {
    const body = await request(cfg, 'getLyricsBySongId', { id })
    return asArray<SubsonicStructuredLyrics>(body.lyricsList?.structuredLyrics)
  },

  /** 昔からある歌詞 API（アーティスト名と曲名で探す） */
  async getLyrics(cfg: SubsonicConfig, artist: string, title: string) {
    const body = await request(cfg, 'getLyrics', { artist, title })
    const l = body.lyrics ?? {}
    return typeof l.value === 'string' ? (l.value as string) : ''
  },

  async getAlbum(cfg: SubsonicConfig, id: string) {
    const body = await request(cfg, 'getAlbum', { id })
    const album = body.album ?? {}
    return { ...album, song: asArray(album.song) } as SubsonicAlbum
  },

  async getAlbumList2(
    cfg: SubsonicConfig,
    type: AlbumListType,
    size = 40,
    offset = 0,
  ) {
    const body = await request(cfg, 'getAlbumList2', { type, size, offset })
    return asArray<SubsonicAlbum>(body.albumList2?.album)
  },

  async getRandomSongs(cfg: SubsonicConfig, size = 50) {
    const body = await request(cfg, 'getRandomSongs', { size })
    return asArray<SubsonicSong>(body.randomSongs?.song)
  },

  /** タイトル・アーティスト・アルバム名を対象にサーバー側で検索 */
  async search3(
    cfg: SubsonicConfig,
    query: string,
    opts: { songCount?: number; albumCount?: number; artistCount?: number } = {},
  ) {
    const body = await request(cfg, 'search3', {
      query,
      songCount: opts.songCount ?? 100,
      albumCount: opts.albumCount ?? 20,
      artistCount: opts.artistCount ?? 20,
    })
    const r = body.searchResult3 ?? {}
    return {
      song: asArray<SubsonicSong>(r.song),
      album: asArray<SubsonicAlbum>(r.album),
      artist: asArray<SubsonicArtist>(r.artist),
    }
  },

  /**
   * 全曲を取得（search3 の空クエリをページングして取る。Navidrome などが対応）
   */
  async getAllSongs(
    cfg: SubsonicConfig,
    onProgress?: (loaded: number) => void,
  ) {
    const PAGE = 500
    const all: SubsonicSong[] = []
    for (let offset = 0; offset < 200000; offset += PAGE) {
      const body = await request(cfg, 'search3', {
        query: '',
        songCount: PAGE,
        songOffset: offset,
        albumCount: 0,
        artistCount: 0,
      })
      const songs = asArray<SubsonicSong>(body.searchResult3?.song)
      all.push(...songs)
      onProgress?.(all.length)
      if (songs.length < PAGE) break
    }
    return all
  },

  streamUrl(cfg: SubsonicConfig, id: string) {
    return buildUrl(cfg, 'stream', {
      id,
      maxBitRate: cfg.maxBitRate > 0 ? cfg.maxBitRate : undefined,
    })
  },

  coverArtUrl(cfg: SubsonicConfig, id: string, size = 300) {
    return buildUrl(cfg, 'getCoverArt', { id, size })
  },

  /** 再生回数の記録（失敗しても無視） */
  async scrobble(cfg: SubsonicConfig, id: string, submission = true) {
    try {
      await request(cfg, 'scrobble', {
        id,
        submission: String(submission),
        time: Date.now(),
      })
    } catch {
      // ignore
    }
  },
}

/** 使用中のサーバー（曲にサーバー ID を付けるため。app.vue で設定ストアと同期） */
let activeServerId = ''
export const setActiveSubsonicServer = (id: string) => {
  activeServerId = id
}

/** 曲の key（サーバーが違えば同じ ID でも別の曲として扱う） */
export const subsonicKey = (id: string, serverId = activeServerId) =>
  serverId ? `subsonic:${serverId}:${id}` : `subsonic:${id}`

export const subsonicSongToPlayable = (
  s: SubsonicSong | SubsonicDirectoryChild,
  serverId = activeServerId,
): PlayableTrack => ({
  key: subsonicKey(s.id, serverId),
  source: 'subsonic',
  serverId: serverId || undefined,
  id: s.id,
  title: s.title,
  artist: s.artist ?? '',
  album: s.album ?? '',
  duration: s.duration,
  fileName: s.path ? s.path.split('/').pop() : undefined,
  coverId: s.coverArt,
  albumId: s.albumId,
  artistId: s.artistId,
})

/**
 * Navidrome 独自 API で全曲を取得する
 *
 * Navidrome の Subsonic API は「アーティスト/アルバム/曲」の疑似フォルダしか返さないため、
 * 実際のフォルダ構成（ファイルパス）は Navidrome 独自の /api/song から取る。
 */
export const navidromeApi = {
  async login(cfg: SubsonicConfig) {
    const base = normalizeServerUrl(cfg.url)
    const res = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: cfg.username, password: cfg.password }),
    })
    if (!res.ok) throw new SubsonicError(`Navidrome にログインできません（HTTP ${res.status}）`)
    const json = await res.json()
    if (!json?.token) throw new SubsonicError('Navidrome のログイン応答が不正です')
    return json.token as string
  },

  async getAllSongs(
    cfg: SubsonicConfig,
    onProgress?: (loaded: number) => void,
  ): Promise<SubsonicSong[]> {
    const base = normalizeServerUrl(cfg.url)
    const token = await this.login(cfg)
    const PAGE = 1000
    const all: SubsonicSong[] = []
    for (let start = 0; start < 500000; start += PAGE) {
      const res = await fetch(
        `${base}/api/song?_start=${start}&_end=${start + PAGE}&_sort=title&_order=ASC`,
        { headers: { 'x-nd-authorization': `Bearer ${token}` } },
      )
      if (!res.ok) throw new SubsonicError(`Navidrome API エラー（HTTP ${res.status}）`)
      const list: any[] = await res.json()
      for (const m of list) {
        if (m.missing) continue
        all.push({
          id: m.id,
          title: m.title,
          album: m.album,
          artist: m.artist,
          track: m.trackNumber || undefined,
          discNumber: m.discNumber || undefined,
          year: m.year || undefined,
          genre: m.genre || undefined,
          coverArt: m.hasCoverArt ? `mf-${m.id}` : m.albumId ? `al-${m.albumId}` : undefined,
          size: m.size,
          suffix: m.suffix,
          duration: m.duration ? Math.round(m.duration) : undefined,
          bitRate: m.bitRate,
          path: m.path,
          albumId: m.albumId,
          artistId: m.artistId,
        })
      }
      onProgress?.(all.length)
      if (list.length < PAGE) break
    }
    return all
  },
}
