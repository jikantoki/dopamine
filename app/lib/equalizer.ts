/**
 * イコライザ（10 バンド）の共通定義
 *
 * Web 版（Web Audio API の BiquadFilterNode）と Android 版（ExoPlayer の AudioProcessor）で
 * 同じフィルタ（RBJ Audio EQ Cookbook の式）を使うので、どちらでも同じ音になる。
 * - 最低域は「ローシェルフ」、最高域は「ハイシェルフ」、それ以外は「ピーキング」
 */

/** 中心周波数（Hz） */
export const EQ_FREQUENCIES = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const
export const EQ_BAND_COUNT = EQ_FREQUENCIES.length
/** ピーキングフィルタの Q（約 1 オクターブ幅） */
export const EQ_Q = 1.41
/** 各バンド・プリアンプの範囲（dB） */
export const EQ_MIN_DB = -12
export const EQ_MAX_DB = 12
export const EQ_STEP_DB = 0.5

export type EqFilterType = 'lowshelf' | 'peaking' | 'highshelf'
export const eqFilterType = (i: number): EqFilterType =>
  i === 0 ? 'lowshelf' : i === EQ_BAND_COUNT - 1 ? 'highshelf' : 'peaking'

export const formatFrequency = (f: number) =>
  f >= 1000 ? `${f / 1000}k` : `${f}`

export interface EqualizerSettings {
  enabled: boolean
  /** 選んだプリセット（手で動かしたら 'custom'） */
  preset: string
  /** 全体の音量（dB）。持ち上げたときの音割れを防ぐのに使う */
  preamp: number
  /** 各バンドのゲイン（dB） */
  gains: number[]
}

export interface EqPreset {
  id: string
  label: string
  gains: number[]
}

export const EQ_PRESETS: EqPreset[] = [
  { id: 'flat', label: 'フラット', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'bass', label: '低音強調', gains: [6, 5, 4, 2.5, 1, 0, 0, 0, 0, 0] },
  { id: 'treble', label: '高音強調', gains: [0, 0, 0, 0, 0, 1, 2.5, 4, 5, 6] },
  { id: 'vocal', label: 'ボーカル', gains: [-2, -2, -1, 1, 3, 4, 3, 1, 0, -1] },
  { id: 'voice', label: '声を聞きやすく', gains: [-6, -4, -2, 0, 2, 4, 4, 3, 1, 0] },
  { id: 'pop', label: 'ポップ', gains: [-1, 1, 3, 4, 3, 0, -1, -1, 1, 2] },
  { id: 'rock', label: 'ロック', gains: [5, 4, 2, -1, -2, -1, 1, 3, 4, 5] },
  { id: 'electronic', label: 'エレクトロ', gains: [5, 4, 1, 0, -2, 1, 0, 1, 4, 5] },
  { id: 'jazz', label: 'ジャズ', gains: [3, 2, 1, 2, -1, -1, 0, 1, 2, 3] },
  { id: 'classical', label: 'クラシック', gains: [4, 3, 2, 1, -1, -1, 0, 2, 3, 4] },
  { id: 'acoustic', label: 'アコースティック', gains: [3, 3, 2, 1, 1, 1, 2, 2, 2, 1] },
  { id: 'loudness', label: '小さい音量向け', gains: [6, 4, 2, 0, -1, 0, 0, 1, 3, 5] },
]

export const defaultEqualizer = (): EqualizerSettings => ({
  enabled: false,
  preset: 'flat',
  preamp: 0,
  gains: Array(EQ_BAND_COUNT).fill(0),
})

const clampDb = (v: number) =>
  Math.min(EQ_MAX_DB, Math.max(EQ_MIN_DB, Math.round(v / EQ_STEP_DB) * EQ_STEP_DB))

/** 保存値が壊れていても使える形にそろえる */
export const normalizeEqualizer = (s: Partial<EqualizerSettings> | undefined): EqualizerSettings => {
  const d = defaultEqualizer()
  if (!s) return d
  const gains = Array.isArray(s.gains) ? s.gains : d.gains
  return {
    enabled: !!s.enabled,
    preset: typeof s.preset === 'string' ? s.preset : 'custom',
    preamp: clampDb(Number(s.preamp) || 0),
    gains: d.gains.map((_, i) => clampDb(Number(gains[i]) || 0)),
  }
}

