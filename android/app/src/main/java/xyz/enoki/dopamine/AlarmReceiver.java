package xyz.enoki.dopamine;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** アラームの発火（AlarmManager から呼ばれる） */
public class AlarmReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!AlarmScheduler.ACTION_FIRE.equals(intent.getAction())) return;
        String id = intent.getStringExtra(AlarmScheduler.EXTRA_ID);
        if (id != null) AlarmScheduler.fire(context, id);
    }
}
