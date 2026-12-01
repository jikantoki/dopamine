package xyz.enoki.dopamine;

import android.content.ComponentName;
import android.os.Handler;
import android.os.Looper;
import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.PlaybackParameters;
import androidx.media3.common.Player;
import androidx.media3.common.Timeline;
import androidx.media3.session.MediaController;
import androidx.media3.session.SessionToken;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.common.util.concurrent.ListenableFuture;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;
import org.json.JSONObject;

/**
 * アプリ画面（Web）から Android ネイティブの再生エンジン（PlaybackService）を操作するプラグイン
 *
 * イベント:
 * - state : 再生状態（再生中・位置・長さ・現在の曲番号など）
 * - queue : キューが外部（Android Auto・通知など）から変更された
 * - error : 再生エラー
 */
@CapacitorPlugin(name = "DopaminePlayer")
public class DopaminePlayerPlugin extends Plugin {

    private final Handler main = new Handler(Looper.getMainLooper());
    private ListenableFuture<MediaController> controllerFuture;
    private MediaController controller;
    private final List<Consumer<MediaController>> pending = new ArrayList<>();
    private boolean ticking;
    private boolean queueEmitScheduled;

    @Override
    public void load() {
        main.post(this::connect);
    }

    private void connect() {
        if (controllerFuture != null) return;
        SessionToken token = new SessionToken(getContext(), new ComponentName(getContext(), PlaybackService.class));
        controllerFuture = new MediaController.Builder(getContext(), token).buildAsync();
        controllerFuture.addListener(
            () -> {
                try {
                    controller = controllerFuture.get();
                    controller.addListener(listener);
                    for (Consumer<MediaController> c : pending) c.accept(controller);
                    pending.clear();
                    emitState();
                    emitQueue();
                    updateTicker();
                } catch (Exception e) {
                    JSObject err = new JSObject();
                    err.put("message", "再生サービスに接続できませんでした: " + e.getMessage());
                    notifyListeners("error", err);
                }
            },
            ContextCompat.getMainExecutor(getContext())
        );
    }

    @Override
    protected void handleOnDestroy() {
        main.post(() -> {
            if (controller != null) controller.removeListener(listener);
            if (controllerFuture != null) MediaController.releaseFuture(controllerFuture);
            controller = null;
            controllerFuture = null;
        });
    }

    /** MediaController はメインスレッドから操作する必要がある */
    private void run(PluginCall call, Consumer<MediaController> action) {
        main.post(() -> {
            Consumer<MediaController> wrapped = c -> {
                try {
                    action.accept(c);
                    if (call != null) call.resolve();
                } catch (Exception e) {
                    if (call != null) call.reject(e.getMessage());
                }
            };
            if (controller != null) wrapped.accept(controller);
            else {
                pending.add(wrapped);
                connect();
            }
        });
    }

    // ================= 操作 =================

    /**
     * キューを設定
     * tracks: PlayableTrack[], index, position(秒), play, keepCurrent（今の曲を止めずに前後だけ入れ替える）
     */
    @PluginMethod
    public void setQueue(PluginCall call) {
        JSArray tracks = call.getArray("tracks", new JSArray());
        int index = call.getInt("index", 0);
        long positionMs = (long) (call.getDouble("position", 0.0) * 1000);
        boolean play = Boolean.TRUE.equals(call.getBoolean("play", true));
        boolean keepCurrent = Boolean.TRUE.equals(call.getBoolean("keepCurrent", false));
        List<MediaItem> items = new ArrayList<>();
        for (int i = 0; i < tracks.length(); i++) {
            JSONObject t = tracks.optJSONObject(i);
            if (t != null) items.add(MediaItems.browseTrack(t));
        }
        run(call, c -> {
            if (items.isEmpty()) {
                c.stop();
                c.clearMediaItems();
                return;
            }
            int idx = Math.max(0, Math.min(index, items.size() - 1));
            MediaItem current = c.getCurrentMediaItem();
            if (keepCurrent && current != null && items.get(idx).mediaId.equals(current.mediaId)) {
                int ci = c.getCurrentMediaItemIndex();
                int n = c.getMediaItemCount();
                if (ci + 1 < n) c.removeMediaItems(ci + 1, n);
                if (ci > 0) c.removeMediaItems(0, ci);
                if (idx > 0) c.addMediaItems(0, items.subList(0, idx));
                if (idx + 1 < items.size()) c.addMediaItems(items.subList(idx + 1, items.size()));
                return;
            }
            c.setMediaItems(items, idx, positionMs);
            c.prepare();
            if (play) c.play();
            else c.pause();
        });
    }

