// https://nuxt.com/docs/api/configuration/nuxt-config
import { defineNuxtConfig } from 'nuxt/config'

const APP_NAME = 'Dopamine'
const APP_DESCRIPTION = 'Subsonic とローカルファイルに対応したオーディオプレイヤー'

export default defineNuxtConfig({
  modules: [
    '@nuxt/eslint',
    '@pinia/nuxt',
    'pinia-plugin-persistedstate/nuxt',
    'vuetify-nuxt-module',
  ],

  devtools: { enabled: true },

  // 再生キューなどサイズの大きい状態も保存するため Cookie ではなく localStorage を使う
  piniaPluginPersistedstate: {
    storage: 'localStorage',
  },

  compatibilityDate: '2026-11-03',

  css: ['@mdi/font/css/materialdesignicons.css'],

  // Capacitor（Android）でも静的ホスティング（Web）でも同じ成果物で動かすため SPA で出力する
  ssr: false,

  vuetify: {
    moduleOptions: {
      // useLayout 等の衝突を防ぐためコンポーザブルにプレフィックス (vUseLayout) を付与
      prefixComposables: true,
    },
    vuetifyOptions: {
      theme: {
        defaultTheme: 'dark',
        themes: {
          light: {
            dark: false,
            colors: {
              primary: '#e0267a',
              secondary: '#7c4dff',
              background: '#f7f5fa',
              surface: '#ffffff',
            },
          },
          dark: {
            dark: true,
            colors: {
              primary: '#ff3d8b',
              secondary: '#9d7bff',
              background: '#0d0b12',
              surface: '#17141f',
            },
          },
        },
      },
    },
  },

  app: {
    head: {
      title: APP_NAME,
      htmlAttrs: {
        lang: 'ja',
      },
      meta: [
        { charset: 'utf-8' },
        {
          name: 'viewport',
          content: 'width=device-width, initial-scale=1, viewport-fit=cover',
        },
        { name: 'description', content: APP_DESCRIPTION },
        { property: 'og:title', content: APP_NAME },
        { property: 'og:description', content: APP_DESCRIPTION },
        { name: 'format-detection', content: 'telephone=no' },
        { name: 'mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-status-bar-style', content: 'black' },
        { name: 'apple-mobile-web-app-title', content: APP_NAME },
        { name: 'theme-color', content: '#0d0b12' },
      ],
      link: [
        { rel: 'icon', type: 'image/png', href: '/icon.png' },
        { rel: 'manifest', href: '/manifest.json' },
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        {
          rel: 'preconnect',
          href: 'https://fonts.gstatic.com',
          crossorigin: 'anonymous',
        },
        {
          rel: 'stylesheet',
          href: 'https://fonts.googleapis.com/css2?family=Zen+Maru+Gothic:wght@400;500;700;900&display=swap',
        },
      ],
    },
  },

  vite: {
    define: {
      'process.env.DEBUG': false,
    },
    optimizeDeps: {
      include: ['music-metadata', 'idb'],
    },
  },
})
