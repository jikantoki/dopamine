package xyz.enoki.dopamine;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

/** ホーム画面ウィジェット（1×4：横4マス×縦1マス） */
public class PlayerWidget4x1Provider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        PlayerWidgets.update(context, manager, appWidgetIds, R.layout.widget_player_4x1);
    }
}
