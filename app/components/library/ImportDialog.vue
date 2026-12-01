<template lang="pug">
v-dialog(
  :model-value="modelValue"
  max-width="520"
  :persistent="library.importing"
  @update:model-value="(v: boolean) => emit('update:modelValue', v)"
)
  v-card.import-card
    v-card-title.font-weight-black 音楽を取り込む

    //- 取り込み中
    v-card-text(v-if="library.importing && library.importProgress")
      p.mb-2 {{ library.importProgress.done }} / {{ library.importProgress.total }} 曲
      v-progress-linear(
        :model-value="library.importProgress.total ? (library.importProgress.done / library.importProgress.total) * 100 : 0"
        color="primary"
        height="8"
        rounded
      )
      p.current-file {{ library.importProgress.current }}
      p.text-caption.mt-2 タグ（タイトル・アーティスト・アルバム）とカバー画像を読み取っています。画面を閉じずにお待ちください。

    //- 結果
    v-card-text(v-else-if="result")
      v-alert(type="success" variant="tonal" density="compact")
        | {{ result.imported }} 曲を取り込みました
      p.mt-2(v-if="result.skipped") 音声ではないファイル {{ result.skipped }} 件はスキップしました。
      p.mt-2(v-if="result.duplicates") 取り込み済みの {{ result.duplicates }} 曲はスキップしました。
      p.mt-2.text-error(v-if="result.errors.length")
        | 取り込みに失敗: {{ result.errors.slice(0, 5).join(', ') }}{{ result.errors.length > 5 ? ` ほか${result.errors.length - 5}件` : '' }}

    //- ファイル選択（Android：システムのファイル選択画面）
    v-card-text(v-else-if="nativeMode")
      v-combobox(
        v-model="folderName"
        :items="library.folders.map((f) => f.name)"
        label="保存先フォルダ名（ファイルを選ぶ場合）"
        prepend-inner-icon="mdi-folder-outline"
        variant="outlined"
        hide-details
      )
      .pickers.mt-4
        button.picker(type="button" v-ripple @click="runNative('files')")
          v-icon(size="32") mdi-file-music-outline
          span ファイルを選択
          small 上のフォルダ名でまとめます
        button.picker(type="button" v-ripple @click="runNative('folder')")
          v-icon(size="32") mdi-folder-music-outline
          span フォルダを選択
          small 中のフォルダ構成ごと
      p.text-error.text-body-2.mt-3(v-if="nativeError") {{ nativeError }}
      p.note
        | ファイルはコピーせず、元の場所から再生します（容量を使いません）。元のファイルを移動・削除すると再生できなくなります。たくさんの曲はフォルダ単位で取り込むのがおすすめです。

    //- ファイル選択（Web）
    v-card-text(v-else)
      .pickers
        button.picker(type="button" v-ripple @click="fileInput?.click()")
          v-icon(size="32") mdi-file-music-outline
          span ファイルを選択
          small 複数選択できます
        button.picker(
          v-if="folderPickSupported"
          type="button"
          v-ripple
          @click="folderInput?.click()"
        )
          v-icon(size="32") mdi-folder-music-outline
          span フォルダを選択
          small 中のフォルダ構成ごと
      input.hidden-input(
        ref="fileInput"
        type="file"
        multiple
        :accept="AUDIO_ACCEPT"
        @change="onPick($event, false)"
      )
      input.hidden-input(
        ref="folderInput"
        type="file"
        multiple
        webkitdirectory
        @change="onPick($event, true)"
      )

      template(v-if="pending.length")
        v-alert.mt-4(type="info" variant="tonal" density="compact")
          | {{ audioCount }} 曲を選択中
          template(v-if="lrcCount")  ・歌詞ファイル {{ lrcCount }} 件
          template(v-if="pending.length - audioCount - lrcCount > 0")  （音声以外 {{ pending.length - audioCount - lrcCount }} 件は除外）

        v-switch.mt-2(
          v-if="fromFolder"
          v-model="keepStructure"
          color="primary"
          inset
          hide-details
          density="compact"
          label="選んだフォルダの構成をそのまま使う"
        )
        v-combobox.mt-3(
          v-if="!fromFolder || !keepStructure"
          v-model="folderName"
          :items="library.folders.map((f) => f.name)"
          label="保存先フォルダ名"
          hint="既存のフォルダを選ぶか、新しい名前を入力"
          persistent-hint
          prepend-inner-icon="mdi-folder-outline"
          variant="outlined"
        )
      p.note
        | 選んだファイルはアプリ内（端末のストレージ）にコピーして保存します。元のファイルを移動・削除しても再生できます。

    v-card-actions
      v-spacer
      template(v-if="result")
        v-btn(variant="text" @click="reset") 続けて取り込む
        v-btn(color="primary" variant="flat" @click="close") 閉じる
      template(v-else-if="nativeMode")
        v-btn(variant="text" :disabled="library.importing" @click="close") 閉じる
      template(v-else)
        v-btn(variant="text" :disabled="library.importing" @click="close") キャンセル
        v-btn(
          color="primary"
          variant="flat"
          :disabled="audioCount === 0 || library.importing"
          :loading="library.importing"
          @click="runImport"
        ) 取り込む
