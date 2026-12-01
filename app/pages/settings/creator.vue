<template lang="pug">
.page
  PageHeader(title="製作者情報" back fallback="/settings")
  .page-body
    .creator
      .card
        img.logo(src="/img/enoki-electronics.jpg" alt="エノキ電気 ENOKI ELECTRONICS")
        p.name エノキ電気
        p.name-en ENOKI ELECTRONICS
        button.link(type="button" v-ripple @click="openExternal(SITE_URL)")
          v-icon(size="18") mdi-web
          span {{ SITE_URL }}
          v-icon(size="16") mdi-open-in-new
</template>

<script setup lang="ts">
import PageHeader from '@/components/common/PageHeader.vue'

useHead({ title: '製作者情報 | Dopamine' })

const SITE_URL = 'https://enoki.xyz'
</script>

<style lang="scss" scoped>
.creator {
  max-width: 560px;
  margin: 0 auto;
  padding-top: 16px;
}

.card {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 32px 20px;
  border-radius: 24px;
  background: linear-gradient(
    150deg,
    rgba(var(--v-theme-primary), 0.16),
    rgba(var(--v-theme-secondary), 0.14)
  );

  .logo {
    width: 128px;
    height: 128px;
    border-radius: 28px;
    object-fit: cover;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
  }

  p {
    margin: 0;
  }

  .name {
    font-size: 1.6rem;
    font-weight: 900;
    margin-top: 18px;
  }

  .name-en {
    font-size: 0.85rem;
    font-weight: 700;
    letter-spacing: 0.24em;
    opacity: 0.65;
    margin-top: 2px;
  }

  .link {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-top: 22px;
    padding: 10px 18px;
    border-radius: 99px;
    background: rgba(var(--v-theme-on-surface), 0.08);
    font-weight: 700;
    color: rgb(var(--v-theme-primary));
  }
}
</style>
