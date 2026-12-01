package xyz.enoki.dopamine;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.PlaybackParameters;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.audio.AudioSink;
import androidx.media3.exoplayer.audio.DefaultAudioSink;
import androidx.media3.exoplayer.source.ShuffleOrder;
import androidx.media3.session.DefaultMediaNotificationProvider;
import androidx.media3.session.LibraryResult;
import androidx.media3.session.MediaLibraryService;
import androidx.media3.session.MediaSession;
import androidx.media3.session.SessionError;
import com.google.common.collect.ImmutableList;
import com.google.common.util.concurrent.Futures;
import com.google.common.util.concurrent.ListenableFuture;
import com.google.common.util.concurrent.ListeningExecutorService;
import com.google.common.util.concurrent.MoreExecutors;
import java.io.File;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 再生エンジン（ExoPlayer）＋ MediaLibrarySession
 *
 * - アプリ画面（WebView）からは MediaController 経由で操作する（DopaminePlayerPlugin）
 * - 通知・ロック画面・Bluetooth ボタン・Android Auto も同じセッションを操作する
 * - Android Auto 向けにローカルライブラリ／Subsonic のブラウズツリーと検索を提供する
 */
@OptIn(markerClass = UnstableApi.class)
public class PlaybackService extends MediaLibraryService {

    private static final String TAG = "DopaminePlayback";
    static final String PREFS = "dopamine_player";

    // ブラウズツリーの ID
    private static final String ROOT = "root";
    private static final String RECENT = "recent";
    private static final String LOCAL = "local";
    private static final String LOCAL_ALL = "local_all";
    private static final String FOLDER = "folder:";
    private static final String SUBSONIC = "subsonic";
    private static final String SS_NEWEST = "ss_newest";
    private static final String SS_ARTISTS = "ss_artists";
    private static final String SS_RANDOM = "ss_random";
    private static final String SS_ALBUM = "ss_album:";
    private static final String SS_ARTIST = "ss_artist:";
    private static final String SEARCH = "search:";

    // Android Auto の表示スタイル指定
    private static final String CONTENT_STYLE_SUPPORTED = "android.media.browse.CONTENT_STYLE_SUPPORTED";
    private static final String CONTENT_STYLE_BROWSABLE_HINT = "android.media.browse.CONTENT_STYLE_BROWSABLE_HINT";
    private static final String CONTENT_STYLE_PLAYABLE_HINT = "android.media.browse.CONTENT_STYLE_PLAYABLE_HINT";
    private static final String CONTENT_STYLE_SINGLE_ITEM = "android.media.browse.CONTENT_STYLE_SINGLE_ITEM_HINT";
    private static final int STYLE_LIST = 1;
    private static final int STYLE_GRID = 2;

    private ExoPlayer player;
    private MediaLibrarySession session;
    private LibraryStore library;
    private SharedPreferences prefs;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ListeningExecutorService io = MoreExecutors.listeningDecorator(Executors.newFixedThreadPool(2));

    /** 親 ID → 子（曲）一覧。Auto で 1 曲選んだときにアルバム／フォルダ全体を再生するため */
    private final Map<String, List<MediaItem>> childrenCache = new ConcurrentHashMap<>();
    /** 曲 key → 親 ID */
    private final Map<String, String> parentOf = new ConcurrentHashMap<>();
    private final Map<String, List<MediaItem>> searchCache = new ConcurrentHashMap<>();

    private int consecutiveErrors;

    /** 起動中のサービス（アラームから直接操作するため） */
    @Nullable
    private static volatile PlaybackService running;
    /** ウィジェットに表示中のカバー画像の URI */
    @Nullable
    private String widgetArtKey;

    // ================= ライフサイクル =================

    @Override
    public void onCreate() {
        super.onCreate();
        running = this;
        library = LibraryStore.get(this);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);

