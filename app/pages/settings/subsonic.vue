<template lang="pug">
.page
  PageHeader(title="Subsonic サーバー" back fallback="/settings")
  .page-body
    .form
      v-form(@submit.prevent="save")
        v-text-field(
          v-model="form.url"
          label="サーバー URL"
          placeholder="https://music.example.com"
          prepend-inner-icon="mdi-web"
          variant="outlined"
          inputmode="url"
          autocapitalize="off"
          autocomplete="url"
          hint="Navidrome / Airsonic / Gonic など。/rest より前の URL を入力"
          persistent-hint
        )
        v-text-field.mt-3(
          v-model="form.username"
          label="ユーザー名"
          prepend-inner-icon="mdi-account-outline"
          variant="outlined"
          autocapitalize="off"
          autocomplete="username"
        )
        v-text-field(
          v-model="form.password"
          label="パスワード"
          prepend-inner-icon="mdi-lock-outline"
          variant="outlined"
          :type="showPassword ? 'text' : 'password'"
          :append-inner-icon="showPassword ? 'mdi-eye-off' : 'mdi-eye'"
          autocomplete="current-password"
          @click:append-inner="showPassword = !showPassword"
        )
        v-select(
          v-model="form.maxBitRate"
          :items="bitRates"
          label="ストリーミング音質（最大ビットレート）"
          prepend-inner-icon="mdi-tune-vertical"
          variant="outlined"
          hint="モバイル回線では下げると通信量を節約できます（サーバー側でトランスコードが必要）"
          persistent-hint
        )
        v-switch.mt-2(
          v-model="form.legacyAuth"
          color="primary"
          inset
          hide-details
          label="旧方式の認証を使う"
        )
        p.text-caption.text-medium-emphasis.mt-n1.mb-4
          | 通常はオフ。トークン認証に対応していないサーバー（LDAP 連携など）でのみオンにしてください。

        v-alert.mb-4(
          v-if="testResult"
          :type="testResult.ok ? 'success' : 'error'"
          variant="tonal"
          density="compact"
        ) {{ testResult.message }}

        .d-flex.ga-2.flex-wrap
          v-btn(
            variant="tonal"
            prepend-icon="mdi-lan-connect"
            :loading="testing"
            :disabled="!canSave"
            @click="test"
          ) 接続テスト
          v-spacer
          v-btn(
            v-if="isConfigured(settings.subsonic)"
            variant="text"
            color="error"
            @click="disconnect"
          ) 接続解除
          v-btn(
            type="submit"
            color="primary"
            variant="flat"
            prepend-icon="mdi-content-save-outline"
            :loading="saving"
            :disabled="!canSave"
          ) 保存

      v-alert.mt-6(type="info" variant="tonal" density="compact" icon="mdi-information-outline")
        p.mb-1 ブラウザ版で接続できない場合は、サーバー側で CORS（Access-Control-Allow-Origin）を許可してください。Android アプリ版は CORS の影響を受けません。
        p.mb-0 パスワードはこの端末内にのみ保存されます。
</template>

<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'
import {
  isConfigured,
  normalizeServerUrl,
  subsonicApi,
  type SubsonicConfig,
} from '@/lib/subsonic'
import { useSettingsStore } from '@/stores/settings'
import { useUiStore } from '@/stores/ui'

useHead({ title: 'Subsonic サーバー | Dopamine' })

const settings = useSettingsStore()
const ui = useUiStore()
const router = useRouter()

const form = reactive<SubsonicConfig>({ ...settings.subsonic })
const showPassword = ref(false)
const testing = ref(false)
const saving = ref(false)
const testResult = ref<{ ok: boolean; message: string } | null>(null)

const bitRates = [
  { title: '無変換（オリジナル）', value: 0 },
  { title: '320 kbps', value: 320 },
  { title: '256 kbps', value: 256 },
  { title: '192 kbps', value: 192 },
  { title: '128 kbps', value: 128 },
  { title: '96 kbps', value: 96 },
]

const canSave = computed(() => !!(form.url && form.username && form.password))

const currentForm = (): SubsonicConfig => ({
  ...form,
  url: normalizeServerUrl(form.url),
  username: form.username.trim(),
})

const test = async () => {
  testing.value = true
  testResult.value = null
  try {
    const r = await subsonicApi.ping(currentForm())
    const server = [r.type, r.serverVersion].filter(Boolean).join(' ')
    testResult.value = {
      ok: true,
      message: `接続できました（API ${r.version}${server ? ` / ${server}` : ''}）`,
    }
    return true
  } catch (e: any) {
    testResult.value = { ok: false, message: e.message }
    return false
  } finally {
    testing.value = false
  }
}

const save = async () => {
  saving.value = true
  const ok = await test()
  saving.value = false
  if (!ok) return
  settings.subsonic = currentForm()
  form.url = settings.subsonic.url
  ui.notify('保存しました', 'success')
  router.push('/subsonic')
}

const disconnect = () => {
  settings.subsonic = {
    url: '',
    username: '',
    password: '',
    legacyAuth: false,
    maxBitRate: 0,
  }
  Object.assign(form, settings.subsonic)
  testResult.value = null
  ui.notify('接続を解除しました')
}
</script>

<style lang="scss" scoped>
.form {
  max-width: 560px;
  margin: 0 auto;
  padding: 8px 4px;
}
</style>
