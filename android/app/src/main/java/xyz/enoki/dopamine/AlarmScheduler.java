package xyz.enoki.dopamine;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.KeyEvent;
import androidx.annotation.Nullable;
import java.util.Calendar;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * アラーム・タイマー（指定時刻／○時間○分後に「再生」「停止」）
 *
 * アラーム一覧は Web 側で編集され、setAlarms で丸ごと渡される。
 * AlarmManager で登録するので、アプリを閉じていても・画面が消えていても動く。
 *
 * アラーム: { id, enabled, action: "play"|"stop", type: "at"|"after", hour, minute, repeatDaily, durationMin, nextAt }
 */
final class AlarmScheduler {

    private static final String TAG = "DopamineAlarm";
    private static final String PREFS = "dopamine_alarms";
    static final String ACTION_FIRE = "xyz.enoki.dopamine.ALARM_FIRE";
    static final String EXTRA_ID = "alarmId";

    /** 発火などで一覧が変わったときにアプリ画面へ知らせる */
    interface Listener {
        void onAlarmsChanged(JSONArray alarms);
    }

    @Nullable
    static Listener listener;

    private AlarmScheduler() {}

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static JSONArray load(Context c) {
        try {
            return new JSONArray(prefs(c).getString("alarms", "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    private static void save(Context c, JSONArray alarms) {
        prefs(c).edit().putString("alarms", alarms.toString()).apply();
    }

    /** 一覧を保存して AlarmManager に登録し直す */
    static void setAll(Context c, JSONArray alarms) {
        cancelAll(c);
        save(c, alarms);
        scheduleAll(c);
    }

    // ================= 登録 =================

    static boolean canScheduleExact(Context c) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true;
        AlarmManager am = c.getSystemService(AlarmManager.class);
        return am != null && am.canScheduleExactAlarms();
    }

    private static PendingIntent fireIntent(Context c, String id, int flags) {
        Intent intent = new Intent(c, AlarmReceiver.class).setAction(ACTION_FIRE).putExtra(EXTRA_ID, id);
        // id ごとに別の PendingIntent にするため data に入れる
        intent.setData(android.net.Uri.parse("dopamine-alarm://" + id));
        return PendingIntent.getBroadcast(c, 0, intent, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void cancelAll(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) return;
        JSONArray old = load(c);
        for (int i = 0; i < old.length(); i++) {
            JSONObject a = old.optJSONObject(i);
            if (a == null) continue;
            PendingIntent pi = fireIntent(c, a.optString("id"), PendingIntent.FLAG_NO_CREATE);
            if (pi != null) {
                am.cancel(pi);
                pi.cancel();
            }
        }
    }

    /** 保存されている一覧を登録（端末の再起動後や時刻変更時にも呼ぶ） */
    static void scheduleAll(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) return;
        JSONArray alarms = load(c);
        long now = System.currentTimeMillis();
        boolean changed = false;
        for (int i = 0; i < alarms.length(); i++) {
            JSONObject a = alarms.optJSONObject(i);
            if (a == null || !a.optBoolean("enabled")) continue;
            long at = a.optLong("nextAt", 0);
            if (at <= now) {
                // 端末の電源が切れていた等で過ぎてしまった
                if ("at".equals(a.optString("type")) && a.optBoolean("repeatDaily")) {
                    at = nextDaily(a.optInt("hour"), a.optInt("minute"), now);
                    put(a, "nextAt", at);
                } else {
                    put(a, "enabled", false);
                    changed = true;
                    continue;
                }
                changed = true;
            }
            PendingIntent pi = fireIntent(c, a.optString("id"), PendingIntent.FLAG_UPDATE_CURRENT);
            try {
                if (canScheduleExact(c)) {
                    if ("play".equals(a.optString("action"))) {
                        // 目覚まし用途：ステータスバーにアラームアイコンが出る
                        am.setAlarmClock(new AlarmManager.AlarmClockInfo(at, openAppIntent(c)), pi);
                    } else {
                        am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                    }
                } else {
                    // 正確なアラームが許可されていない場合（数分ずれることがある）
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                }
            } catch (SecurityException e) {
                Log.w(TAG, "アラームを登録できませんでした", e);
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            }
        }
        if (changed) {
            save(c, alarms);
            notifyChanged(alarms);
        }
    }

    private static PendingIntent openAppIntent(Context c) {
        Intent launch = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        if (launch == null) launch = new Intent(c, MainActivity.class);
        return PendingIntent.getActivity(c, 20, launch, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    static long nextDaily(int hour, int minute, long now) {
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(now);
        cal.set(Calendar.HOUR_OF_DAY, hour);
        cal.set(Calendar.MINUTE, minute);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        while (cal.getTimeInMillis() <= now) cal.add(Calendar.DAY_OF_MONTH, 1);
        return cal.getTimeInMillis();
    }

    private static void put(JSONObject o, String k, Object v) {
        try {
            o.put(k, v);
        } catch (Exception ignored) {}
    }

    private static void notifyChanged(JSONArray alarms) {
        Listener l = listener;
        if (l != null) new Handler(Looper.getMainLooper()).post(() -> l.onAlarmsChanged(alarms));
    }

    // ================= 発火 =================

    static void fire(Context c, String id) {
        JSONArray alarms = load(c);
        JSONObject alarm = null;
        for (int i = 0; i < alarms.length(); i++) {
            JSONObject a = alarms.optJSONObject(i);
            if (a != null && id.equals(a.optString("id"))) alarm = a;
        }
        if (alarm == null || !alarm.optBoolean("enabled")) return;

        String action = alarm.optString("action");
        Log.i(TAG, "アラーム発火: " + id + " " + action);
        if ("play".equals(action)) play(c);
        else pause();

        // 次回の設定（毎日なら翌日、それ以外は無効化）
        if ("at".equals(alarm.optString("type")) && alarm.optBoolean("repeatDaily")) {
            put(alarm, "nextAt", nextDaily(alarm.optInt("hour"), alarm.optInt("minute"), System.currentTimeMillis() + 60_000));
        } else {
            put(alarm, "enabled", false);
        }
        save(c, alarms);
        scheduleAll(c);
        notifyChanged(alarms);
    }

    private static void play(Context c) {
        Handler main = new Handler(Looper.getMainLooper());
        PlaybackService service = PlaybackService.runningInstance();
        if (service != null) {
            main.post(service::alarmPlay);
            return;
        }
        // サービスが動いていなければ、前回のキューから再開（メディアボタンの「再生」として送る）
        if (!PlaybackService.hasSavedQueue(c)) {
            Log.w(TAG, "再生できるキューがありません");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_MEDIA_BUTTON)
            .setComponent(new ComponentName(c, PlaybackService.class))
            .putExtra(Intent.EXTRA_KEY_EVENT, new KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_MEDIA_PLAY));
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) c.startForegroundService(intent);
            else c.startService(intent);
        } catch (Exception e) {
            Log.w(TAG, "再生を開始できませんでした", e);
        }
    }

    private static void pause() {
        PlaybackService service = PlaybackService.runningInstance();
        if (service != null) new Handler(Looper.getMainLooper()).post(service::alarmPause);
    }
}
