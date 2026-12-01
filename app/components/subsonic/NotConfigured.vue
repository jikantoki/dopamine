<template lang="pug">
.empty-state
  v-icon(size="72") mdi-server-network-off
  p.title Subsonic サーバーが未設定です
  p.desc Navidrome・Airsonic・Gonic など、Subsonic API 互換のサーバーに接続して音楽をストリーミング再生できます。
  v-btn(
    color="primary"
    size="large"
    rounded="pill"
    prepend-icon="mdi-cog-outline"
    @click="$router.push('/settings/subsonic-server')"
  ) サーバーを設定する
</template>
