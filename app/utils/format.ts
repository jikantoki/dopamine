/** 秒 → "m:ss" / "h:mm:ss" */
export const formatDuration = (sec?: number | null) => {
  if (sec === undefined || sec === null || !Number.isFinite(sec) || sec < 0) {
    return '--:--'
  }
  const s = Math.floor(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/** 合計時間を "1時間23分" のように */
export const formatTotalDuration = (sec: number) => {
  if (!sec || !Number.isFinite(sec)) return ''
  if (sec < 60) return `${Math.round(sec)}秒`
  const m = Math.round(sec / 60)
  if (m < 60) return `${m}分`
  return `${Math.floor(m / 60)}時間${m % 60}分`
}

export const formatBytes = (bytes: number) => {
  if (!bytes) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}

/** 再生速度の表示（常に小数2桁: 1.00x） */
export const formatRate = (rate: number) => `${rate.toFixed(2)}x`

/** "A/B/C" → "C"（フォルダ名の末尾） */
export const folderLeaf = (name: string) => {
  const parts = name.split('/').filter(Boolean)
  return parts[parts.length - 1] ?? name
}

/** "A/B/C" → "A/B"（親のパス。無ければ空文字） */
export const folderParent = (name: string) => {
  const parts = name.split('/').filter(Boolean)
  return parts.slice(0, -1).join('/')
}
