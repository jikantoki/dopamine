package xyz.enoki.dopamine;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.view.WindowManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;

/**
 * 端末まわりの設定
 * - 画面の常時点灯
 * - アラーム・タイマー（AlarmScheduler）
 */
@CapacitorPlugin(name = "DopamineSystem")
public class SystemPlugin extends Plugin {

    @Override
    public void load() {
        AlarmScheduler.listener = alarms -> {
            JSObject data = new JSObject();
            data.put("alarms", toJsArray(alarms));
            notifyListeners("alarmsChanged", data);
        };
    }

    @Override
    protected void handleOnDestroy() {
        AlarmScheduler.listener = null;
    }

    @Override
    protected void handleOnResume() {
        // 許可設定の画面から戻ってきたときなどに再登録
        AlarmScheduler.scheduleAll(getContext());
    }

    private static JSArray toJsArray(JSONArray arr) {
        try {
            return new JSArray(arr.toString());
        } catch (Exception e) {
            return new JSArray();
        }
    }

    // ================= 画面の常時点灯 =================

    @PluginMethod
    public void setKeepScreenOn(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        getActivity()
            .runOnUiThread(() -> {
                if (enabled) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                call.resolve();
            });
    }

    // ================= アラーム =================

    @PluginMethod
    public void setAlarms(PluginCall call) {
        JSArray alarms = call.getArray("alarms", new JSArray());
        AlarmScheduler.setAll(getContext(), alarms);
        call.resolve(alarmState());
    }

    @PluginMethod
    public void getAlarms(PluginCall call) {
        call.resolve(alarmState());
    }

    private JSObject alarmState() {
        JSObject r = new JSObject();
        r.put("alarms", toJsArray(AlarmScheduler.load(getContext())));
        r.put("exact", AlarmScheduler.canScheduleExact(getContext()));
        return r;
    }

    /** 「アラームとリマインダー」の許可画面を開く（Android 12 以降） */
    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        }
        call.resolve();
    }
}
