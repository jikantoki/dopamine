package xyz.enoki.dopamine;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import java.util.Arrays;
import java.util.List;

/** 端末の再起動・時刻変更・アプリ更新・正確なアラームの許可変更のあとにアラームを登録し直す */
public class BootReceiver extends BroadcastReceiver {

    private static final List<String> ACTIONS = Arrays.asList(
        Intent.ACTION_BOOT_COMPLETED,
        Intent.ACTION_MY_PACKAGE_REPLACED,
        Intent.ACTION_TIME_CHANGED,
        Intent.ACTION_TIMEZONE_CHANGED,
        "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED"
    );

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!ACTIONS.contains(intent.getAction())) return;
        AlarmScheduler.scheduleAll(context);
    }
}