    @PluginMethod
    public void play(PluginCall call) {
        run(call, c -> {
            if (c.getPlaybackState() == Player.STATE_IDLE) c.prepare();
            if (c.getPlaybackState() == Player.STATE_ENDED) c.seekToDefaultPosition();
            c.play();
        });
    }

    @PluginMethod
    public void pause(PluginCall call) {
        run(call, Player::pause);
    }

    @PluginMethod
    public void seekTo(PluginCall call) {
        long ms = (long) (call.getDouble("position", 0.0) * 1000);
        run(call, c -> c.seekTo(ms));
    }

    @PluginMethod
    public void skipTo(PluginCall call) {
        int index = call.getInt("index", 0);
        run(call, c -> {
            if (index >= 0 && index < c.getMediaItemCount()) {
                c.seekToDefaultPosition(index);
                if (c.getPlaybackState() == Player.STATE_IDLE) c.prepare();
                c.play();
            }
        });
    }

    @PluginMethod
    public void next(PluginCall call) {
        run(call, Player::seekToNext);
    }

    @PluginMethod
    public void previous(PluginCall call) {
        run(call, Player::seekToPrevious);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        run(call, c -> {
            c.stop();
            c.clearMediaItems();
        });
    }

    /** 再生速度。preservesPitch=true なら音程を保つ */
    @PluginMethod
    public void setRate(PluginCall call) {
        float rate = call.getFloat("rate", 1f);
        boolean preservesPitch = Boolean.TRUE.equals(call.getBoolean("preservesPitch", true));
        run(call, c -> c.setPlaybackParameters(new PlaybackParameters(rate, preservesPitch ? 1f : rate)));
    }

    @PluginMethod
    public void setRepeat(PluginCall call) {
        String mode = call.getString("mode", "off");
        int m = "one".equals(mode) ? Player.REPEAT_MODE_ONE : "all".equals(mode) ? Player.REPEAT_MODE_ALL : Player.REPEAT_MODE_OFF;
        run(call, c -> c.setRepeatMode(m));
    }

    @PluginMethod
    public void setShuffle(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        run(call, c -> c.setShuffleModeEnabled(enabled));
    }

    /** イコライザ（10 バンド・dB）。再生中の音にすぐ反映され、保存もされる */
    @PluginMethod
    public void setEqualizer(PluginCall call) {
        JSArray arr = call.getArray("gains", new JSArray());
        float[] gains = new float[EqualizerConfig.BANDS];
        for (int i = 0; i < gains.length && i < arr.length(); i++) {
            gains[i] = (float) arr.optDouble(i, 0);
        }
        Double preamp = call.getDouble("preamp", 0.0);
        EqualizerConfig.set(
            getContext(),
            Boolean.TRUE.equals(call.getBoolean("enabled", false)),
            preamp == null ? 0f : preamp.floatValue(),
            gains
        );
        call.resolve();
    }

    /** 保存した Subsonic サーバーと使用中のサーバー（Android Auto など、アプリ画面が無いときにも使う） */
    @PluginMethod
    public void setSubsonicServers(PluginCall call) {
        SubsonicClient.saveServers(getContext(), call.getArray("servers", new JSArray()), call.getString("activeId", ""));
        call.resolve();
    }

    @PluginMethod
    public void getState(PluginCall call) {
        main.post(() -> {
            if (controller == null) {
                JSObject r = new JSObject();
                r.put("connected", false);
                call.resolve(r);
                return;
            }
            JSObject r = stateObject(controller);
            r.put("connected", true);
            r.put("tracks", queueArray(controller));
            call.resolve(r);
        });
    }

    // ================= イベント =================

    private final Player.Listener listener = new Player.Listener() {
        @Override
        public void onEvents(@NonNull Player player, @NonNull Player.Events events) {
            emitState();
            updateTicker();
        }

        @Override
        public void onTimelineChanged(@NonNull Timeline timeline, int reason) {
            if (reason == Player.TIMELINE_CHANGE_REASON_PLAYLIST_CHANGED) scheduleQueueEmit();
        }

        @Override
        public void onPlayerError(@NonNull PlaybackException error) {
            JSObject err = new JSObject();
            err.put("message", describe(error));
            notifyListeners("error", err);
        }
    };

