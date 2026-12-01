<template lang="pug">
div
</template>

<script setup lang="ts">
// Subsonic はメイン画面（ライブラリ）にトグルで統合したので、旧 URL はそちらへ転送する
const route = useRoute()
const router = useRouter()

onMounted(() => {
  router.replace({
    path: '/',
    query: { ...route.query, source: 'subsonic' },
  })
})
</script>
