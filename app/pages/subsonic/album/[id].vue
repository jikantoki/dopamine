<template lang="pug">
.page
  PageHeader(
    :title="album?.name ?? 'アルバム'"
    :subtitle="album?.artist"
    back
    fallback="/?source=subsonic"
  )
  .page-body
    .page-narrow
      .d-flex.justify-center.pa-12(v-if="loading")
        v-progress-circular(indeterminate color="primary")
      v-alert.my-3(v-else-if="error" type="error" variant="tonal" density="compact") {{ error }}
      template(v-else-if="album")
        .hero
          CoverArt(
            source="subsonic"
            :cover-id="album.coverArt"
            :size="150"
            radius="18px"
            :request-size="400"
            icon="mdi-album"
          )
          .hero-info
            p.name {{ album.name }}
            p.artist(
              :class="{ link: !!album.artistId }"
              @click="album.artistId && $router.push(`/subsonic/artist/${album.artistId}`)"
            ) {{ album.artist }}
            p.meta
              span(v-if="album.year") {{ album.year }} ・
              span {{ tracks.length }}曲
              span(v-if="album.duration")  ・ {{ formatTotalDuration(album.duration) }}
            .hero-actions
              v-btn(
                color="primary"
                rounded="pill"
                prepend-icon="mdi-play"
                @click="player.playList(tracks, 0, { shuffle: false })"
              ) 再生
              v-btn(
                variant="tonal"
                rounded="pill"
                icon="mdi-shuffle-variant"
                aria-label="シャッフル再生"
                @click="player.shufflePlay(tracks)"
              )
              v-btn(
                variant="tonal"
                rounded="pill"
                icon="mdi-playlist-plus"
                aria-label="キューに追加"
                @click="player.addToQueue(tracks); ui.notify('キューに追加しました')"
              )
        TrackList(:tracks="tracks" :show-cover="false" :show-album="false")
</template>

<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import CoverArt from '@/components/media/CoverArt.vue'
import TrackList from '@/components/media/TrackList.vue'
import {
  subsonicApi,
  subsonicSongToPlayable,
  type SubsonicAlbum,
} from '@/lib/subsonic'
import { usePlayerStore } from '@/stores/player'
import { useSettingsStore } from '@/stores/settings'
import { useUiStore } from '@/stores/ui'

const route = useRoute()
const settings = useSettingsStore()
const player = usePlayerStore()
const ui = useUiStore()

const album = ref<SubsonicAlbum | null>(null)
const loading = ref(true)
const error = ref('')

useHead({ title: computed(() => `${album.value?.name ?? 'アルバム'} | Dopamine`) })

const tracks = computed(() =>
  (album.value?.song ?? []).map((s) => subsonicSongToPlayable(s)),
)

const load = async () => {
  loading.value = true
  error.value = ''
  try {
    album.value = await subsonicApi.getAlbum(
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

<style lang="scss" scoped>
.hero {
  display: flex;
  gap: 18px;
  padding: 8px 8px 16px;
  align-items: flex-end;
  flex-wrap: wrap;

  .hero-info {
    flex: 1;
    min-width: 180px;

    p {
      margin: 0;
    }

    .name {
      font-size: 1.3rem;
      font-weight: 900;
      line-height: 1.3;
    }

    .artist {
      opacity: 0.8;

      &.link {
        cursor: pointer;
        text-decoration: underline;
      }
    }

    .meta {
      font-size: 0.8rem;
      opacity: 0.6;
      margin-top: 2px;
    }
  }

  .hero-actions {
    display: flex;
    gap: 8px;
    margin-top: 12px;
  }
}
</style>
