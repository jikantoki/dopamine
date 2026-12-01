import { defineStore } from 'pinia'
import { NativeSystem, useNativeSystem, type AlarmData } from '@/lib/native'
import { usePlayerStore } from './player'
import { useUiStore } from './ui'

export type Alarm = AlarmData

/** 次に「hour:minute」になる時刻 */
export const nextOccurrence = (hour: number, minute: number, from = Date.now()) => {
  const d = new Date(from)
  d.setHours(hour, minute, 0, 0)
  while (d.getTime() <= from) d.setDate(d.getDate() + 1)
  return d.getTime()
}

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v))

let ticker: ReturnType<typeof setInterval> | null = null

export const useAlarmStore = defineStore('alarms', {
  state: () => ({
    alarms: [] as Alarm[],
    /** Android: 正確な時刻でアラームを動かせるか（許可されているか） */
    exact: true,
    /** カウントダウン表示用の現在時刻 */
    now: Date.now(),
  }),

  getters: {
    active(state): Alarm[] {
      return state.alarms
        .filter((a) => a.enabled)
        .sort((a, b) => a.nextAt - b.nextAt)
    },
    /** 一番近い有効なアラーム */
    next(): Alarm | null {
      return this.active[0] ?? null
    },
  },

  actions: {
    async init() {
      if (useNativeSystem()) {
        // Android はネイティブ側が正（アプリを閉じている間に動いた分を反映）
        await NativeSystem.addListener('alarmsChanged', (d) => {
          this.alarms = d.alarms
        })
        try {
          const r = await NativeSystem.getAlarms()
          this.exact = r.exact
          if (r.alarms.length > 0 || this.alarms.length === 0) {
            this.alarms = r.alarms
          } else {
            await this.sync()
          }
        } catch (e) {
          console.warn('[alarm] 読み込みに失敗しました', e)
        }
      }
      this.startTicker()
    },

    /** 1 秒ごとにカウントダウンを更新し、Web 版はここでアラームを動かす */
    startTicker() {
      if (ticker) return
      ticker = setInterval(() => {
        this.now = Date.now()
        if (!useNativeSystem()) this.checkWeb()
      }, 1000)
    },

    checkWeb() {
      const due = this.alarms.filter((a) => a.enabled && a.nextAt <= this.now)
      for (const a of due) this.fireWeb(a)
    },

    fireWeb(a: Alarm) {
      const player = usePlayerStore()
      const ui = useUiStore()
      if (a.action === 'play') {
        if (player.current) {
          player.play()
          ui.notify('アラーム：再生を開始しました')
        } else {
          ui.notify('アラーム：再生する曲がありません', 'error')
        }
      } else {
        player.pause()
        ui.notify('タイマー：再生を停止しました')
      }
      if (a.type === 'at' && a.repeatDaily) {
        a.nextAt = nextOccurrence(a.hour, a.minute, Date.now() + 60_000)
      } else {
        a.enabled = false
      }
    },

    computeNext(a: Alarm) {
      return a.type === 'at'
        ? nextOccurrence(a.hour, a.minute)
        : Date.now() + a.durationMin * 60_000
    },

    async sync() {
      if (!useNativeSystem()) return
      try {
        const r = await NativeSystem.setAlarms({ alarms: plain(this.alarms) })
        this.exact = r.exact
      } catch (e) {
        console.warn('[alarm] 登録に失敗しました', e)
      }
    },

    async add(data: Omit<Alarm, 'id' | 'enabled' | 'nextAt'>) {
      const a: Alarm = { ...data, id: newId(), enabled: true, nextAt: 0 }
      a.nextAt = this.computeNext(a)
      this.alarms.push(a)
      await this.sync()
      return a
    },

    async update(id: string, data: Partial<Alarm>) {
      const a = this.alarms.find((x) => x.id === id)
      if (!a) return
      Object.assign(a, data)
      a.enabled = true
      a.nextAt = this.computeNext(a)
      await this.sync()
    },

    async setEnabled(id: string, enabled: boolean) {
      const a = this.alarms.find((x) => x.id === id)
      if (!a) return
      a.enabled = enabled
      // オンにし直したら、そこから数え直す
      if (enabled) a.nextAt = this.computeNext(a)
      await this.sync()
    },

    async remove(id: string) {
      this.alarms = this.alarms.filter((a) => a.id !== id)
      await this.sync()
    },

    async openExactSettings() {
      if (useNativeSystem()) await NativeSystem.openExactAlarmSettings()
    },
  },

  persist: {
    pick: ['alarms'],
  },
})
