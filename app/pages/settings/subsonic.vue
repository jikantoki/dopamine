<template lang="pug">
.page
  PageHeader(title="Subsonic サーバー" back fallback="/settings")
    v-btn(
      icon="mdi-plus"
      variant="tonal"
      color="primary"
      aria-label="サーバーを追加"
      @click="$router.push('/settings/subsonic-server')"
    )
  .page-body
    .wrap
      .empty-state(v-if="settings.subsonicServers.length === 0")
        v-icon(size="64") mdi-server-network-off
        p.title サーバーが登録されていません
        p.desc Navidrome・Airsonic・Gonic など、Subsonic API 互換のサーバーを複数登録して切り替えられます。
        v-btn(
          color="primary"
          rounded="pill"
          prepend-icon="mdi-plus"
          @click="$router.push('/settings/subsonic-server')"
        ) サーバーを追加

      template(v-else)
        p.text-caption.text-medium-emphasis.px-2.mb-2 タップすると使用するサーバーを切り替えます。
        .server(
          v-for="s in settings.subsonicServers"
          :key="s.id"
          v-ripple
          :class="{ active: s.id === settings.activeServerId }"
          @click="activate(s.id)"
        )
          .check
            v-icon(size="22") {{ s.id === settings.activeServerId ? 'mdi-check-circle' : 'mdi-circle-outline' }}
          .body
            p.name {{ s.name }}
            p.sub {{ s.username }} @ {{ host(s.url) }}
          v-btn(
            icon="mdi-pencil-outline"
            variant="text"
            size="small"
            aria-label="編集"
            @click.stop="$router.push({ path: '/settings/subsonic-server', query: { id: s.id } })"
          )

        v-btn.mt-2(
          block
          variant="tonal"
          rounded="lg"
          prepend-icon="mdi-plus"
          @click="$router.push('/settings/subsonic-server')"
        ) サーバーを追加
</template>

<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import { normalizeServerUrl } from '@/lib/subsonic'
import { useSettingsStore } from '@/stores/settings'
import { useUiStore } from '@/stores/ui'

useHead({ title: 'Subsonic サーバー | Dopamine' })

const settings = useSettingsStore()
const ui = useUiStore()

const host = (url: string) => normalizeServerUrl(url).replace(/^https?:\/\//, '')

const activate = (id: string) => {
  if (id === settings.activeServerId) return
  settings.activateServer(id)
  ui.notify(`「${settings.activeServer?.name}」に切り替えました`)
}
</script>

<style lang="scss" scoped>
.wrap {
  max-width: 600px;
  margin: 0 auto;
}

.server {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 6px 12px 14px;
  margin-bottom: 8px;
  border-radius: 16px;
  cursor: pointer;
  background: rgba(var(--v-theme-on-surface), 0.05);
  border: 2px solid transparent;

  .check {
    opacity: 0.45;
  }

  &.active {
    border-color: rgb(var(--v-theme-primary));
    background: rgba(var(--v-theme-primary), 0.1);

    .check {
      opacity: 1;
      color: rgb(var(--v-theme-primary));
    }
  }

  .body {
    flex: 1;
    min-width: 0;

    p {
      margin: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .name {
      font-weight: 800;
      font-size: 1rem;
    }

    .sub {
      font-size: 0.78rem;
      opacity: 0.65;
    }
  }
}
</style>