/** プリセットを選んだときのプリアンプ（持ち上げた分の半分くらい下げて音割れを防ぐ） */
export const presetPreamp = (gains: number[]) => {
  const max = Math.max(0, ...gains)
  return -Math.round(max * 0.5 / EQ_STEP_DB) * EQ_STEP_DB
}

/** いまのゲインに一致するプリセット */
export const matchPreset = (gains: number[]) =>
  EQ_PRESETS.find((p) => p.gains.every((g, i) => Math.abs(g - (gains[i] ?? 0)) < 1e-6))?.id ?? 'custom'

/** 実際に音を変えるか（オフ、またはすべて 0 なら素通し） */
export const isEqActive = (s: EqualizerSettings) =>
  s.enabled && (s.preamp !== 0 || s.gains.some((g) => g !== 0))

// ================= 周波数特性（グラフ表示用） =================

interface Coeffs {
  b0: number
  b1: number
  b2: number
  a0: number
  a1: number
  a2: number
}

/** RBJ Audio EQ Cookbook（Web Audio API の BiquadFilterNode と同じ式） */
export const biquadCoeffs = (
  type: EqFilterType,
  freq: number,
  gainDb: number,
  sampleRate: number,
  q = EQ_Q,
): Coeffs => {
  const A = Math.pow(10, gainDb / 40)
  const w0 = (2 * Math.PI * freq) / sampleRate
  const cos = Math.cos(w0)
  const sin = Math.sin(w0)
  if (type === 'peaking') {
    const alpha = sin / (2 * q)
    return {
      b0: 1 + alpha * A,
      b1: -2 * cos,
      b2: 1 - alpha * A,
      a0: 1 + alpha / A,
      a1: -2 * cos,
      a2: 1 - alpha / A,
    }
  }
  // シェルフ（S = 1）
  const alpha = (sin / 2) * Math.SQRT2
  const k = 2 * Math.sqrt(A) * alpha
  if (type === 'lowshelf') {
    return {
      b0: A * (A + 1 - (A - 1) * cos + k),
      b1: 2 * A * (A - 1 - (A + 1) * cos),
      b2: A * (A + 1 - (A - 1) * cos - k),
      a0: A + 1 + (A - 1) * cos + k,
      a1: -2 * (A - 1 + (A + 1) * cos),
      a2: A + 1 + (A - 1) * cos - k,
    }
  }
  return {
    b0: A * (A + 1 + (A - 1) * cos + k),
    b1: -2 * A * (A - 1 + (A + 1) * cos),
    b2: A * (A + 1 + (A - 1) * cos - k),
    a0: A + 1 - (A - 1) * cos + k,
    a1: 2 * (A - 1 - (A + 1) * cos),
    a2: A + 1 - (A - 1) * cos - k,
  }
}

const magnitudeDb = (c: Coeffs, freq: number, sampleRate: number) => {
  const w = (2 * Math.PI * freq) / sampleRate
  const cos1 = Math.cos(w)
  const sin1 = Math.sin(w)
  const cos2 = Math.cos(2 * w)
  const sin2 = Math.sin(2 * w)
  const nr = c.b0 + c.b1 * cos1 + c.b2 * cos2
  const ni = -(c.b1 * sin1 + c.b2 * sin2)
  const dr = c.a0 + c.a1 * cos1 + c.a2 * cos2
  const di = -(c.a1 * sin1 + c.a2 * sin2)
  const mag = Math.sqrt((nr * nr + ni * ni) / (dr * dr + di * di))
  return 20 * Math.log10(mag)
}

/** fmin〜fmax（対数）の全体の特性（dB）を points 点で返す */
export const frequencyResponse = (
  s: EqualizerSettings,
  points = 96,
  sampleRate = 48000,
  fmin = 20,
  fmax = 20000,
) => {
  const coeffs = s.gains.map((g, i) =>
    biquadCoeffs(eqFilterType(i), EQ_FREQUENCIES[i]!, g, sampleRate),
  )
  const out: { freq: number; db: number }[] = []
  for (let p = 0; p < points; p++) {
    const freq = fmin * Math.pow(fmax / fmin, p / (points - 1))
    let db = s.preamp
    for (const c of coeffs) db += magnitudeDb(c, freq, sampleRate)
    out.push({ freq, db })
  }
  return out
}
