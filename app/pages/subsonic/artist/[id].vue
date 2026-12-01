<template lang="pug">
.page
  PageHeader(
    :title="artist?.name ?? 'アーティスト'"
    :subtitle="artist ? `${artist.album?.length ?? 0}枚のアルバム` : undefined"
    back
    fallback="/?source=subsonic&tab=artists"
  )
    v-btn(
      v-if="artist?.album?.length"
      icon="mdi-shuffle-variant"
      variant="text"
      aria-label="全曲シャッフル"
      :loading="shuffling"
      @click="shuffleAll"
    )
  .page-body
    .page-narrow
      .d-flex.justify-center.pa-12(v-if="loading")
        v-progress-circular(indeterminate color="primary")
      v-alert.my-3(v-else-if="error" type="error" variant="tonal" density="compact") {{ error }}
      AlbumGrid.mt-2(v-else-if="artist" :albums="artist.album ?? []")
</template>

<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import AlbumGrid from '@/components/subsonic/AlbumGrid.vue'
import {
  subsonicApi,
  subsonicSongToPlayable,
  type SubsonicArtist,
} from '@/lib/subsonic'
import { usePlayerStore } from '@/stores/player'
import { useSettingsStore } from '@/stores/settings'
import { useUiStore } from '@/stores/ui'

const route = useRoute()
const settings = useSettingsStore()
const player = usePlayerStore()
const ui = useUiStore()

const artist = ref<SubsonicArtist | null>(null)
const loading = ref(true)
const error = ref('')
const shuffling = ref(false)

useHead({
  title: computed(() => `${artist.value?.name ?? 'アーティスト'} | Dopamine`),
})

const load = async () => {
  loading.value = true
  error.value = ''
  try {
    artist.value = await subsonicApi.getArtist(
      settings.subsonic,
      String(route.params.id),
    )
  } catch (e: any) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

/** アーティストの全アルバムの曲をまとめてシャッフル再生 */
const shuffleAll = async () => {
  if (!artist.value?.album) return
  shuffling.value = true
  try {
    const albums = await Promise.all(
      artist.value.album.map((a) =>
        subsonicApi.getAlbum(settings.subsonic, a.id),
      ),
    )
    const tracks = albums.flatMap((a) =>
      (a.song ?? []).map((s) => subsonicSongToPlayable(s)),
    )
    await player.shufflePlay(tracks)
  } catch (e: any) {
    ui.notify(e.message, 'error')
  } finally {
    shuffling.value = false
  }
}

watch(() => route.params.id, load, { immediate: true })
</script>
