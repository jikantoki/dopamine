<template lang="pug">
v-dialog(
  v-model="player.nowPlayingOpen"
  fullscreen
  transition="dialog-bottom-transition"
  scrim="false"
)
  .now-playing(
    v-if="track"
    ref="sheet"
    :class="{ dragging: drag.active }"
    :style="sheetStyle"
  )
    .backdrop(:style="player.coverUrl ? { backgroundImage: `url(${player.coverUrl})` } : {}")
    .np-inner(ref="inner" :class="settings.hidden.isAndroid15OrHigher ? 'android-15-or-higher' : ''")
      //- 下にスワイプで閉じられることを示すつまみ
      .grabber(aria-hidden="true")
      header.np-header
        .np-header-side
          v-btn(icon="mdi-chevron-down" variant="text" aria-label="閉じる" @click="player.nowPlayingOpen = false")
        .np-header-title
          p.label 再生中
          p.source
            v-icon(size="14") {{ track.source === 'subsonic' ? 'mdi-server-network' : 'mdi-folder-music-outline' }}
            span {{ track.source === 'subsonic' ? 'Subsonic' : (track.folder || 'ローカル') }}
        .np-header-side.right
          v-btn(icon="mdi-microphone-variant" variant="text" aria-label="歌詞・曲の詳細" @click="openDetail")
          v-btn(icon="mdi-playlist-music" variant="text" aria-label="再生キュー" @click="player.queueOpen = true")

      .np-cover
        CoverArt(
          :src="player.coverUrl"
          size="100%"
          radius="20px"
          icon="mdi-music-circle"
        )

      .np-meta
        h2.np-title {{ track.title }}
        p.np-artist {{ track.artist || 'アーティスト不明' }}
        p.np-album(
          v-if="track.album"
          :class="{ link: track.source === 'subsonic' && track.albumId && (!track.serverId || track.serverId === settings.activeServerId) }"
          @click="openAlbum"
        ) {{ track.album }}
        p.np-error(v-if="player.error") ⚠ {{ player.error }}

      .np-seek
        v-slider(
          :model-value="seekValue"
          :max="Math.max(player.duration, 1)"
          :step="0.1"
          color="primary"
          track-color="rgba(var(--v-theme-on-surface), 0.25)"
          hide-details
          @update:model-value="onSeekInput"
          @start="dragging = true"
          @end="onSeekEnd"
        )
        .times
          span {{ formatDuration(seekValue) }}
          span.remain(v-if="player.duration > 0") -{{ formatDuration((player.duration - seekValue) / settings.playback.rate) }} ({{ formatRate(settings.playback.rate) }})
          span {{ formatDuration(player.duration) }}

      .np-controls
        v-btn(
          icon="mdi-shuffle-variant"
          variant="text"
          :color="player.shuffle ? 'primary' : undefined"
          aria-label="シャッフル"
          @click="player.toggleShuffle()"
        )
        v-btn(icon="mdi-skip-previous" variant="text" size="x-large" aria-label="前の曲" @click="player.prev()")
        v-btn.play-btn(
          :icon="player.isPlaying ? 'mdi-pause' : 'mdi-play'"
          color="primary"
          size="x-large"
          :loading="player.buffering && player.isPlaying"
          :aria-label="player.isPlaying ? '一時停止' : '再生'"
          @click="player.toggle()"
        )
        v-btn(icon="mdi-skip-next" variant="text" size="x-large" aria-label="次の曲" :disabled="!player.hasNext" @click="player.next()")
        v-btn(
          :icon="player.repeat === 'one' ? 'mdi-repeat-once' : 'mdi-repeat'"
          variant="text"
          :color="player.repeat !== 'off' ? 'primary' : undefined"
          aria-label="リピート"
          @click="player.cycleRepeat()"
        )

      .np-sub-controls
        v-btn(icon="mdi-rewind-10" variant="text" aria-label="10秒戻る" @click="player.seekBy(-10)")
        .speed-group
          button.speed-btn(type="button" @click="openSheet('speed')")
            v-icon(size="18") mdi-speedometer
            span {{ formatRate(settings.playback.rate) }}
          button.eq-btn(
            type="button"
            :class="{ active: settings.equalizer.enabled }"
            aria-label="イコライザ"
            @click="openSheet('eq')"
          )
            v-icon(size="18") mdi-tune-vertical-variant
            span EQ
        v-btn(icon="mdi-fast-forward-10" variant="text" aria-label="10秒進む" @click="player.seekBy(10)")
      //- アラーム・タイマー（有効なものがあれば残り時間）
      .np-alarm
        button.alarm-btn(type="button" :class="{ active: !!alarms.next }" @click="openAlarm")
          v-icon(size="16") {{ alarms.next?.action === 'stop' ? 'mdi-timer-sand' : 'mdi-alarm' }}
          span(v-if="alarms.next") {{ alarms.next.action === 'stop' ? '停止' : '再生' }}まで {{ formatDuration((alarms.next.nextAt - alarms.now) / 1000) }}
          span(v-else) アラーム・タイマー

      .np-volume(v-if="!isNative")
        v-icon(size="18") mdi-volume-low
        v-slider(
          :model-value="settings.playback.volume"
          :min="0"
          :max="1"
          :step="0.01"
          hide-details
          density="compact"
          color="primary"
          @update:model-value="(v: number) => player.setVolume(v)"
        )
        v-icon(size="18") mdi-volume-high
