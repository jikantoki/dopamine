import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'xyz.enoki.dopamine',
  appName: 'Dopamine',
  webDir: 'dist',
  plugins: {
    StatusBar: {
      overlaysWebView: false,
    },
    // Subsonic API の通信をネイティブ経由にして CORS の影響を受けないようにする
    CapacitorHttp: {
      enabled: true,
    },
  },
  server: {
    androidScheme: 'https',
  },
  android: {
    // http:// の Subsonic サーバー（LAN 内の Navidrome など）から音声・画像を読み込めるようにする
    allowMixedContent: true,
  },
}

export default config
