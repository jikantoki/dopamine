<template lang="pug">
.cover-art(
  :style="{ width: sizeCss, height: sizeCss, borderRadius: radius }"
  :class="{ 'is-empty': !url || failed }"
)
  img(
    v-if="url && !failed"
    :src="url"
    loading="lazy"
    alt=""
    @error="failed = true"
  )
  v-icon(v-else :size="iconSize") {{ icon }}
</template>

<script setup lang="ts">
import { subsonicApi } from '@/lib/subsonic'
import type { TrackSource } from '@/lib/types'
import { useLibraryStore } from '@/stores/library'
import { useSettingsStore } from '@/stores/settings'

const props = withDefaults(
  defineProps<{
    source?: TrackSource
    coverId?: string
    /** Subsonic: 曲が属するサーバー（省略時は使用中のサーバー） */
    serverId?: string
    /** 直接 URL を指定する場合 */
    src?: string | null
    size?: number | string
    radius?: string
    icon?: string
    /** Subsonic に要求する画像サイズ */
    requestSize?: number
  }>(),
  {
    source: 'local',
    coverId: undefined,
    serverId: undefined,
    src: undefined,
    size: 48,
    radius: '8px',
    icon: 'mdi-music-note',
    requestSize: 300,
  },
)

const library = useLibraryStore()
const settings = useSettingsStore()
const url = ref<string | null>(null)
const failed = ref(false)

const sizeCss = computed(() =>
  typeof props.size === 'number' ? `${props.size}px` : props.size,
)
const iconSize = computed(() =>
  typeof props.size === 'number' ? Math.max(16, props.size * 0.42) : 48,
)

const resolve = async () => {
  failed.value = false
  if (props.src !== undefined) {
    url.value = props.src
    return
  }
  if (!props.coverId) {
    url.value = null
    return
  }
  if (props.source === 'subsonic') {
    url.value = subsonicApi.coverArtUrl(
      settings.serverConfig(props.serverId),
      props.coverId,
      props.requestSize,
    )
    return
  }
  const id = props.coverId
  const u = await library.coverUrl(id)
  if (props.coverId === id) url.value = u
}

watch(() => [props.source, props.coverId, props.src, props.serverId, settings.activeServerId], resolve, {
  immediate: true,
})
</script>

<style lang="scss" scoped>
.cover-art {
  flex-shrink: 0;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(
    135deg,
    rgba(var(--v-theme-primary), 0.35),
    rgba(var(--v-theme-secondary), 0.35)
  );
  color: rgba(var(--v-theme-on-surface), 0.8);

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
}
</style>
