<template lang="pug">
header.page-header
  v-btn(
    v-if="back"
    icon="mdi-arrow-left"
    variant="text"
    density="comfortable"
    aria-label="戻る"
    @click="goBack"
  )
  .titles
    h1.title {{ title }}
    p.subtitle(v-if="subtitle") {{ subtitle }}
  .actions
    slot
</template>

<script setup lang="ts">
const props = defineProps<{
  title: string
  subtitle?: string
  back?: boolean
  /** 履歴が無いときの戻り先 */
  fallback?: string
}>()

const router = useRouter()

const goBack = () => {
  if (window.history.state?.back) router.back()
  else router.push(props.fallback ?? '/')
}
</script>

<style lang="scss" scoped>
.page-header {
  display: flex;
  align-items: center;
  gap: 4px;
  min-height: 60px;
  padding: 8px 8px 8px 16px;
  flex-shrink: 0;

  .v-btn {
    margin-left: -8px;
  }

  .titles {
    flex: 1;
    min-width: 0;
  }

  .title {
    font-size: 1.45rem;
    font-weight: 900;
    letter-spacing: 0.01em;
    line-height: 1.2;
    margin: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .subtitle {
    font-size: 0.8rem;
    opacity: 0.65;
    margin: 2px 0 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .actions {
    display: flex;
    align-items: center;
    flex-shrink: 0;
  }
}
</style>
