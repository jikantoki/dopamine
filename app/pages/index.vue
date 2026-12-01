<template lang="pug">
.page
  PageHeader(title="ライブラリ" :subtitle="subtitle")
    v-btn(
      icon="mdi-magnify"
      variant="text"
      aria-label="検索"
      @click="$router.push({ path: '/search', query: { target: source } })"
    )
    template(v-if="source === 'local'")
      v-btn(
        icon="mdi-plus"
        variant="tonal"
        color="primary"
        aria-label="音楽を取り込む"
        @click="localRef?.openImport()"
      )
    template(v-else)
      v-btn(
        v-if="subsonicConfigured"
        icon="mdi-refresh"
        variant="text"
        aria-label="再読み込み"
        :loading="subsonicRef?.loading"
        @click="subsonicRef?.reload()"
      )
      //- サーバーの切り替え
      v-menu(location="bottom end")
        template(#activator="{ props: menuProps }")
          v-btn(
            v-bind="menuProps"
            icon="mdi-server-network"
            variant="text"
            aria-label="サーバーを切り替え"
          )
        v-list(density="comfortable" min-width="240")
          v-list-subheader サーバーを切り替え
          v-list-item(
            v-for="sv in settings.subsonicServers"
            :key="sv.id"
            :title="sv.name"
            :subtitle="`${sv.username} @ ${host(sv.url)}`"
            :active="sv.id === settings.activeServerId"
            color="primary"
            @click="switchServer(sv.id)"
          )
            template(#prepend)
              v-icon {{ sv.id === settings.activeServerId ? 'mdi-check-circle' : 'mdi-circle-outline' }}
          v-divider(v-if="settings.subsonicServers.length")
          v-list-item(
            prepend-icon="mdi-plus"
            title="サーバーを追加"
            @click="$router.push('/settings/subsonic-server')"
          )
          v-list-item(
            prepend-icon="mdi-cog-outline"
            title="サーバーを管理"
            @click="$router.push('/settings/subsonic')"
          )

  //- 音源の切り替え
  .source-toggle
    button.seg(
      type="button"
      :class="{ active: source === 'local' }"
      :aria-pressed="source === 'local'"
      @click="setSource('local')"
    )
      v-icon(size="18") mdi-folder-music-outline
      span ローカル
    button.seg(
      type="button"
      :class="{ active: source === 'subsonic' }"
      :aria-pressed="source === 'subsonic'"
      @click="setSource('subsonic')"
    )
      v-icon(size="18") mdi-server-network
      span Subsonic
    .thumb(:class="source")

  LocalLibrary(v-if="source === 'local'" ref="localRef")
  SubsonicBrowser(v-else ref="subsonicRef")
</template>

<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import LocalLibrary from '@/components/library/LocalLibrary.vue'
import SubsonicBrowser from '@/components/subsonic/SubsonicBrowser.vue'
import { isConfigured, normalizeServerUrl } from '@/lib/subsonic'
import { useLibraryStore } from '@/stores/library'
import { useSettingsStore } from '@/stores/settings'
import { useUiStore } from '@/stores/ui'

useHead({ title: 'ライブラリ | Dopamine' })

const route = useRoute()
const router = useRouter()
const settings = useSettingsStore()
const library = useLibraryStore()
const ui = useUiStore()

const localRef = ref<InstanceType<typeof LocalLibrary> | null>(null)
const subsonicRef = ref<InstanceType<typeof SubsonicBrowser> | null>(null)

// ?source=subsonic で開かれたらそちらを表示（設定画面からの遷移など）
if (route.query.source === 'local' || route.query.source === 'subsonic') {
  settings.library.source = route.query.source
}

const source = computed(() => settings.library.source)
const subsonicConfigured = computed(() => isConfigured(settings.subsonic))

const subtitle = computed(() => {
  if (source.value === 'local') {
    return library.tracks.length
      ? `ローカル ・ ${library.tracks.length}曲`
      : 'ローカルの音楽'
  }
  if (!subsonicConfigured.value) return 'Subsonic 未接続'
  const name = settings.activeServer?.name
  const count = settings.subsonicServers.length
  return `${name ?? host(settings.subsonic.url)}${count > 1 ? `（${count}台中）` : ''} ・ ${settings.subsonic.username}`
})

const host = (url: string) => normalizeServerUrl(url).replace(/^https?:\/\//, '')

const switchServer = (id: string) => {
  if (id === settings.activeServerId) return
  settings.activateServer(id)
  // フォルダの場所などはサーバーごとに違うのでリセット
  router.replace({ query: { source: 'subsonic', tab: route.query.tab } })
  ui.notify(`「${settings.activeServer?.name}」に切り替えました`)
}

const setSource = (s: 'local' | 'subsonic') => {
  if (settings.library.source === s) return
  settings.library.source = s
  // タブなどのクエリは音源ごとに異なるので消す
  router.replace({ query: {} })
}
</script>

<style lang="scss" scoped>
.source-toggle {
  position: relative;
  display: grid;
  grid-template-columns: 1fr 1fr;
  margin: 0 12px 8px;
  max-width: 736px;
  width: calc(100% - 24px);
  align-self: center;
  padding: 4px;
  border-radius: 99px;
  background: rgba(var(--v-theme-on-surface), 0.07);
  flex-shrink: 0;

  .seg {
    appearance: none;
    background: transparent;
    border: none;
    padding: 0;
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 38px;
    border-radius: 99px;
    font-weight: 800;
    font-size: 0.9rem;
    color: rgba(var(--v-theme-on-surface), 0.65);
    transition: color 0.2s ease;

    &.active {
      color: #fff;
    }
  }

  .thumb {
    position: absolute;
    top: 4px;
    bottom: 4px;
    left: 4px;
    width: calc(50% - 4px);
    border-radius: 99px;
    background: linear-gradient(
      120deg,
      rgb(var(--v-theme-primary)),
      rgb(var(--v-theme-secondary))
    );
    box-shadow: 0 4px 14px rgba(var(--v-theme-primary), 0.35);
    transition: transform 0.25s cubic-bezier(0.3, 0.7, 0.2, 1);

    &.subsonic {
      transform: translateX(100%);
    }
  }
}
</style>
