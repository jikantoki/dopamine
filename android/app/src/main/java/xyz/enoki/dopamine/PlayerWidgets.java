package xyz.enoki.dopamine;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.util.Log;
import android.view.KeyEvent;
import android.view.View;
import android.widget.RemoteViews;
import androidx.annotation.Nullable;
import java.io.File;
import java.io.FileOutputStream;

/**
 * ホーム画面ウィジェット（2x2・1x4）の表示と操作
 *
 * - 表示内容（曲名・アーティスト・再生中か・カバー画像）は PlaybackService が保存し、ここで描画する
 * - ボタンは MEDIA_BUTTON インテントを PlaybackService に送る（アプリが起動していなくても前回のキューから再開できる）
 */
final class PlayerWidgets {

    private static final String TAG = "DopamineWidget";
    private static final String PREFS = "dopamine_widget";
    private static final String ART_FILE = "widget_art.png";

    /** 描画済みのカバー画像（毎回ファイルから読まないため） */
    private static Bitmap cachedArt;
    private static long cachedArtModified = -1;

    private PlayerWidgets() {}

    // ================= 状態の保存 =================

    static void saveState(Context context, @Nullable String title, @Nullable String artist, boolean playing) {
        prefs(context)
            .edit()
            .putString("title", title)
            .putString("artist", artist)
            .putBoolean("playing", playing)
            .apply();
    }

    /** カバー画像を保存（null なら削除）。ウィジェット用に小さくしておく */
    static void saveArt(Context context, @Nullable Bitmap art) {
        File file = new File(context.getFilesDir(), ART_FILE);
        if (art == null) {
            //noinspection ResultOfMethodCallIgnored
            file.delete();
            cachedArt = null;
            cachedArtModified = -1;
            return;
        }
        // 縦横比が違うジャケットも正方形に切り抜く（1x4 で縦幅いっぱいの正方形にするため）
        Bitmap scaled = scale(squareCrop(art), 320);
        try (FileOutputStream out = new FileOutputStream(file)) {
            scaled.compress(Bitmap.CompressFormat.PNG, 100, out);
            cachedArt = scaled;
            cachedArtModified = file.lastModified();
        } catch (Exception e) {
            Log.w(TAG, "カバー画像を保存できませんでした", e);
        }
    }

    static Bitmap squareCrop(Bitmap src) {
        int w = src.getWidth();
        int h = src.getHeight();
        if (w == h) return src;
        int s = Math.min(w, h);
        return Bitmap.createBitmap(src, (w - s) / 2, (h - s) / 2, s, s);
    }

    static Bitmap scale(Bitmap src, int max) {
        int w = src.getWidth();
        int h = src.getHeight();
        float r = Math.min(1f, (float) max / Math.max(w, h));
        if (r >= 1f) return src;
        return Bitmap.createScaledBitmap(src, Math.max(1, Math.round(w * r)), Math.max(1, Math.round(h * r)), true);
    }

    // ================= 描画 =================

    /** 配置されているすべての Dopamine ウィジェットを更新 */
    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        update(context, manager, manager.getAppWidgetIds(new ComponentName(context, PlayerWidget2x2Provider.class)), R.layout.widget_player_2x2);
        update(context, manager, manager.getAppWidgetIds(new ComponentName(context, PlayerWidget4x1Provider.class)), R.layout.widget_player_4x1);
    }

    static void update(Context context, AppWidgetManager manager, int[] ids, int layout) {
        if (ids == null || ids.length == 0) return;
        try {
            manager.updateAppWidget(ids, build(context, layout));
        } catch (Exception e) {
            Log.w(TAG, "ウィジェットを更新できませんでした", e);
        }
    }

    private static RemoteViews build(Context context, int layout) {
        SharedPreferences p = prefs(context);
        String title = p.getString("title", null);
        String artist = p.getString("artist", null);
        boolean playing = p.getBoolean("playing", false);

        RemoteViews v = new RemoteViews(context.getPackageName(), layout);
        boolean hasTrack = title != null && !title.isEmpty();
        v.setTextViewText(R.id.widget_title, hasTrack ? title : context.getString(R.string.app_name));
        v.setTextViewText(
            R.id.widget_artist,
            hasTrack ? (artist == null ? "" : artist) : context.getString(R.string.widget_idle)
        );

        v.setImageViewResource(R.id.widget_play, playing ? R.drawable.ic_widget_pause : R.drawable.ic_widget_play);
        v.setContentDescription(R.id.widget_play, context.getString(playing ? R.string.widget_pause : R.string.widget_play));

        Bitmap art = loadArt(context);
        boolean wide = layout == R.layout.widget_player_4x1;
        if (art != null) {
            v.setImageViewBitmap(R.id.widget_cover, art);
            if (!wide) v.setViewVisibility(R.id.widget_placeholder, View.GONE);
        } else if (wide) {
            // 1x4 は縦幅いっぱいの正方形にするため、大きさを持った画像を使う
            v.setImageViewResource(R.id.widget_cover, R.drawable.widget_cover_placeholder);
        } else {
            v.setImageViewResource(R.id.widget_cover, R.drawable.widget_cover_bg);
            v.setViewVisibility(R.id.widget_placeholder, View.VISIBLE);
        }

        v.setOnClickPendingIntent(R.id.widget_root, openApp(context));
        v.setOnClickPendingIntent(R.id.widget_prev, mediaButton(context, KeyEvent.KEYCODE_MEDIA_PREVIOUS, 11));
        v.setOnClickPendingIntent(R.id.widget_play, mediaButton(context, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, 12));
        v.setOnClickPendingIntent(R.id.widget_next, mediaButton(context, KeyEvent.KEYCODE_MEDIA_NEXT, 13));
        return v;
    }

    @Nullable
    private static Bitmap loadArt(Context context) {
        File file = new File(context.getFilesDir(), ART_FILE);
        if (!file.exists()) return null;
        if (cachedArt != null && cachedArtModified == file.lastModified()) return cachedArt;
        try {
            cachedArt = BitmapFactory.decodeFile(file.getAbsolutePath());
            cachedArtModified = file.lastModified();
            return cachedArt;
        } catch (Exception e) {
            return null;
        }
    }

    private static PendingIntent openApp(Context context) {
        Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (launch == null) launch = new Intent(context, MainActivity.class);
        launch.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, 10, launch, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** Media3 の MediaSessionService はメディアボタンのインテントを受け取ってセッションに渡す */
    private static PendingIntent mediaButton(Context context, int keyCode, int requestCode) {
        Intent intent = new Intent(Intent.ACTION_MEDIA_BUTTON)
            .setComponent(new ComponentName(context, PlaybackService.class))
            .putExtra(Intent.EXTRA_KEY_EVENT, new KeyEvent(KeyEvent.ACTION_DOWN, keyCode));
        int flags = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return PendingIntent.getForegroundService(context, requestCode, intent, flags);
        }
        return PendingIntent.getService(context, requestCode, intent, flags);
    }

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
