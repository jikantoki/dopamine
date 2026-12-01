<template lang="pug">
.album-grid
  .album-card(
    v-for="a in albums"
    :key="a.id"
    v-ripple
    @click="$router.push(`/subsonic/album/${a.id}`)"
  )
    CoverArt(
      source="subsonic"
      :cover-id="a.coverArt"
      size="100%"
      radius="14px"
      icon="mdi-album"
    )
    p.name {{ a.name }}
    p.meta
      span {{ a.artist || '' }}
      span(v-if="a.year")  ・ {{ a.year }}
</template>

<script setup lang="ts">
import CoverArt from '@/components/media/CoverArt.vue'
import type { SubsonicAlbum } from '@/lib/subsonic'

defineProps<{ albums: SubsonicAlbum[] }>()
</script>

<style lang="scss" scoped>
.album-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 14px;
  padding: 0 4px;

  .album-card {
    cursor: pointer;
    border-radius: 16px;
    padding: 6px;
    min-width: 0;

    .cover-art {
      aspect-ratio: 1;
      height: auto !important;
    }

    p {
      margin: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .name {
      font-weight: 800;
      font-size: 0.9rem;
      margin-top: 8px;
    }

    .meta {
      font-size: 0.75rem;
      opacity: 0.6;
    }
  }
}
</style>