</template>

<script setup lang="ts">
import { Capacitor } from '@capacitor/core'
import CoverArt from '@/components/media/CoverArt.vue'
import { useAlarmStore } from '@/stores/alarms'
import { usePlayerStore } from '@/stores/player'
import { useSettingsStore } from '@/stores/settings'

const player = usePlayerStore()
const settings = useSettingsStore()
const alarms = useAlarmStore()
const router = useRouter()

const openDetail = () => {
  const t = track.value
  if (!t) return
  player.nowPlayingOpen = false
  router.push({ path: '/track', query: { key: t.key, tab: 'lyrics' } })
}

const openSheet = (tab: 'speed' | 'eq') => {
  player.speedTab = tab
  player.speedOpen = true
}

const openAlarm = () => {
  player.nowPlayingOpen = false
  router.push('/settings/alarm')
}

const isNative = Capacitor.isNativePlatform()
const track = computed(() => player.current)

const dragging = ref(false)
const dragValue = ref(0)
const seekValue = computed(() =>
  dragging.value ? dragValue.value : player.currentTime,
)

const onSeekInput = (v: number) => {
  dragValue.value = v
  if (!dragging.value) player.seek(v)
}

const onSeekEnd = (v: number) => {
  dragging.value = false
  player.seek(v)
}

const openAlbum = () => {
  const t = track.value
  if (
    t?.source === 'subsonic' &&
    t.albumId &&
    (!t.serverId || t.serverId === settings.activeServerId)
  ) {
    player.nowPlayingOpen = false
    router.push(`/subsonic/album/${t.albumId}`)
  }
}

// ================= 下スワイプで閉じる =================
const sheet = ref<HTMLElement | null>(null)
const inner = ref<HTMLElement | null>(null)
const drag = reactive({
  active: false,
  startY: 0,
  startX: 0,
  dy: 0,
  startTime: 0,
  decided: false,
})
const closing = ref(false)

const sheetStyle = computed(() => {
  if (closing.value) {
    return { transform: 'translateY(100%)', transition: 'transform 0.22s ease-in' }
  }
  if (!drag.active || drag.dy <= 0) return {}
  return {
    transform: `translateY(${drag.dy}px)`,
    borderRadius: '24px 24px 0 0',
  }
})

/** スライダーやボタンの上から始まった操作はスワイプとして扱わない */
const isInteractive = (el: EventTarget | null) =>
  el instanceof Element && !!el.closest('.v-slider, .v-btn, button, input')

