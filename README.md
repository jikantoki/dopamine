# Dopamine

<p align="center">
  <img src="./public/icon.png" alt="Dopamine アイコン" width="128" height="128">
</p>

<p align="center">
  <strong>Subsonic とローカルファイルに対応したオーディオプレイヤー</strong><br>
  Nuxt 4 + Capacitor 8 で作った、Android アプリ／Web アプリ共通のプレイヤーです。
</p>

- アプリ名: **Dopamine**
- アプリ ID: **xyz.enoki.dopamine**
- 対応: Android（Capacitor） / Web ブラウザ（PWA としてインストール可）

---

## できること

### Subsonic ストリーミング

- Subsonic API 互換サーバー（Navidrome / Airsonic-Advanced / Gonic など）に接続
- アルバム（新着・名前順・最近再生・よく再生・お気に入り・ランダム）、アーティスト、フォルダ、ランダム曲で閲覧
- トークン認証（MD5 + salt）。LDAP 連携などトークン非対応サーバー向けに旧方式の認証も選択可
- 最大ビットレート指定（サーバー側トランスコード）、再生回数の記録（scrobble）

### ローカルファイル再生

- 端末の音楽ファイルを取り込み（mp3 / m4a / aac / flac / ogg / opus / wav / webm など）
- **フォルダごとに分けて表示**
  - Web 版: 「フォルダを選択」でフォルダ構成ごと取り込み
  - Android / Web 共通: 「ファイルを選択」時に保存先フォルダ名を指定
  - フォルダ名の変更、曲の別フォルダへの移動、削除に対応
- ID3 / Vorbis コメント / MP4 タグからタイトル・アーティスト・アルバム・トラック番号・カバー画像を読み取り（[music-metadata](https://github.com/Borewit/music-metadata)）
- 取り込んだファイルは IndexedDB に保存するので、元ファイルを動かしても再生できます

### 検索

- ローカル: **ファイル名・タイトル・アーティスト名・アルバム名** を横断検索
  - 検索対象のフィールドはチップで ON/OFF 可能
  - スペース区切りで AND 検索、ひらがな／カタカナ・全角／半角・大文字／小文字を区別しない
- Subsonic: サーバー側の `search3` でタイトル・アーティスト・アルバムを検索

### 再生速度

- **0.5〜4.0 倍の範囲を 0.05 刻み**で変更（スライダー／−＋ボタン（長押しで連続）／プリセット）
- 音程を保つ（ピッチ補正）のオン・オフ
- 「曲が変わったら 1.00x に戻す」設定

### その他

- シャッフル・リピート（全曲／1曲）・再生キュー（並べ替え・削除）
- 再生キューと再生位置を保存し、次回起動時に復元
- Android: フォアグラウンドサービス + MediaSession で **バックグラウンド再生・通知／ロック画面／Bluetooth ボタン操作**
- Web: Media Session API、キーボードショートカット（Space / ← → / Shift+← → / [ ] / \）
- ライト／ダーク／システム連動テーマ

---

## 技術スタック

| 分類 | 内容 |
| --- | --- |
| フレームワーク | Nuxt 4（SPA モード `ssr: false`）, Vue 3, TypeScript |
| UI | Vuetify（vuetify-nuxt-module）, MDI アイコン, Pug テンプレート, SCSS |
| 状態管理 | Pinia + pinia-plugin-persistedstate（localStorage） |
| ストレージ | IndexedDB（idb） |
| タグ解析 | music-metadata |
| ネイティブ | Capacitor 8（App, StatusBar, CapacitorHttp）+ 自作プラグイン `MediaControls` |

---

## ディレクトリ構成

```
app/
├── app.vue                       # 画面全体のレイアウト（ミニプレイヤー・ナビ・再生画面）
├── components/
│   ├── common/                   # BottomNav, PageHeader, スプラッシュ
│   ├── library/ImportDialog.vue  # ローカル曲の取り込み
│   ├── media/                    # CoverArt, TrackList
│   ├── player/                   # MiniPlayer, NowPlaying, SpeedControl, 再生キュー
│   └── subsonic/                 # AlbumGrid など
├── lib/
│   ├── subsonic.ts               # Subsonic API クライアント
│   ├── md5.ts                    # トークン認証用 MD5
│   ├── localDb.ts                # IndexedDB（曲メタデータ・音声ファイル・カバー）
│   ├── importer.ts               # 取り込み・タグ読み取り
│   ├── search.ts                 # 検索用の正規化（かな・全半角）
│   └── mediaControls.ts          # 通知/ロック画面操作（Android プラグイン / Media Session）
├── pages/
│   ├── index.vue                 # ライブラリ（フォルダ一覧）
│   ├── folder.vue                # フォルダ内の曲（?name= / ?all=1）
│   ├── search.vue                # 検索
│   ├── subsonic/                 # Subsonic（一覧・album/[id]・artist/[id]・dir/[id]）
│   └── settings/                 # 設定（subsonic / playback / library / display）
└── stores/                       # player / library / settings / ui

android/app/src/main/java/xyz/enoki/dopamine/
├── MainActivity.java
├── MediaControlsPlugin.java      # JS ⇔ ネイティブの橋渡し
└── PlaybackService.java          # フォアグラウンドサービス + MediaSession + 通知
```

---

## 開発

### 必要なもの

- Node.js 22 以上 / Yarn 1.x
- Android Studio（Android ビルド時）、JDK 21

### セットアップと起動（Web）

```bash
yarn install
yarn dev          # http://localhost:10000
```

### Web 版のビルド

```bash
yarn generate     # .output/public（= dist）に静的ファイルを出力
```

任意の静的ホスティングに置けば動きます。SPA なので、存在しないパスは `200.html` を返すように設定してください（`vercel.json` と `.htaccess` は設定済み）。

> **Subsonic サーバーの CORS について**
> ブラウザ版はサーバー側で CORS（`Access-Control-Allow-Origin`）が許可されている必要があります。Navidrome は標準で許可されています。Android 版は CapacitorHttp 経由で通信するので CORS の影響を受けません。
> また、HTTPS で配信した Web 版から `http://` のサーバーには接続できません（混在コンテンツ）。Android 版は `http://` の LAN 内サーバーにも接続できます。

### Android

```bash
yarn cap:sync          # nuxt generate → cap sync android
yarn cap:open:android  # Android Studio で開く
# まとめて: yarn android
```

アイコン・スプラッシュは `assets/` の画像から生成しています。差し替えた場合は以下で再生成できます。

```bash
npx capacitor-assets generate --android \
  --iconBackgroundColor '#e0267a' --iconBackgroundColorDark '#e0267a' \
  --splashBackgroundColor '#f7f5fa' --splashBackgroundColorDark '#0d0b12'
```

---

## メモ

- 取り込んだ曲はブラウザ／WebView の IndexedDB に保存されます。アプリのデータを消去すると曲も消えます。
- Subsonic のパスワードは端末の localStorage に保存されます。
- Android の「フォルダを選択」はファイル選択ダイアログの制約で使えないため、ファイル選択＋保存先フォルダ名の指定で整理します。
