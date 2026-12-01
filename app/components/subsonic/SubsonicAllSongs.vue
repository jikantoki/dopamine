<template lang="pug">
.all-songs
  .loading-state(v-if="store.loading && !store.loaded")
    v-progress-circular(indeterminate color="primary")
    p 曲一覧を読み込んでいます… {{ store.progress ? `${store.progress}曲` : '' }}

  v-alert.my-3(v-else-if="store.error && !store.loaded" type="error" variant="tonal" density="compact")
    | {{ store.error }}
    template(#append)
      v-btn(size="small" variant="text" @click="store.load(true)") 再試行

  template(v-else-if="store.loaded")
    .head
      span.count {{ list.length }}曲（曲名順）
      v-spacer
      v-btn(
        size="small"
        color="primary"
        rounded="pill"
        prepend-icon="mdi-play"
        :disabled="!list.length"
        @click="player.playList(list, 0, { shuffle: false })"
      ) すべて再生
      v-btn(
        size="small"
        variant="tonal"
        rounded="pill"
        icon="mdi-shuffle-variant"
        aria-label="シャッフル再生"
        :disabled="!list.length"
        @click="player.shufflePlay(list)"
      )
    //- 曲数が多くても軽く表示できるよう、スクロールに合わせて少しずつ描画する
    TrackList(:tracks="shown" :play-list="list")
    .sentinel(ref="sentinel")
</template>

<script setup lang="ts">
import TrackList from '@/components/media/TrackList.vue'
import { usePlayerStore } from '@/stores/player'
import { useSubsonicLibraryStore } from '@/stores/subsonicLibrary'

const store = useSubsonicLibraryStore()
const player = usePlayerStore()

const CHUNK = 150
const limit = ref(CHUNK)
const list = computed(() => store.byTitle)
const shown = computed(() => list.value.slice(0, limit.value))

const sentinel = ref<HTMLElement | null>(null)
let observer: IntersectionObserver | null = null

watch(sentinel, (el) => {
  observer?.disconnect()
  if (!el) return
  observer = new IntersectionObserver(
    (entries) => {
      if (entries.some((e) => e.isIntersecting) && limit.value < list.value.length) {
        limit.value += CHUNK
      }
    },
    { rootMargin: '600px' },
  )
  observer.observe(el)
})

onMounted(() => store.ensure())
onBeforeUnmount(() => observer?.disconnect())
</script>

<style lang="scss" scoped>
.loading-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 48px 0;

  p {
    margin: 0;
    font-size: 0.85rem;
    opacity: 0.7;
  }
}

.head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 4px 8px 8px;

  .count {
    font-size: 0.8rem;
    opacity: 0.65;
  }
}

.sentinel {
  height: 1px;
}
</style>
