package xyz.enoki.dopamine;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 通知・ロック画面・Bluetooth ボタンからの再生操作を Web 側とやり取りするプラグイン
 *
 * JS → ネイティブ: update()（曲情報・再生状態）, stop()
 * ネイティブ → JS: "action" イベント（play / pause / next / prev / stop / seek）
 */
@CapacitorPlugin(name = "MediaControls")
public class MediaControlsPlugin extends Plugin {

    private static MediaControlsPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (instance == this) {
            instance = null;
        }
        PlaybackService.stop(getContext());
    }

    /** PlaybackService から呼ばれ、Web 側へ操作を伝える */
    static void emit(String action, Double positionSec) {
        MediaControlsPlugin plugin = instance;
        if (plugin == null) {
            return;
        }
        JSObject data = new JSObject();
        data.put("action", action);
        if (positionSec != null) {
            data.put("position", positionSec);
        }
        plugin.notifyListeners("action", data);
    }

    @PluginMethod
    public void update(PluginCall call) {
        PlaybackService.MediaInfo info = new PlaybackService.MediaInfo();
        info.title = call.getString("title", "");
        info.artist = call.getString("artist", "");
        info.album = call.getString("album", "");
        info.artworkUrl = call.getString("artworkUrl");
        info.artworkBase64 = call.getString("artworkBase64");
        info.playing = Boolean.TRUE.equals(call.getBoolean("playing", false));
        info.positionMs = (long) (call.getDouble("position", 0.0) * 1000);
        info.durationMs = (long) (call.getDouble("duration", 0.0) * 1000);
        Double rate = call.getDouble("rate", 1.0);
        info.rate = rate == null ? 1f : rate.floatValue();
        PlaybackService.update(getContext(), info);
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        PlaybackService.stop(getContext());
        call.resolve();
    }
}
