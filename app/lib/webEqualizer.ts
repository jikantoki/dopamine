/**
 * Web 版のイコライザ（Web Audio API）
 *
 * <audio> → プリアンプ（GainNode）→ BiquadFilterNode × 10 → スピーカー
 *
 * 注意: createMediaElementSource() でつないだ <audio> は、別オリジンの音声だと
 * CORS（Access-Control-Allow-Origin）が無いと無音になる。そのため使うときだけつなぎ、
 * <audio crossorigin="anonymous"> で読み込む。CORS 非対応のサーバーでは
 * プレイヤー側で <audio> を作り直してイコライザなしで再生する。
 */
import {
  EQ_FREQUENCIES,
  EQ_Q,
  eqFilterType,
  isEqActive,
  type EqualizerSettings,
} from './equalizer'

let ctx: AudioContext | null = null
let attachedTo: HTMLAudioElement | null = null
let preamp: GainNode | null = null
let filters: BiquadFilterNode[] = []

const AudioCtx = (): typeof AudioContext | undefined =>
  typeof window === 'undefined'
    ? undefined
    : window.AudioContext ?? (window as any).webkitAudioContext

export const webEqualizer = {
  supported() {
    return !!AudioCtx()
  },

  isAttached(el: HTMLAudioElement | null) {
    return !!el && attachedTo === el
  },

  /** <audio> をイコライザにつなぐ（1 つの要素につき 1 回だけ） */
  attach(el: HTMLAudioElement): boolean {
    if (attachedTo === el) return true
    const Ctor = AudioCtx()
    if (!Ctor) return false
    try {
      this.close()
      ctx = new Ctor()
      const source = ctx.createMediaElementSource(el)
      preamp = ctx.createGain()
      filters = EQ_FREQUENCIES.map((f, i) => {
        const node = ctx!.createBiquadFilter()
        node.type = eqFilterType(i)
        node.frequency.value = f
        node.Q.value = EQ_Q
        node.gain.value = 0
        return node
      })
      let last: AudioNode = source.connect(preamp)
      for (const f of filters) last = last.connect(f)
      last.connect(ctx.destination)
      attachedTo = el
      return true
    } catch (e) {
      console.warn('[eq] イコライザを使えません', e)
      this.close()
      return false
    }
  },

  apply(s: EqualizerSettings) {
    if (!ctx || !preamp) return
    const on = isEqActive(s)
    const t = ctx.currentTime
    preamp.gain.setTargetAtTime(on ? Math.pow(10, s.preamp / 20) : 1, t, 0.02)
    filters.forEach((f, i) => {
      f.gain.setTargetAtTime(on ? s.gains[i] ?? 0 : 0, t, 0.02)
    })
  },

  /** 自動再生の制限で止まっている AudioContext を動かす（再生ボタンを押したときなど） */
  resume() {
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {})
  },

  close() {
    attachedTo = null
    preamp = null
    filters = []
    if (ctx) ctx.close().catch(() => {})
    ctx = null
  },
}