const dragStart = (x: number, y: number, target: EventTarget | null) => {
  if (isInteractive(target)) return
  // 中身をスクロールしている途中なら閉じない
  if ((inner.value?.scrollTop ?? 0) > 0) return
  drag.active = true
  drag.decided = false
  drag.startX = x
  drag.startY = y
  drag.dy = 0
  drag.startTime = performance.now()
}

/** @returns スワイプとして処理したら true（スクロールを止める） */
const dragMove = (x: number, y: number) => {
  if (!drag.active) return false
  const dy = y - drag.startY
  const dx = x - drag.startX
  if (!drag.decided) {
    if (Math.abs(dy) < 8 && Math.abs(dx) < 8) return false
    // 横方向・上方向の動きはスワイプとして扱わない（スクロールに任せる）
    if (dy <= 0 || Math.abs(dx) > Math.abs(dy)) {
      drag.active = false
      return false
    }
    drag.decided = true
  }
  drag.dy = Math.max(0, dy)
  return true
}

const dragEnd = () => {
  if (!drag.active) return
  const elapsed = Math.max(1, performance.now() - drag.startTime)
  const velocity = drag.dy / elapsed // px/ms
  const height = sheet.value?.clientHeight ?? window.innerHeight
  const shouldClose =
    drag.decided &&
    (drag.dy > height * 0.22 || (velocity > 0.6 && drag.dy > 80))
  drag.active = false
  if (shouldClose) {
    closing.value = true
    setTimeout(() => {
      player.nowPlayingOpen = false
      closing.value = false
      drag.dy = 0
    }, 200)
  } else {
    drag.dy = 0
  }
}

// タッチ：スワイプと判定したときだけスクロールを止めたいので passive: false で登録
const onTouchStart = (e: TouchEvent) => {
  const t = e.touches[0]
  if (e.touches.length !== 1 || !t) return
  dragStart(t.clientX, t.clientY, e.target)
}
const onTouchMove = (e: TouchEvent) => {
  const t = e.touches[0]
  if (!t) return
  if (dragMove(t.clientX, t.clientY) && e.cancelable) e.preventDefault()
}

// マウス（PC の Web 版）
const onMouseDown = (e: MouseEvent) => {
  if (e.button !== 0) return
  dragStart(e.clientX, e.clientY, e.target)
  if (!drag.active) return
  const move = (ev: MouseEvent) => {
    if (dragMove(ev.clientX, ev.clientY)) ev.preventDefault()
  }
  const up = () => {
    window.removeEventListener('mousemove', move)
    window.removeEventListener('mouseup', up)
    dragEnd()
  }
  window.addEventListener('mousemove', move)
  window.addEventListener('mouseup', up)
}

watch(sheet, (el, old) => {
  if (old) {
    old.removeEventListener('touchstart', onTouchStart)
    old.removeEventListener('touchmove', onTouchMove)
    old.removeEventListener('touchend', dragEnd)
    old.removeEventListener('touchcancel', dragEnd)
    old.removeEventListener('mousedown', onMouseDown)
  }
  if (el) {
    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('touchend', dragEnd)
    el.addEventListener('touchcancel', dragEnd)
    el.addEventListener('mousedown', onMouseDown)
  }
})

// 曲が無くなったら閉じる
watch(track, (t) => {
  if (!t) player.nowPlayingOpen = false
})
</script>