    private static String describe(PlaybackException e) {
        switch (e.errorCode) {
            case PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED:
            case PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT:
                return "ネットワークエラー";
            case PlaybackException.ERROR_CODE_IO_FILE_NOT_FOUND:
            case PlaybackException.ERROR_CODE_IO_NO_PERMISSION:
                return "ファイルが見つからないか、読み取りの許可がありません";
            case PlaybackException.ERROR_CODE_IO_BAD_HTTP_STATUS:
                return "サーバーエラー";
            case PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED:
            case PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED:
                return "この形式は再生できません";
            default:
                return "再生できませんでした";
        }
    }

    /** 再生中は 0.5 秒ごとに位置を通知 */
    private void updateTicker() {
        boolean shouldTick = controller != null && controller.isPlaying();
        if (shouldTick && !ticking) {
            ticking = true;
            main.postDelayed(tick, 500);
        } else if (!shouldTick) {
            ticking = false;
            main.removeCallbacks(tick);
        }
    }

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (!ticking || controller == null) return;
            emitState();
            main.postDelayed(this, 500);
        }
    };

    private void emitState() {
        if (controller == null) return;
        notifyListeners("state", stateObject(controller));
    }

    private JSObject stateObject(MediaController c) {
        JSObject s = new JSObject();
        s.put("playing", c.isPlaying());
        s.put("playWhenReady", c.getPlayWhenReady());
        s.put("buffering", c.getPlaybackState() == Player.STATE_BUFFERING);
        s.put("ended", c.getPlaybackState() == Player.STATE_ENDED);
        s.put("position", Math.max(0, c.getCurrentPosition()) / 1000.0);
        long d = c.getDuration();
        s.put("duration", d == C.TIME_UNSET ? 0 : d / 1000.0);
        s.put("index", c.getMediaItemCount() == 0 ? -1 : c.getCurrentMediaItemIndex());
        s.put("count", c.getMediaItemCount());
        MediaItem current = c.getCurrentMediaItem();
        s.put("key", current != null ? current.mediaId : null);
        s.put("shuffle", c.getShuffleModeEnabled());
        int rm = c.getRepeatMode();
        s.put("repeat", rm == Player.REPEAT_MODE_ONE ? "one" : rm == Player.REPEAT_MODE_ALL ? "all" : "off");
        s.put("hasNext", c.hasNextMediaItem());
        s.put("hasPrev", c.hasPreviousMediaItem());
        s.put("rate", c.getPlaybackParameters().speed);
        return s;
    }

    private void scheduleQueueEmit() {
        if (queueEmitScheduled) return;
        queueEmitScheduled = true;
        main.postDelayed(() -> {
            queueEmitScheduled = false;
            emitQueue();
        }, 60);
    }

    private void emitQueue() {
        if (controller == null) return;
        JSObject q = new JSObject();
        q.put("tracks", queueArray(controller));
        q.put("index", controller.getMediaItemCount() == 0 ? -1 : controller.getCurrentMediaItemIndex());
        notifyListeners("queue", q);
    }

    private JSArray queueArray(MediaController c) {
        JSArray arr = new JSArray();
        for (int i = 0; i < c.getMediaItemCount(); i++) {
            MediaItem item = c.getMediaItemAt(i);
            JSONObject t = MediaItems.trackOf(item);
            if (t == null) t = fallbackTrack(item);
            arr.put(t);
        }
        return arr;
    }

    private static JSONObject fallbackTrack(MediaItem item) {
        JSONObject t = new JSONObject();
        try {
            String key = item.mediaId;
            int sep = key.indexOf(':');
            MediaMetadata m = item.mediaMetadata;
            t.put("key", key);
            t.put("source", sep > 0 ? key.substring(0, sep) : "subsonic");
            t.put("id", sep > 0 ? key.substring(sep + 1) : key);
            t.put("title", m.title != null ? m.title.toString() : "");
            t.put("artist", m.artist != null ? m.artist.toString() : "");
            t.put("album", m.albumTitle != null ? m.albumTitle.toString() : "");
        } catch (Exception ignored) {}
        return t;
    }
}
