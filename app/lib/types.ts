/** 曲の取得元 */
export type TrackSource = 'local' | 'subsonic'

/**
 * 再生キューに入る曲。ローカル・Subsonic 共通の形
 */
export interface PlayableTrack {
  /** `local:<id>` / `subsonic:<id>` 形式のユニークキー */
  key: string
  source: TrackSource
  /** 取得元ごとの ID */
  id: string
  title: string
  artist: string
  album: string
  /** 秒 */
  duration?: number
  /** ローカル: ファイル名 / Subsonic: サーバー上のパス */
  fileName?: string
  /** ローカル: 所属フォルダ名 */
  folder?: string
  /** Subsonic: coverArt ID / ローカル: カバー画像があれば曲 ID */
  coverId?: string
  /** Subsonic: どのサーバーの曲か（保存したサーバーの ID） */
  serverId?: string
  /** Subsonic: アルバム ID（アルバムへ移動する用） */
  albumId?: string
  /** Subsonic: アーティスト ID */
  artistId?: string
}

/**
 * IndexedDB に保存するローカル曲のメタデータ
 */
export interface LocalTrackMeta {
  id: string
  /** 表示用フォルダ名（インポート時に指定 or フォルダ選択時の相対パス） */
  folder: string
  fileName: string
  title: string
  artist: string
  album: string
  albumArtist: string
  trackNo?: number
  discNo?: number
  year?: number
  genre?: string
  duration?: number
  mime: string
  size: number
  hasCover: boolean
  addedAt: number
  /** Android: 取り込み元ファイルの content:// URI（ファイルはコピーしない） */
  uri?: string
  /** Web: 一緒に取り込んだ同じ名前の .lrc ファイルの中身 */
  lrc?: string
  /** Android: 同じフォルダにある同じ名前の .lrc ファイルの content:// URI */
  lrcUri?: string
}

export const localTrackToPlayable = (t: LocalTrackMeta): PlayableTrack => ({
  key: `local:${t.id}`,
  source: 'local',
  id: t.id,
  title: t.title || t.fileName,
  artist: t.artist,
  album: t.album,
  duration: t.duration,
  fileName: t.fileName,
  folder: t.folder,
  coverId: t.hasCover ? t.id : undefined,
})