<style lang="scss" scoped>
.now-playing {
  position: relative;
  width: 100%;
  height: 100%;
  background: rgb(var(--v-theme-background));
  overflow: hidden;

  transition: transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1),
    border-radius 0.25s ease;
  will-change: transform;

  &.dragging {
    transition: none;
  }

  :deep(img) {
    -webkit-user-drag: none;
    user-select: none;
    pointer-events: none;
  }

  .grabber {
    width: 40px;
    height: 5px;
    border-radius: 99px;
    background: rgba(var(--v-theme-on-surface), 0.35);
    margin: 4px auto 0;
    flex-shrink: 0;
  }

  .backdrop {
    position: absolute;
    inset: -40px;
    background-size: cover;
    background-position: center;
    filter: blur(48px) saturate(1.4);
    opacity: 0.45;
    background-image: radial-gradient(
        circle at 20% 20%,
        rgba(var(--v-theme-primary), 0.6),
        transparent 55%
      ),
      radial-gradient(
        circle at 80% 70%,
        rgba(var(--v-theme-secondary), 0.6),
        transparent 55%
      );
  }

  .np-inner {
    position: relative;
    height: 100%;
    max-width: 520px;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    padding: 8px 20px 24px;
    overflow-y: auto;

    &.android-15-or-higher {
      padding-top: 48px;
      padding-bottom: 40px;
    }
  }

  .np-header {
    display: flex;
    align-items: center;
    margin: 0 -12px;

    .np-header-side {
      flex: 0 0 96px;
      display: flex;

      &.right {
        justify-content: flex-end;
      }
    }

    .np-header-title {
      flex: 1;
      text-align: center;
      min-width: 0;

      p {
        margin: 0;
      }

      .label {
        font-size: 0.7rem;
        letter-spacing: 0.2em;
        opacity: 0.6;
      }

      .source {
        font-size: 0.85rem;
        font-weight: 700;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 4px;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }
  }

  .np-cover {
    width: min(100%, 42vh);
    aspect-ratio: 1;
    margin: 16px auto 20px;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.45);
    border-radius: 20px;
  }

  .np-meta {
    text-align: center;

    p,
    h2 {
      margin: 0;
    }

    .np-title {
      font-size: 1.45rem;
      font-weight: 900;
      line-height: 1.3;
    }

    .np-artist {
      font-size: 1rem;
      opacity: 0.8;
      margin-top: 4px;
    }

    .np-album {
      font-size: 0.85rem;
      opacity: 0.55;

      &.link {
        text-decoration: underline;
        cursor: pointer;
      }
    }

    .np-error {
      color: rgb(var(--v-theme-error));
      font-size: 0.85rem;
      margin-top: 4px;
    }
  }

  .np-seek {
    margin-top: 16px;

    .times {
      display: flex;
      justify-content: space-between;
      font-size: 0.75rem;
      font-variant-numeric: tabular-nums;
      opacity: 0.7;
      padding: 0 4px;

      .remain {
        opacity: 0.8;
      }
    }
  }

  .np-controls {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 8px;

    .play-btn {
      width: 76px;
      height: 76px;
      box-shadow: 0 10px 30px rgba(var(--v-theme-primary), 0.45);
    }
  }

  .np-sub-controls {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 14px;
    margin-top: 12px;

    .speed-group {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .eq-btn {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 8px 12px;
      border-radius: 99px;
      background: rgba(var(--v-theme-on-surface), 0.08);
      font-weight: 800;
      font-size: 0.85rem;
      opacity: 0.75;

      &.active {
        background: rgba(var(--v-theme-primary), 0.16);
        color: rgb(var(--v-theme-primary));
        opacity: 1;
      }
    }

    .speed-btn {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 8px 18px;
      border-radius: 99px;
      background: rgba(var(--v-theme-primary), 0.16);
      color: rgb(var(--v-theme-primary));
      font-weight: 800;
      font-variant-numeric: tabular-nums;
    }
  }

  .np-alarm {
    display: flex;
    justify-content: center;
    margin-top: 10px;

    .alarm-btn {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 14px;
      border-radius: 99px;
      font-size: 0.8rem;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      opacity: 0.7;
      background: rgba(var(--v-theme-on-surface), 0.06);

      &.active {
        opacity: 1;
        color: rgb(var(--v-theme-secondary));
        background: rgba(var(--v-theme-secondary), 0.16);
      }
    }
  }

  .np-volume {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 16px;
    opacity: 0.85;
  }
}
</style>
