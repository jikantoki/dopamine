<template lang="pug">
nav.bottom-nav
  .nav-buttons
    .nav-btn(
      v-for="item in items"
      :key="item.path"
      v-ripple
      role="link"
      :class="{ active: item.active() }"
      @click="goTo(item.path)"
    )
      .icon-pill
        v-icon {{ item.active() ? item.icon : item.iconOutline }}
      span {{ item.label }}
</template>

<script setup lang="ts">
const route = useRoute()
const router = useRouter()

const path = computed(() => route.path)

const items = [
  {
    label: 'ライブラリ',
    path: '/',
    icon: 'mdi-music-box-multiple',
    iconOutline: 'mdi-music-box-multiple-outline',
    active: () => path.value === '/' || path.value.startsWith('/folder'),
  },
  {
    label: 'Subsonic',
    path: '/subsonic',
    icon: 'mdi-server-network',
    iconOutline: 'mdi-server-network-outline',
    active: () => path.value.startsWith('/subsonic'),
  },
  {
    label: '検索',
    path: '/search',
    icon: 'mdi-magnify',
    iconOutline: 'mdi-magnify',
    active: () => path.value.startsWith('/search'),
  },
  {
    label: '設定',
    path: '/settings',
    icon: 'mdi-cog',
    iconOutline: 'mdi-cog-outline',
    active: () =>
      path.value.startsWith('/settings') || path.value.startsWith('/about'),
  },
]

const goTo = (p: string) => {
  if (route.path !== p) router.push(p)
}
</script>

<style lang="scss" scoped>
.bottom-nav {
  flex-shrink: 0;
  background: rgb(var(--v-theme-surface));
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.08);

  .nav-buttons {
    display: flex;
    justify-content: space-around;
    align-items: center;
    height: 64px;
    max-width: 640px;
    margin: 0 auto;

    .nav-btn {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      height: 100%;
      cursor: pointer;
      color: rgba(var(--v-theme-on-surface), 0.6);
      user-select: none;

      .icon-pill {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 56px;
        height: 30px;
        border-radius: 99px;
        transition: background 0.2s ease;
      }

      .v-icon {
        font-size: 22px;
      }

      span {
        font-size: 11px;
        font-weight: 700;
      }

      &.active {
        color: rgb(var(--v-theme-primary));

        .icon-pill {
          background: rgba(var(--v-theme-primary), 0.16);
        }
      }
    }
  }
}
</style>