        AudioAttributes attrs = new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build();
        // イコライザ（設定はアプリ画面から EqualizerConfig 経由で変わる）
        EqualizerConfig.load(this);
        EqualizerAudioProcessor equalizer = new EqualizerAudioProcessor();
        DefaultRenderersFactory renderers = new DefaultRenderersFactory(this) {
            @NonNull
            @Override
            protected AudioSink buildAudioSink(@NonNull Context context, boolean enableFloatOutput, boolean enableAudioOutputPlaybackParameters) {
                return new DefaultAudioSink.Builder(context)
                    .setEnableFloatOutput(enableFloatOutput)
                    .setEnableAudioOutputPlaybackParameters(enableAudioOutputPlaybackParameters)
                    .setAudioProcessors(EqualizerAudioProcessor.asArray(equalizer))
                    .build();
            }
        };
        player = new ExoPlayer.Builder(this, renderers)
            .setAudioAttributes(attrs, true)
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build();

        // 前回の再生速度・リピート・シャッフルを復元
        float speed = prefs.getFloat("speed", 1f);
        boolean preservePitch = prefs.getBoolean("preservePitch", true);
        player.setPlaybackParameters(new PlaybackParameters(speed, preservePitch ? 1f : speed));
        player.setRepeatMode(prefs.getInt("repeat", Player.REPEAT_MODE_OFF));
        player.setShuffleModeEnabled(prefs.getBoolean("shuffle", false));
        player.addListener(playerListener);

        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        MediaLibrarySession.Builder builder = new MediaLibrarySession.Builder(this, player, new LibraryCallback());
        if (launch != null) {
            builder.setSessionActivity(
                PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT)
            );
        }
        session = builder.build();

        DefaultMediaNotificationProvider provider = new DefaultMediaNotificationProvider.Builder(this).build();
        provider.setSmallIcon(R.drawable.ic_stat_dopamine);
        setMediaNotificationProvider(provider);
    }

    @Nullable
    @Override
    public MediaLibrarySession onGetSession(@NonNull MediaSession.ControllerInfo controllerInfo) {
        return session;
    }

    @Override
    public void onDestroy() {
        if (running == this) running = null;
        saveQueue();
        // サービス終了後もウィジェットは「一時停止中」で前回の曲を表示しておく
        if (player != null) {
            MediaMetadata m = player.getMediaMetadata();
            PlayerWidgets.saveState(this, str(m.title), str(m.artist), false);
            PlayerWidgets.updateAll(this);
        }
        if (session != null) {
            session.getPlayer().release();
            session.release();
            session = null;
        }
        io.shutdownNow();
        super.onDestroy();
    }

    // ================= プレイヤーの監視 =================

    private final Player.Listener playerListener = new Player.Listener() {
        @Override
        public void onEvents(@NonNull Player p, @NonNull Player.Events events) {
            if (
                events.containsAny(
                    Player.EVENT_IS_PLAYING_CHANGED,
                    Player.EVENT_PLAY_WHEN_READY_CHANGED,
                    Player.EVENT_MEDIA_METADATA_CHANGED,
                    Player.EVENT_MEDIA_ITEM_TRANSITION,
                    Player.EVENT_TIMELINE_CHANGED
                )
            ) {
                updateWidgets();
            }
        }

        @Override
        public void onIsPlayingChanged(boolean isPlaying) {
            if (isPlaying) consecutiveErrors = 0;
            else saveQueue();
        }

        @Override
        public void onMediaItemTransition(@Nullable MediaItem mediaItem, int reason) {
            if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_PLAYLIST_CHANGED && player.getShuffleModeEnabled()) {
                // キューを入れ替えたときは「今の曲 → 残りをシャッフル」にする
                main.post(PlaybackService.this::reshuffleFromCurrent);
            }
            saveQueue();
        }

        @Override
        public void onShuffleModeEnabledChanged(boolean enabled) {
            prefs.edit().putBoolean("shuffle", enabled).apply();
            if (enabled) main.post(PlaybackService.this::reshuffleFromCurrent);
        }

        @Override
        public void onRepeatModeChanged(int repeatMode) {
            prefs.edit().putInt("repeat", repeatMode).apply();
        }

        @Override
        public void onPlaybackParametersChanged(@NonNull PlaybackParameters p) {
            prefs.edit().putFloat("speed", p.speed).putBoolean("preservePitch", Math.abs(p.pitch - 1f) < 0.001f).apply();
        }

        @Override
        public void onPlayerError(@NonNull PlaybackException error) {
            Log.w(TAG, "再生エラー", error);
            consecutiveErrors++;
            // 連続エラーでなければ次の曲へ
            if (consecutiveErrors < 3 && player.hasNextMediaItem()) {
                main.postDelayed(() -> {
                    player.seekToNextMediaItem();
                    player.prepare();
                    player.play();
                }, 800);
            }
        }
    };

    // ================= アラーム =================

    /** 起動中ならそのサービス */
    @Nullable
    static PlaybackService runningInstance() {
        return running;
    }

    /** アラーム：再生（メインスレッドから呼ぶ） */
    void alarmPlay() {
        if (player == null) return;
        if (player.getMediaItemCount() == 0) return;
        if (player.getPlaybackState() == Player.STATE_IDLE) player.prepare();
        if (player.getPlaybackState() == Player.STATE_ENDED) player.seekToDefaultPosition();
        player.play();
    }

    /** アラーム：停止（一時停止） */
    void alarmPause() {
        if (player != null) player.pause();
    }

    /** 再開できるキューが保存されているか */
    static boolean hasSavedQueue(android.content.Context context) {
        String q = context.getSharedPreferences(PREFS, MODE_PRIVATE).getString("queue", "[]");
        return q != null && q.length() > 2;
    }

    // ================= ホーム画面ウィジェット =================

    @Nullable
    private static String str(@Nullable CharSequence cs) {
        return cs == null ? null : cs.toString();
    }

    private void updateWidgets() {
        if (player == null) return;
        MediaItem item = player.getCurrentMediaItem();
        MediaMetadata m = player.getMediaMetadata();
        boolean playing = player.isPlaying() || (player.getPlayWhenReady() && player.getPlaybackState() == Player.STATE_BUFFERING);
        if (item == null) {
            PlayerWidgets.saveState(this, null, null, false);
            if (widgetArtKey != null) {
                widgetArtKey = null;
                PlayerWidgets.saveArt(this, null);
            }
            PlayerWidgets.updateAll(this);
            return;
        }
        PlayerWidgets.saveState(this, str(m.title), str(m.artist), playing);
        Uri art = m.artworkUri;
        String key = art != null ? art.toString() : null;
        if (key == null ? widgetArtKey == null : key.equals(widgetArtKey)) {
            PlayerWidgets.updateAll(this);
            return;
        }
        widgetArtKey = key;
        if (art == null) {
            PlayerWidgets.saveArt(this, null);
            PlayerWidgets.updateAll(this);
            return;
        }
        // 画像の読み込みはバックグラウンドで（それまでは前の画像のまま曲名だけ更新）
        PlayerWidgets.updateAll(this);
        io.execute(() -> {
            android.graphics.Bitmap bmp = loadBitmap(art);
            main.post(() -> {
                if (!key.equals(widgetArtKey)) return;
                PlayerWidgets.saveArt(this, bmp);
                PlayerWidgets.updateAll(this);
            });
        });
    }

    @Nullable
    private static android.graphics.Bitmap loadBitmap(Uri uri) {
        try {
            if ("file".equals(uri.getScheme())) {
                return android.graphics.BitmapFactory.decodeFile(uri.getPath());
            }
            java.net.HttpURLConnection conn = (java.net.HttpURLConnection) new java.net.URL(uri.toString()).openConnection();
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(10000);
            try (java.io.InputStream in = conn.getInputStream()) {
                return android.graphics.BitmapFactory.decodeStream(in);
            } finally {
                conn.disconnect();
            }
        } catch (Exception e) {
            Log.w(TAG, "ウィジェット用のカバー画像を読めませんでした", e);
            return null;
        }
    }

    /** 現在の曲を先頭にしたシャッフル順を作る（曲の途中から始めても残り全曲を再生する） */
    private void reshuffleFromCurrent() {
        int n = player.getMediaItemCount();
        if (n == 0 || !player.getShuffleModeEnabled()) return;
        int current = Math.max(0, player.getCurrentMediaItemIndex());
        List<Integer> rest = new ArrayList<>();
        for (int i = 0; i < n; i++) if (i != current) rest.add(i);
        Collections.shuffle(rest);
        int[] order = new int[n];
        order[0] = current;
        for (int i = 0; i < rest.size(); i++) order[i + 1] = rest.get(i);
        player.setShuffleOrder(new ShuffleOrder.DefaultShuffleOrder(order, System.nanoTime()));
    }

    /** 再開用にキューを保存（Bluetooth の再生ボタン・Android Auto の「再開」用） */
    private void saveQueue() {
        if (player == null) return;
        try {
            JSONArray arr = new JSONArray();
            int n = Math.min(player.getMediaItemCount(), 3000);
            for (int i = 0; i < n; i++) {
                JSONObject t = MediaItems.trackOf(player.getMediaItemAt(i));
                if (t != null) arr.put(t);
            }
            prefs
                .edit()
                .putString("queue", arr.toString())
                .putInt("index", player.getCurrentMediaItemIndex())
                .putLong("position", Math.max(0, player.getCurrentPosition()))
                .apply();
        } catch (Exception e) {
            Log.w(TAG, "キューを保存できませんでした", e);
        }
    }

    /** 使用中の Subsonic サーバー（設定が変わっても常に最新を読む） */
    private SubsonicClient subsonic() {
        return SubsonicClient.active(this);
    }

    // ================= 曲の解決 =================

    private boolean isOwnController(MediaSession.ControllerInfo controller) {
        return getPackageName().equals(controller.getPackageName());
    }

    @Nullable
    private JSONObject findTrack(String key) {
        if (key.startsWith("local:")) {
            JSONObject meta = library.find(key.substring(6));
            return meta != null ? MediaItems.trackFromLocal(meta) : null;
        }
        // ブラウズ済みならキャッシュから
        String parent = parentOf.get(key);
        if (parent != null) {
            List<MediaItem> siblings = childrenCache.get(parent);
            if (siblings != null) {
                for (MediaItem m : siblings) {
                    if (m.mediaId.equals(key)) return MediaItems.trackOf(m);
                }
            }
        }
        if (key.startsWith("subsonic:")) {
            // "subsonic:<サーバーID>:<曲ID>" または旧形式 "subsonic:<曲ID>"
            String rest = key.substring(9);
            int sep = rest.indexOf(':');
            String serverId = sep > 0 ? rest.substring(0, sep) : null;
            String songId = sep > 0 ? rest.substring(sep + 1) : rest;
            try {
                SubsonicClient client = SubsonicClient.forServer(this, serverId);
                JSONObject song = client.song(songId);
                if (song != null) return MediaItems.trackFromSubsonic(song, client.getServerId());
            } catch (Exception e) {
                Log.w(TAG, "Subsonic の曲を取得できませんでした: " + key, e);
            }
        }
        return null;
    }

    @Nullable
    private MediaItem resolve(MediaItem item) {
        JSONObject track = MediaItems.trackOf(item);
        if (track == null) track = findTrack(item.mediaId);
        return track != null ? MediaItems.playable(this, library, track) : null;
    }

    private List<MediaItem> resolveAll(List<MediaItem> items) {
        List<MediaItem> result = new ArrayList<>();
        for (MediaItem item : items) {
            String query = item.requestMetadata.searchQuery;
            if (query != null && item.mediaId.isEmpty()) {
                // 音声操作「◯◯を再生」
                for (MediaItem m : search(query)) {
                    MediaItem r = resolve(m);
                    if (r != null) result.add(r);
                }
                continue;
            }
            MediaItem r = resolve(item);
            if (r != null) result.add(r);
        }
        return result;
    }

    // ================= ブラウズツリー =================

    private static String leaf(String folder) {
        String f = folder.endsWith("/") ? folder.substring(0, folder.length() - 1) : folder;
        int i = f.lastIndexOf('/');
        return i >= 0 ? f.substring(i + 1) : f;
    }

    private List<MediaItem> register(String parentId, List<MediaItem> tracks) {
        childrenCache.put(parentId, tracks);
        for (MediaItem m : tracks) parentOf.put(m.mediaId, parentId);
        return tracks;
    }

    private List<MediaItem> localTracks(List<JSONObject> metas) {
        List<MediaItem> list = new ArrayList<>();
        for (JSONObject m : metas) {
            JSONObject t = MediaItems.trackFromLocal(m);
            File cover = library.coverFile(m.optString("id"));
            MediaItem base = MediaItems.browseTrack(t);
            if (cover.exists()) {
                base = base.buildUpon().setMediaMetadata(MediaItems.metadata(t, Uri.fromFile(cover), true)).build();
            }
            list.add(base);
        }
        return list;
    }

    private List<MediaItem> subsonicTracks(List<JSONObject> songs) {
        List<MediaItem> list = new ArrayList<>();
        String serverId = subsonic().getServerId();
        for (JSONObject s : songs) list.add(MediaItems.browseTrack(MediaItems.trackFromSubsonic(s, serverId)));
        return list;
    }

    private List<MediaItem> albumItems(List<JSONObject> albums) {
        List<MediaItem> list = new ArrayList<>();
        SubsonicClient client = subsonic();
        for (JSONObject a : albums) {
            String cover = a.optString("coverArt");
            list.add(
                MediaItems.browsable(
                    SS_ALBUM + a.optString("id"),
                    a.optString("name"),
                    a.optString("artist"),
                    MediaMetadata.MEDIA_TYPE_ALBUM,
                    cover.isEmpty() ? null : Uri.parse(client.coverUrl(cover, 300))
                )
            );
        }
        return list;
    }

    private List<MediaItem> children(String parentId) throws Exception {
        List<MediaItem> list = new ArrayList<>();
        switch (parentId) {
            case ROOT:
                list.add(MediaItems.browsable(LOCAL, "ローカル", null, MediaMetadata.MEDIA_TYPE_FOLDER_MIXED, null));
                if (subsonic().isConfigured()) {
                    String serverName = subsonic().getName();
                    list.add(
                        MediaItems.browsable(
                            SUBSONIC,
                            "Subsonic",
                            serverName.isEmpty() ? null : serverName,
                            MediaMetadata.MEDIA_TYPE_FOLDER_MIXED,
                            null
                        )
                    );
                }
                return list;
            case RECENT: {
                MediaItem current = savedCurrentItem();
                if (current != null) list.add(current);
                return list;
            }
            case LOCAL: {
                list.add(
                    MediaItems.browsable(LOCAL_ALL, "すべての曲", library.all().size() + "曲", MediaMetadata.MEDIA_TYPE_PLAYLIST, null)
                );
                for (Map.Entry<String, Integer> e : library.folders().entrySet()) {
                    list.add(MediaItems.browsable(FOLDER + e.getKey(), leaf(e.getKey()), e.getValue() + "曲", MediaMetadata.MEDIA_TYPE_PLAYLIST, null));
                }
                return list;
            }
            case LOCAL_ALL:
                return register(parentId, localTracks(library.inFolder(null)));
            case SUBSONIC:
                list.add(MediaItems.browsable(SS_NEWEST, "新着アルバム", null, MediaMetadata.MEDIA_TYPE_FOLDER_ALBUMS, null));
                list.add(MediaItems.browsable(SS_ARTISTS, "アーティスト", null, MediaMetadata.MEDIA_TYPE_FOLDER_ARTISTS, null));
                list.add(MediaItems.browsable(SS_RANDOM, "ランダム", null, MediaMetadata.MEDIA_TYPE_PLAYLIST, null));
                return list;
            case SS_NEWEST:
                return albumItems(subsonic().albumList("newest", 100));
            case SS_ARTISTS:
                for (JSONObject a : subsonic().artists()) {
                    int count = a.optInt("albumCount", 0);
                    list.add(
                        MediaItems.browsable(
                            SS_ARTIST + a.optString("id"),
                            a.optString("name"),
                            count > 0 ? count + "枚のアルバム" : null,
                            MediaMetadata.MEDIA_TYPE_ARTIST,
                            null
                        )
                    );
                }
                return list;
            case SS_RANDOM:
                return register(parentId, subsonicTracks(subsonic().randomSongs(50)));
            default:
                break;
        }
        if (parentId.startsWith(FOLDER)) {
            return register(parentId, localTracks(library.inFolder(parentId.substring(FOLDER.length()))));
        }
        if (parentId.startsWith(SS_ALBUM)) {
            return register(parentId, subsonicTracks(subsonic().albumSongs(parentId.substring(SS_ALBUM.length()))));
        }
        if (parentId.startsWith(SS_ARTIST)) {
            return albumItems(subsonic().artistAlbums(parentId.substring(SS_ARTIST.length())));
        }
        if (parentId.startsWith(SEARCH)) {
            List<MediaItem> cached = searchCache.get(parentId.substring(SEARCH.length()));
            return cached != null ? cached : list;
        }
        throw new IllegalArgumentException("unknown parent: " + parentId);
    }

    private List<MediaItem> search(String query) {
        List<MediaItem> results = new ArrayList<>(localTracks(library.search(query, 50)));
        if (subsonic().isConfigured()) {
            try {
                results.addAll(subsonicTracks(subsonic().searchSongs(query, 50)));
            } catch (Exception e) {
                Log.w(TAG, "Subsonic 検索に失敗しました", e);
            }
        }
        searchCache.put(query, results);
        return register(SEARCH + query, results);
    }

    @Nullable
    private MediaItem savedCurrentItem() {
        try {
            JSONArray arr = new JSONArray(prefs.getString("queue", "[]"));
            int index = prefs.getInt("index", 0);
            if (index < 0 || index >= arr.length()) return null;
            return MediaItems.browseTrack(arr.getJSONObject(index));
        } catch (Exception e) {
            return null;
        }
    }

    private static ImmutableList<MediaItem> page(List<MediaItem> list, int page, int pageSize) {
        if (pageSize <= 0 || pageSize == Integer.MAX_VALUE) return ImmutableList.copyOf(list);
        long from = (long) page * pageSize;
        if (from >= list.size()) return ImmutableList.of();
        return ImmutableList.copyOf(list.subList((int) from, (int) Math.min(list.size(), from + pageSize)));
    }

    // ================= セッションのコールバック =================

    private final class LibraryCallback implements MediaLibrarySession.Callback {

        @NonNull
        @Override
        public ListenableFuture<LibraryResult<MediaItem>> onGetLibraryRoot(
            @NonNull MediaLibrarySession session,
            @NonNull MediaSession.ControllerInfo browser,
            @Nullable LibraryParams params
        ) {
            Bundle extras = new Bundle();
            extras.putBoolean(CONTENT_STYLE_SUPPORTED, true);
            extras.putInt(CONTENT_STYLE_BROWSABLE_HINT, STYLE_LIST);
            extras.putInt(CONTENT_STYLE_PLAYABLE_HINT, STYLE_LIST);
            LibraryParams resultParams = new LibraryParams.Builder().setExtras(extras).build();
            // 「最近再生した曲」の問い合わせ（Bluetooth 接続時のおすすめ表示など）
            String rootId = params != null && params.isRecent && savedCurrentItem() != null ? RECENT : ROOT;
            MediaItem root = MediaItems.browsable(rootId, "Dopamine", null, MediaMetadata.MEDIA_TYPE_FOLDER_MIXED, null);
            return Futures.immediateFuture(LibraryResult.ofItem(root, resultParams));
        }

        @NonNull
        @Override
        public ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> onGetChildren(
            @NonNull MediaLibrarySession session,
            @NonNull MediaSession.ControllerInfo browser,
            @NonNull String parentId,
            int page,
            int pageSize,
            @Nullable LibraryParams params
        ) {
            return io.submit(() -> {
                try {
                    List<MediaItem> list = children(parentId);
                    LibraryParams out = params;
                    if (parentId.equals(SS_NEWEST) || parentId.startsWith(SS_ARTIST)) {
                        // アルバム一覧はグリッド表示
                        Bundle extras = new Bundle();
                        extras.putInt(CONTENT_STYLE_BROWSABLE_HINT, STYLE_GRID);
                        out = new LibraryParams.Builder().setExtras(extras).build();
                    }
                    return LibraryResult.ofItemList(page(list, page, pageSize), out);
                } catch (Exception e) {
                    Log.w(TAG, "一覧を取得できませんでした: " + parentId, e);
                    return LibraryResult.ofError(SessionError.ERROR_IO);
                }
            });
        }

        @NonNull
        @Override
        public ListenableFuture<LibraryResult<MediaItem>> onGetItem(
            @NonNull MediaLibrarySession session,
            @NonNull MediaSession.ControllerInfo browser,
            @NonNull String mediaId
        ) {
            return io.submit(() -> {
                JSONObject track = findTrack(mediaId);
                if (track != null) return LibraryResult.ofItem(MediaItems.browseTrack(track), null);
                return LibraryResult.ofError(SessionError.ERROR_BAD_VALUE);
            });
        }

        @NonNull
        @Override
        public ListenableFuture<LibraryResult<Void>> onSearch(
            @NonNull MediaLibrarySession session,
            @NonNull MediaSession.ControllerInfo browser,
            @NonNull String query,
            @Nullable LibraryParams params
        ) {
            io.execute(() -> {
                List<MediaItem> results = search(query);
                session.notifySearchResultChanged(browser, query, results.size(), params);
            });
            return Futures.immediateFuture(LibraryResult.ofVoid());
        }

        @NonNull
        @Override
        public ListenableFuture<LibraryResult<ImmutableList<MediaItem>>> onGetSearchResult(
            @NonNull MediaLibrarySession session,
            @NonNull MediaSession.ControllerInfo browser,
            @NonNull String query,
            int page,
            int pageSize,
            @Nullable LibraryParams params
        ) {
            return io.submit(() -> {
                List<MediaItem> results = searchCache.get(query);
                if (results == null) results = search(query);
                return LibraryResult.ofItemList(page(results, page, pageSize), params);
            });
        }

        @NonNull
        @Override
        public ListenableFuture<List<MediaItem>> onAddMediaItems(
            @NonNull MediaSession mediaSession,
            @NonNull MediaSession.ControllerInfo controller,
            @NonNull List<MediaItem> mediaItems
        ) {
            return io.submit(() -> resolveAll(mediaItems));
        }

        @NonNull
        @Override
        public ListenableFuture<MediaSession.MediaItemsWithStartPosition> onSetMediaItems(
            @NonNull MediaSession mediaSession,
            @NonNull MediaSession.ControllerInfo controller,
            @NonNull List<MediaItem> mediaItems,
            int startIndex,
            long startPositionMs
        ) {
            return io.submit(() -> {
                // Auto などで 1 曲だけ選ばれたら、そのアルバム／フォルダ全体をキューにする
                if (mediaItems.size() == 1 && !isOwnController(controller)) {
                    String key = mediaItems.get(0).mediaId;
                    String parent = parentOf.get(key);
                    List<MediaItem> siblings = parent != null ? childrenCache.get(parent) : null;
                    if (siblings != null) {
                        List<MediaItem> resolved = new ArrayList<>();
                        int start = 0;
                        for (MediaItem m : siblings) {
                            MediaItem r = resolve(m);
                            if (r == null) continue;
                            if (m.mediaId.equals(key)) start = resolved.size();
                            resolved.add(r);
                        }
                        if (!resolved.isEmpty()) {
                            return new MediaSession.MediaItemsWithStartPosition(resolved, start, startPositionMs);
                        }
                    }
                }
                List<MediaItem> resolved = new ArrayList<>();
                int start = startIndex;
                for (int i = 0; i < mediaItems.size(); i++) {
                    MediaItem item = mediaItems.get(i);
                    if (item.requestMetadata.searchQuery != null && item.mediaId.isEmpty()) {
                        resolved.addAll(resolveAll(Collections.singletonList(item)));
                        continue;
                    }
                    MediaItem r = resolve(item);
                    if (r == null) {
                        if (i < startIndex) start--;
                        continue;
                    }
                    resolved.add(r);
                }
                if (start != C.INDEX_UNSET) start = Math.max(0, Math.min(start, resolved.size() - 1));
                return new MediaSession.MediaItemsWithStartPosition(resolved, start, startPositionMs);
            });
        }

        @NonNull
        @Override
        public ListenableFuture<MediaSession.MediaItemsWithStartPosition> onPlaybackResumption(
            @NonNull MediaSession mediaSession,
            @NonNull MediaSession.ControllerInfo controller,
            boolean isForPlayback
        ) {
            return io.submit(() -> {
                JSONArray arr = new JSONArray(prefs.getString("queue", "[]"));
                List<MediaItem> items = new ArrayList<>();
                int index = prefs.getInt("index", 0);
                int start = 0;
                for (int i = 0; i < arr.length(); i++) {
                    MediaItem m = MediaItems.playable(PlaybackService.this, library, arr.getJSONObject(i));
                    if (m == null) continue;
                    if (i == index) start = items.size();
                    items.add(m);
                }
                if (items.isEmpty()) throw new IllegalStateException("再開できるキューがありません");
                return new MediaSession.MediaItemsWithStartPosition(items, start, prefs.getLong("position", 0));
            });
        }
    }
}
