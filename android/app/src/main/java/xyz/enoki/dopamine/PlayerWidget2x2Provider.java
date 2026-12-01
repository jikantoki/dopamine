package xyz.enoki.dopamine;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

/** ホーム画面ウィジェット（2×2） */
public class PlayerWidget2x2Provider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        PlayerWidgets.update(context, manager, appWidgetIds, R.layout.widget_player_2x2);
    }
}
