<template lang="pug">
div
</template>

<script setup lang="ts">
// フォルダはメイン画面（Subsonic のフォルダタブ）の中で開くので、旧 URL はそちらへ転送する
const route = useRoute()
const router = useRouter()

onMounted(() => {
  router.replace({
    path: '/',
    query: {
      source: 'subsonic',
      tab: 'folders',
      path: route.query.path ? String(route.query.path) : undefined,
    },
  })
})
</script>
