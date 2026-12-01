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

メイン画面（ライブラリ）上部のトグルで **ローカル ⇔ Subsonic** を切り替えます。

### Subsonic ストリーミング

- Subsonic API 互換サーバー（Navidrome / Airsonic-Advanced / Gonic など）に接続
- **複数のサーバーを保存して切り替え**（ライブラリ画面右上のサーバーボタン、または 設定 → Subsonic サーバー）。キューには曲ごとにサーバーを記録するので、切り替えた後も前のサーバーの曲をそのまま再生できます
- 表示は「アルバム（新着・名前順・最近再生・よく再生・お気に入り・ランダム）／アーティスト／フォルダ／全ての曲（曲名順）」
- **フォルダ**: サーバー上の実際のフォルダ構成で表示。Navidrome は Subsonic API が「アーティスト/アルバム」の疑似フォルダしか返さないため、Navidrome 独自 API（`/auth/login`・`/api/song`）からファイルパスを取得して組み立てます
- **ランダム再生**ボタン（サーバーからランダムに 100 曲）
- トークン認証（MD5 + salt）。LDAP 連携などトークン非対応サーバー向けに旧方式の認証も選択可
- 最大ビットレート指定（サーバー側トランスコード）、再生回数の記録（scrobble）

### ローカルファイル再生

- 端末の音楽ファイルを取り込み（mp3 / m4a / aac / flac / ogg / opus / wav / webm など）
- **フォルダごとに分けて表示**
  - 「フォルダを選択」でフォルダ構成ごと取り込み（Android / Web）
  - 「ファイルを選択」では保存先フォルダ名を指定
  - フォルダ名の変更、曲の別フォルダへの移動、削除に対応
- タイトル・アーティスト・アルバム・トラック番号・カバー画像をタグ（ID3 など）から読み取り
- 保存方法はプラットフォームで異なります

| | Android | Web |
| --- | --- | --- |
| 取り込み | システムのファイル選択画面（Storage Access Framework） | `<input type="file">` |
| ファイル | **コピーしない**（content:// URI と読み取り許可を保持） | IndexedDB にコピー |
| タグ読み取り | MediaMetadataRetriever | [music-metadata](https://github.com/Borewit/music-metadata) |
| 元ファイルを消すと | 再生できなくなる | 再生できる |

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

- 再生画面は下にスワイプで閉じる
- 画面の常時点灯（設定 → 外観：オフ／常に／再生中のみ）。Android はウィンドウの常時点灯フラグ、Web は Screen Wake Lock API
- アラーム・タイマー（設定 → アラーム・タイマー）：「◯時◯分になったら（毎日くり返しも可）」「◯時間◯分後に」再生／停止。おやすみタイマーのワンタップ設定あり。Android は AlarmManager でアプリを閉じていても動作（端末の再起動後も再登録）。Web 版は画面を開いている間のみ
- Subsonic のタブ（アルバム／アーティスト／フォルダ／全ての曲）は横スワイプで切り替え。フォルダはメイン画面の中で階層を移動（パンくず・戻るボタン対応）
- Android ホーム画面ウィジェット：2×2（カバー画像つき）と 1×4（横長）。曲名・アーティスト・前／再生・一時停止／次。アプリを起動していなくても前回のキューから再生できます
- 設定画面からプライバシーポリシー・利用規約（enoki.xyz）と製作者情報を表示

- シャッフル・リピート（全曲／1曲）・再生キュー（並べ替え・削除）
- 再生キューと再生位置を保存し、次回起動時に復元
- Android: ネイティブ再生エンジン（ExoPlayer / Media3）で **バックグラウンド再生・通知／ロック画面／Bluetooth ボタン操作**。アプリをタスクから消しても再生は続きます
- Web: Media Session API、キーボードショートカット（Space / ← → / Shift+← → / [ ] / \）
- ライト／ダーク／システム連動テーマ

### Android Auto

- 車のディスプレイから **ローカル**（すべての曲・フォルダ）と **Subsonic**（新着アルバム・アーティスト・ランダム）を閲覧して再生
- 曲を選ぶとそのフォルダ／アルバム全体をキューに入れて再生
- 検索・音声操作（「Dopamine で ◯◯ を再生」）に対応
- アプリ画面を開いていなくても動作（ブラウズツリーと再生はネイティブ側で完結）
- 再生速度・リピート・シャッフルはスマホ側の設定を引き継ぎ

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
│   ├── library/                  # LocalLibrary（フォルダ一覧）, ImportDialog（取り込み）
│   ├── media/                    # CoverArt, TrackList
│   ├── player/                   # MiniPlayer, NowPlaying, SpeedControl, 再生キュー
│   └── subsonic/                 # SubsonicBrowser（アルバム/アーティスト/フォルダ/ランダム）, AlbumGrid
├── lib/
│   ├── subsonic.ts               # Subsonic API クライアント
│   ├── md5.ts                    # トークン認証用 MD5
│   ├── localDb.ts                # IndexedDB（曲メタデータ・音声ファイル・カバー）
│   ├── importer.ts               # 取り込み・タグ読み取り
│   ├── search.ts                 # 検索用の正規化（かな・全半角）
│   ├── native.ts                 # Android ネイティブプラグインの定義
│   └── mediaControls.ts          # Web 版の Media Session API
├── pages/
│   ├── index.vue                 # ライブラリ（ローカル ⇔ Subsonic をトグルで切替）
│   ├── folder.vue                # フォルダ内の曲（?name= / ?all=1）
│   ├── search.vue                # 検索
│   ├── subsonic/                 # Subsonic の詳細（album/[id]・artist/[id]・dir/[id]）
│   └── settings/                 # 設定（subsonic / playback / library / display）
└── stores/                       # player / library / settings / ui

android/app/src/main/java/xyz/enoki/dopamine/
├── MainActivity.java
├── PlaybackService.java          # MediaLibraryService + ExoPlayer（通知・Bluetooth・Android Auto）
├── DopaminePlayerPlugin.java     # Web 画面 ⇔ 再生エンジン（MediaController）の橋渡し
├── LocalLibraryPlugin.java       # SAF でファイル/フォルダを取り込み、タグ・カバーを読む
├── LibraryStore.java             # ローカルライブラリ（filesDir/library.json）
├── SubsonicClient.java           # Android Auto 用の Subsonic クライアント
└── MediaItems.java               # 曲データ ⇔ MediaItem の変換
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

#### Android Auto で試す

1. スマホの Android Auto 設定 → バージョン番号を連打して開発者モードを有効化
2. 右上メニューの「開発者向け設定」→「提供元不明のアプリ」をオン（Play ストア以外からインストールしたアプリを表示するため）
3. 車につなぐか、PC の Desktop Head Unit（DHU）で確認

アイコン・スプラッシュは `assets/` の画像から生成しています。差し替えた場合は以下で再生成できます。

```bash
npx capacitor-assets generate --android \
  --iconBackgroundColor '#0d0b12' --iconBackgroundColorDark '#0d0b12' \
  --splashBackgroundColor '#f7f5fa' --splashBackgroundColorDark '#0d0b12'
```

---

## メモ

- Web 版の取り込んだ曲はブラウザの IndexedDB に保存されます。ブラウザのデータを消去すると曲も消えます。
- Android 版で「ファイルを選択」から取り込む場合、ファイルごとに読み取り許可を保持するため、端末の上限（数百件程度）があります。たくさんの曲は「フォルダを選択」で取り込んでください。
- Subsonic のパスワードは端末内（Web は localStorage、Android はアプリ専用の領域）に保存されます。
