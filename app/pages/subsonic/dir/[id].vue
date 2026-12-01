<template lang="pug">
.page
  PageHeader(
    :title="dir?.name ?? 'フォルダ'"
    :subtitle="dir ? `${folders.length}フォルダ ・ ${tracks.length}曲` : undefined"
    back
    fallback="/?source=subsonic&tab=folders"
  )
  .page-body
    .page-narrow
      .d-flex.justify-center.pa-12(v-if="loading")
        v-progress-circular(indeterminate color="primary")
      v-alert.my-3(v-else-if="error" type="error" variant="tonal" density="compact") {{ error }}
      template(v-else-if="dir")
        v-list.bg-transparent.py-0(v-if="folders.length" density="comfortable")
          v-list-item(
            v-for="f in folders"
            :key="f.id"
            :title="f.title"
            :subtitle="f.artist"
            rounded="lg"
            @click="$router.push(`/subsonic/dir/${f.id}`)"
          )
            template(#prepend)
              CoverArt.mr-3(
                source="subsonic"
                :cover-id="f.coverArt"
                :size="44"
                :request-size="120"
                icon="mdi-folder-music"
              )
        template(v-if="tracks.length")
          .d-flex.ga-2.px-2.my-3
            v-btn(
              color="primary"
              rounded="pill"
              prepend-icon="mdi-play"
              @click="player.playList(tracks, 0, { shuffle: false })"
            ) 再生
            v-btn(
              variant="tonal"
              rounded="pill"
              prepend-icon="mdi-shuffle-variant"
              @click="player.shufflePlay(tracks)"
            ) シャッフル
          TrackList(:tracks="tracks")
        p.text-center.text-medium-emphasis.pa-8(v-if="!folders.length && !tracks.length") 空のフォルダです
</template>

<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import CoverArt from '@/components/media/CoverArt.vue'
import TrackList from '@/components/media/TrackList.vue'
import {
  subsonicApi,
  subsonicSongToPlayable,
  type SubsonicDirectory,
} from '@/lib/subsonic'
import { usePlayerStore } from '@/stores/player'
import { useSettingsStore } from '@/stores/settings'

const route = useRoute()
const settings = useSettingsStore()
const player = usePlayerStore()

const dir = ref<SubsonicDirectory | null>(null)
const loading = ref(true)
const error = ref('')

useHead({ title: computed(() => `${dir.value?.name ?? 'フォルダ'} | Dopamine`) })

const folders = computed(() => (dir.value?.child ?? []).filter((c) => c.isDir))
const tracks = computed(() =>
  (dir.value?.child ?? []).filter((c) => !c.isDir).map((s) => subsonicSongToPlayable(s)),
)

const load = async () => {
  loading.value = true
  error.value = ''
  try {
    dir.value = await subsonicApi.getMusicDirectory(
      settings.subsonic,
      String(route.params.id),
    )
  } catch (e: any) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}

watch(() => route.params.id, load, { immediate: true })
</script>