</template>

<script setup lang="ts">
import { Capacitor } from '@capacitor/core'
import {
  AUDIO_ACCEPT,
  DEFAULT_FOLDER,
  folderFromRelativePath,
  isAudioFile,
} from '@/lib/importer'
import { requestPersistentStorage } from '@/lib/localDb'
import { useNativeLibrary } from '@/lib/native'
import { useLibraryStore } from '@/stores/library'

const props = defineProps<{
  modelValue: boolean
  /** 初期フォルダ名（フォルダ画面から開いた場合など） */
  defaultFolder?: string
}>()
const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  done: [count: number]
}>()

const library = useLibraryStore()

const fileInput = ref<HTMLInputElement | null>(null)
const folderInput = ref<HTMLInputElement | null>(null)
const pending = ref<File[]>([])
const fromFolder = ref(false)
const keepStructure = ref(true)
const folderName = ref('')
const result = ref<{
  imported: number
  skipped: number
  duplicates?: number
  errors: string[]
} | null>(null)

/** Android はシステムのファイル選択画面（SAF）で取り込む */
const nativeMode = useNativeLibrary()
const nativeError = ref('')

const runNative = async (mode: 'files' | 'folder') => {
  nativeError.value = ''
  try {
    const r = await library.importNative(
      mode,
      (folderName.value || '').trim() || DEFAULT_FOLDER,
    )
    if (!r) return
    result.value = {
      imported: r.imported.length,
      skipped: r.skipped,
      duplicates: r.duplicates,
      errors: r.errors,
    }
    emit('done', r.imported.length)
  } catch (e: any) {
    nativeError.value = `取り込みに失敗しました: ${e?.message ?? e}`
  }
}

/** Android の WebView はフォルダ選択に対応していないので Web のみ表示 */
const folderPickSupported = computed(
  () =>
    !Capacitor.isNativePlatform() &&
    typeof document !== 'undefined' &&
    'webkitdirectory' in document.createElement('input'),
)

const audioCount = computed(() => pending.value.filter(isAudioFile).length)
const lrcCount = computed(() => pending.value.filter((f) => /\.lrc$/i.test(f.name)).length)

const today = () => {
  const d = new Date()
  return `取り込み ${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const onPick = (ev: Event, folder: boolean) => {
  const input = ev.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (files.length === 0) return
  pending.value = files
  fromFolder.value = folder
  if (folder) {
    const first = files.find(isAudioFile)
    const rel = first ? folderFromRelativePath(first) : null
    folderName.value = rel?.split('/')[0] ?? folderName.value
  }
}

const runImport = async () => {
  await requestPersistentStorage()
  const name = (folderName.value || '').trim() || DEFAULT_FOLDER
  const r = await library.import(
    pending.value,
    name,
    fromFolder.value && keepStructure.value,
  )
  result.value = {
    imported: r.imported.length,
    skipped: r.skipped,
    errors: r.errors,
  }
  pending.value = []
  emit('done', r.imported.length)
}

const reset = () => {
  result.value = null
  pending.value = []
  nativeError.value = ''
}

const close = () => {
  emit('update:modelValue', false)
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      reset()
      folderName.value = props.defaultFolder ?? today()
      keepStructure.value = true
    }
  },
)
</script>

<style lang="scss" scoped>
.import-card {
  border-radius: 20px !important;
}

.pickers {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 12px;

  .picker {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 20px 8px;
    border-radius: 16px;
    border: 2px dashed rgba(var(--v-theme-primary), 0.5);
    background: rgba(var(--v-theme-primary), 0.06);
    color: rgb(var(--v-theme-on-surface));

    span {
      font-weight: 800;
    }

    small {
      opacity: 0.6;
      font-size: 0.72rem;
    }

    .v-icon {
      color: rgb(var(--v-theme-primary));
    }
  }
}

.hidden-input {
  display: none;
}

.current-file {
  font-size: 0.8rem;
  opacity: 0.7;
  margin-top: 8px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.note {
  font-size: 0.72rem;
  opacity: 0.55;
  margin-top: 16px;
  margin-bottom: 0;
}
</style>
