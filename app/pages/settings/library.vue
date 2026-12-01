<template lang="pug">
.page
  PageHeader(title="ローカルライブラリ" back fallback="/settings")
  .page-body
    .settings-list
      .stats
        .stat
          p.v {{ library.tracks.length }}
          p.l 曲
        .stat
          p.v {{ library.folders.length }}
          p.l フォルダ
        .stat
          p.v {{ formatBytes(library.totalSize) }}
          p.l 音声ファイル

      p.text-body-2.text-medium-emphasis.px-2(v-if="storage")
        | ストレージ使用量: {{ formatBytes(storage.usage) }}
        template(v-if="storage.quota")  / 上限 約{{ formatBytes(storage.quota) }}

      p.section-title 並び順
      v-select(
        v-model="settings.library.sort"
        :items="sortOptions"
        label="フォルダ内の曲の並び順"
        variant="outlined"
        hide-details
      )

      p.section-title 危険な操作
      .setting-item(v-ripple @click="clearDialog = true")
        .icon(style="background: rgba(var(--v-theme-error), 0.15); color: rgb(var(--v-theme-error));")
          v-icon mdi-delete-sweep-outline
        .text
          p.title ライブラリをすべて削除
          p.description 取り込んだ曲・カバー画像をすべてアプリから削除します

  v-dialog(v-model="clearDialog" max-width="420")
    v-card(rounded="xl")
      v-card-title.font-weight-black すべて削除しますか？
      v-card-text {{ library.tracks.length }} 曲をライブラリから削除します。元のファイルは残りますが、この操作は取り消せません。
      v-card-actions
        v-spacer
        v-btn(variant="text" @click="clearDialog = false") キャンセル
        v-btn(color="error" variant="flat" :loading="clearing" @click="clearAll") すべて削除
</template>

<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import { estimateStorage } from '@/lib/localDb'
import { useLibraryStore } from '@/stores/library'
import { usePlayerStore } from '@/stores/player'
import { useSettingsStore } from '@/stores/settings'
import { useUiStore } from '@/stores/ui'

useHead({ title: 'ローカルライブラリ | Dopamine' })

const library = useLibraryStore()
const player = usePlayerStore()
const settings = useSettingsStore()
const ui = useUiStore()

const storage = ref<{ usage: number; quota: number } | null>(null)
const clearDialog = ref(false)
const clearing = ref(false)

const sortOptions = [
  { value: 'trackNo', title: 'アルバム・トラック番号順' },
  { value: 'title', title: 'タイトル順' },
  { value: 'artist', title: 'アーティスト順' },
  { value: 'fileName', title: 'ファイル名順' },
  { value: 'addedAt', title: '追加が新しい順' },
]

const refreshStorage = async () => {
  storage.value = await estimateStorage()
}

const clearAll = async () => {
  clearing.value = true
  try {
    // キューからローカル曲を外す
    player.removeKeys(
      new Set(
        player.queue.filter((t) => t.source === 'local').map((t) => t.key),
      ),
    )
    await library.clearAll()
    clearDialog.value = false
    ui.notify('ライブラリを削除しました')
    refreshStorage()
  } finally {
    clearing.value = false
  }
}

onMounted(refreshStorage)
</script>

<style lang="scss" scoped>
.stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin: 8px 0 12px;

  .stat {
    text-align: center;
    padding: 16px 8px;
    border-radius: 16px;
    background: rgba(var(--v-theme-primary), 0.1);

    p {
      margin: 0;
    }

    .v {
      font-size: 1.3rem;
      font-weight: 900;
      color: rgb(var(--v-theme-primary));
    }

    .l {
      font-size: 0.75rem;
      opacity: 0.65;
    }
  }
}
</style>
