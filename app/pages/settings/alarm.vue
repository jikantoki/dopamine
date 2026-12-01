<template lang="pug">
.page
  PageHeader(title="アラーム・タイマー" back fallback="/settings")
    v-btn(
      icon="mdi-plus"
      variant="tonal"
      color="primary"
      aria-label="アラームを追加"
      @click="openEditor()"
    )
  .page-body
    .wrap
      v-alert.mb-3(
        v-if="isNative && !store.exact"
        type="warning"
        variant="tonal"
        density="compact"
      )
        | 「アラームとリマインダー」が許可されていないため、数分ずれることがあります。
        template(#append)
          v-btn(size="small" variant="text" @click="store.openExactSettings()") 許可する
      v-alert.mb-3(
        v-if="!isNative"
        type="info"
        variant="tonal"
        density="compact"
        icon="mdi-information-outline"
      ) Web 版は、この画面（タブ）を開いている間だけ動作します。

      //- 停止タイマーのショートカット
      p.section-title おやすみタイマー（○分後に停止）
      .quick
        v-chip(
          v-for="m in quickMinutes"
          :key="m"
          variant="tonal"
          prepend-icon="mdi-timer-outline"
          @click="addQuickStop(m)"
        ) {{ formatMinutes(m) }}

      p.section-title アラーム・タイマー
      .empty-state(v-if="store.alarms.length === 0")
        v-icon(size="56") mdi-alarm
        p.title まだありません
        p.desc 「◯時◯分になったら」「◯時間◯分後に」再生・停止できます。
        v-btn(color="primary" rounded="pill" prepend-icon="mdi-plus" @click="openEditor()") 追加する

      .alarm-card(
        v-for="a in sorted"
        :key="a.id"
        :class="{ off: !a.enabled }"
      )
        .kind(:class="a.action")
          v-icon(size="22") {{ a.action === 'play' ? 'mdi-play' : 'mdi-stop' }}
        .body(v-ripple @click="openEditor(a)")
          p.main
            template(v-if="a.type === 'at'") {{ pad(a.hour) }}:{{ pad(a.minute) }}
            template(v-else) {{ formatMinutes(a.durationMin) }}後
            span.action {{ a.action === 'play' ? 'に再生' : 'に停止' }}
          p.sub
            span(v-if="a.type === 'at'") {{ a.repeatDaily ? '毎日' : '1回のみ' }}
            span(v-else) タイマー
            template(v-if="a.enabled")
              span  ・ {{ whenLabel(a.nextAt) }}（あと {{ remaining(a.nextAt) }}）
            span(v-else)  ・ オフ
        v-switch(
          :model-value="a.enabled"
          color="primary"
          density="compact"
          hide-details
          inset
          @update:model-value="(v: boolean | null) => store.setEnabled(a.id, !!v)"
        )
        v-btn(
          icon="mdi-delete-outline"
          variant="text"
          size="small"
          aria-label="削除"
          @click="store.remove(a.id)"
        )

  //- 追加・編集
  v-dialog(v-model="editor.open" max-width="440")
    v-card(rounded="xl")
      v-card-title.font-weight-black {{ editor.id ? 'アラームを編集' : 'アラームを追加' }}
      v-card-text
        p.label 動作
        .seg-group
          button.seg(
            type="button"
            :class="{ active: editor.action === 'play' }"
            @click="editor.action = 'play'"
          )
            v-icon(size="18") mdi-play
            span 再生する
          button.seg(
            type="button"
            :class="{ active: editor.action === 'stop' }"
            @click="editor.action = 'stop'"
          )
            v-icon(size="18") mdi-stop
            span 停止する

        p.label タイミング
        .seg-group
          button.seg(
            type="button"
            :class="{ active: editor.type === 'at' }"
            @click="editor.type = 'at'"
          )
            v-icon(size="18") mdi-clock-outline
            span 時刻を指定
          button.seg(
            type="button"
            :class="{ active: editor.type === 'after' }"
            @click="editor.type = 'after'"
          )
            v-icon(size="18") mdi-timer-outline
            span ○時間○分後

        template(v-if="editor.type === 'at'")
          v-text-field.mt-3(
            v-model="editor.time"
            type="time"
            label="時刻"
            variant="outlined"
            hide-details
          )
          v-switch.mt-2(
            v-model="editor.repeatDaily"
            color="primary"
            inset
            hide-details
            label="毎日くり返す"
          )
          p.text-caption.text-medium-emphasis(v-if="editor.time") {{ whenLabel(previewAt) }} に{{ editor.action === 'play' ? '再生' : '停止' }}します

        template(v-else)
          .duration.mt-3
            v-text-field(
              v-model.number="editor.hours"
              type="number"
              min="0"
              max="23"
              label="時間"
              variant="outlined"
              hide-details
            )
            v-text-field(
              v-model.number="editor.minutes"
              type="number"
              min="0"
              max="59"
              label="分"
              variant="outlined"
              hide-details
            )
          .quick.mt-2
            v-chip(
              v-for="m in quickMinutes"
              :key="m"
              size="small"
              variant="tonal"
              @click="setDuration(m)"
            ) {{ formatMinutes(m) }}
          p.text-caption.text-medium-emphasis.mt-2(v-if="durationMin > 0") {{ whenLabel(previewAt) }} ごろに{{ editor.action === 'play' ? '再生' : '停止' }}します

        p.text-caption.mt-3(v-if="editor.action === 'play'")
          | 前回の再生キューの続きから再生します。
      v-card-actions
        v-spacer
        v-btn(variant="text" @click="editor.open = false") キャンセル
        v-btn(color="primary" variant="flat" :disabled="!canSave" @click="save") 保存
</template>

<script setup lang="ts">
import { Capacitor } from '@capacitor/core'
import PageHeader from '@/components/common/PageHeader.vue'
import { nextOccurrence, useAlarmStore, type Alarm } from '@/stores/alarms'
import { useUiStore } from '@/stores/ui'

useHead({ title: 'アラーム・タイマー | Dopamine' })

const store = useAlarmStore()
const ui = useUiStore()
const isNative = Capacitor.isNativePlatform()

const quickMinutes = [15, 30, 45, 60, 90, 120]

const pad = (n: number) => String(n).padStart(2, '0')

const formatMinutes = (m: number) => {
  const h = Math.floor(m / 60)
  const mm = m % 60
  if (h && mm) return `${h}時間${mm}分`
  if (h) return `${h}時間`
  return `${mm}分`
}

const remaining = (at: number) => formatDuration(Math.max(0, (at - store.now) / 1000))

const whenLabel = (at: number) => {
  const d = new Date(at)
  const today = new Date(store.now)
  const tomorrow = new Date(store.now)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  if (d.toDateString() === today.toDateString()) return `今日 ${time}`
  if (d.toDateString() === tomorrow.toDateString()) return `明日 ${time}`
  return `${d.getMonth() + 1}/${d.getDate()} ${time}`
}

const sorted = computed(() =>
  [...store.alarms].sort(
    (a, b) => Number(b.enabled) - Number(a.enabled) || a.nextAt - b.nextAt,
  ),
)

const addQuickStop = async (m: number) => {
  await store.add({
    action: 'stop',
    type: 'after',
    hour: 0,
    minute: 0,
    repeatDaily: false,
    durationMin: m,
  })
  ui.notify(`${formatMinutes(m)}後に停止します`)
}

// ---- 編集ダイアログ ----
const editor = reactive({
  open: false,
  id: '' as string,
  action: 'play' as 'play' | 'stop',
  type: 'at' as 'at' | 'after',
  time: '07:00',
  repeatDaily: false,
  hours: 0,
  minutes: 30,
})

const durationMin = computed(
  () => Math.max(0, Number(editor.hours) || 0) * 60 + Math.max(0, Number(editor.minutes) || 0),
)

const parsedTime = computed(() => {
  const m = /^(\d{1,2}):(\d{2})/.exec(editor.time || '')
  return m ? { hour: Number(m[1]), minute: Number(m[2]) } : null
})

const previewAt = computed(() => {
  if (editor.type === 'at') {
    const t = parsedTime.value
    return t ? nextOccurrence(t.hour, t.minute, store.now) : store.now
  }
  return store.now + durationMin.value * 60_000
})

const canSave = computed(() =>
  editor.type === 'at' ? !!parsedTime.value : durationMin.value > 0,
)

const setDuration = (m: number) => {
  editor.hours = Math.floor(m / 60)
  editor.minutes = m % 60
}

const openEditor = (a?: Alarm) => {
  if (a) {
    editor.id = a.id
    editor.action = a.action
    editor.type = a.type
    editor.time = `${pad(a.hour)}:${pad(a.minute)}`
    editor.repeatDaily = a.repeatDaily
    setDuration(a.durationMin || 30)
  } else {
    editor.id = ''
    editor.action = 'play'
    editor.type = 'at'
    editor.time = '07:00'
    editor.repeatDaily = false
    setDuration(30)
  }
  editor.open = true
}

const save = async () => {
  const t = parsedTime.value ?? { hour: 0, minute: 0 }
  const data = {
    action: editor.action,
    type: editor.type,
    hour: t.hour,
    minute: t.minute,
    repeatDaily: editor.type === 'at' && editor.repeatDaily,
    durationMin: editor.type === 'after' ? durationMin.value : 0,
  }
  if (editor.id) await store.update(editor.id, data)
  else await store.add(data)
  editor.open = false
  ui.notify(`${whenLabel(previewAt.value)} に${editor.action === 'play' ? '再生' : '停止'}します`)
}
</script>

<style lang="scss" scoped>
.wrap {
  max-width: 600px;
  margin: 0 auto;
}

.quick {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 0 4px;

  .v-chip {
    margin: 0;
  }
}

.alarm-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 6px 10px 12px;
  margin-bottom: 8px;
  border-radius: 16px;
  background: rgba(var(--v-theme-on-surface), 0.05);

  &.off {
    opacity: 0.55;
  }

  .kind {
    width: 42px;
    height: 42px;
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;

    &.play {
      background: rgba(var(--v-theme-primary), 0.18);
      color: rgb(var(--v-theme-primary));
    }

    &.stop {
      background: rgba(var(--v-theme-secondary), 0.2);
      color: rgb(var(--v-theme-secondary));
    }
  }

  .body {
    flex: 1;
    min-width: 0;
    cursor: pointer;
    border-radius: 10px;

    p {
      margin: 0;
    }

    .main {
      font-size: 1.4rem;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      line-height: 1.2;

      .action {
        font-size: 0.85rem;
        font-weight: 700;
        margin-left: 4px;
        opacity: 0.75;
      }
    }

    .sub {
      font-size: 0.76rem;
      opacity: 0.65;
      font-variant-numeric: tabular-nums;
    }
  }

  .v-switch {
    flex: 0 0 auto;
  }
}

.label {
  font-size: 0.78rem;
  font-weight: 800;
  opacity: 0.6;
  margin: 12px 0 6px;
}

.seg-group {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;

  .seg {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 42px;
    border-radius: 12px;
    font-weight: 800;
    font-size: 0.88rem;
    background: rgba(var(--v-theme-on-surface), 0.06);
    border: 2px solid transparent;

    &.active {
      border-color: rgb(var(--v-theme-primary));
      background: rgba(var(--v-theme-primary), 0.12);
      color: rgb(var(--v-theme-primary));
    }
  }
}

.duration {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
</style>
