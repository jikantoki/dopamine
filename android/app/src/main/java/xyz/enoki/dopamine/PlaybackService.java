package xyz.enoki.dopamine;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;
import android.util.Base64;
import android.util.Log;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 再生中はフォアグラウンドサービスとして常駐し、
 * - アプリがバックグラウンドでも WebView の再生が止められないようにする
 * - 通知・ロック画面・Bluetooth 機器の再生ボタンを MediaSession で受け取り、Web 側へ伝える
 */
public class PlaybackService extends Service {

    private static final String TAG = "DopaminePlayback";
    private static final String CHANNEL_ID = "dopamine_playback";
    private static final int NOTIFICATION_ID = 1001;

    static final String ACTION_PLAY = "xyz.enoki.dopamine.PLAY";
    static final String ACTION_PAUSE = "xyz.enoki.dopamine.PAUSE";
    static final String ACTION_NEXT = "xyz.enoki.dopamine.NEXT";
    static final String ACTION_PREV = "xyz.enoki.dopamine.PREV";
    static final String ACTION_STOP = "xyz.enoki.dopamine.STOP";

    /** Web 側から渡される曲情報と再生状態 */
    static class MediaInfo {
        String title = "";
        String artist = "";
        String album = "";
        String artworkUrl;
        String artworkBase64;
        boolean playing;
        long positionMs;
        long durationMs;
        float rate = 1f;
    }

    private static volatile PlaybackService running;
    private static MediaInfo pending;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    private MediaSessionCompat session;
    private MediaInfo current;
    private Bitmap artwork;
    private String artworkKey;
    private boolean foreground;

    // ================= 静的 API（プラグインから呼ぶ） =================

    static void update(Context context, MediaInfo info) {
        PlaybackService service = running;
        if (service != null) {
            service.mainHandler.post(() -> service.apply(info));
            return;
        }
        // 再生が始まったときだけサービスを起動する
        if (!info.playing) {
            return;
        }
        pending = info;
        try {
            ContextCompat.startForegroundService(context, new Intent(context, PlaybackService.class));
        } catch (Exception e) {
            // Android 12 以降、バックグラウンドからは起動できない場合がある
            Log.w(TAG, "サービスを開始できませんでした", e);
        }
    }

    static void stop(Context context) {
        PlaybackService service = running;
        if (service != null) {
            service.mainHandler.post(service::shutdown);
        }
    }

    // ================= ライフサイクル =================

    @Override
    public void onCreate() {
        super.onCreate();
        running = this;
        createChannel();

        session = new MediaSessionCompat(this, "Dopamine");
        session.setCallback(
            new MediaSessionCompat.Callback() {
                @Override
                public void onPlay() {
                    MediaControlsPlugin.emit("play", null);
                }

                @Override
                public void onPause() {
                    MediaControlsPlugin.emit("pause", null);
                }

                @Override
                public void onSkipToNext() {
                    MediaControlsPlugin.emit("next", null);
                }

                @Override
                public void onSkipToPrevious() {
                    MediaControlsPlugin.emit("prev", null);
                }

                @Override
                public void onStop() {
                    MediaControlsPlugin.emit("stop", null);
                }

                @Override
                public void onSeekTo(long pos) {
                    MediaControlsPlugin.emit("seek", pos / 1000.0);
                }
            }
        );
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (launch != null) {
            session.setSessionActivity(PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE));
        }
        session.setActive(true);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        // startForegroundService の後は 5 秒以内に startForeground が必要
        MediaInfo info = pending != null ? pending : current != null ? current : new MediaInfo();
        pending = null;
        apply(info);
        if (!foreground) {
            goForeground(buildNotification());
        }

        String action = intent != null ? intent.getAction() : null;
        if (action != null) {
            switch (action) {
                case ACTION_PLAY:
                    MediaControlsPlugin.emit("play", null);
                    break;
                case ACTION_PAUSE:
                    MediaControlsPlugin.emit("pause", null);
                    break;
                case ACTION_NEXT:
                    MediaControlsPlugin.emit("next", null);
                    break;
                case ACTION_PREV:
                    MediaControlsPlugin.emit("prev", null);
                    break;
                case ACTION_STOP:
                    MediaControlsPlugin.emit("stop", null);
                    shutdown();
                    break;
                default:
                    break;
            }
        }
        return START_NOT_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // アプリをタスクから消したら WebView も終了するので通知を片付ける
        shutdown();
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        running = null;
        if (session != null) {
            session.setActive(false);
            session.release();
            session = null;
        }
        executor.shutdownNow();
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    // ================= 状態の反映 =================

    private void apply(MediaInfo info) {
        if (session == null) {
            return;
        }
        current = info;
        updateArtwork(info);

        MediaMetadataCompat.Builder meta = new MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, info.title)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, info.artist)
            .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, info.album);
        if (info.durationMs > 0) {
            meta.putLong(MediaMetadataCompat.METADATA_KEY_DURATION, info.durationMs);
        }
        if (artwork != null) {
            meta.putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, artwork);
        }
        session.setMetadata(meta.build());

        long actions = PlaybackStateCompat.ACTION_PLAY |
            PlaybackStateCompat.ACTION_PAUSE |
            PlaybackStateCompat.ACTION_PLAY_PAUSE |
            PlaybackStateCompat.ACTION_SKIP_TO_NEXT |
            PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS |
            PlaybackStateCompat.ACTION_SEEK_TO |
            PlaybackStateCompat.ACTION_STOP;
        session.setPlaybackState(
            new PlaybackStateCompat.Builder()
                .setActions(actions)
                .setState(
                    info.playing ? PlaybackStateCompat.STATE_PLAYING : PlaybackStateCompat.STATE_PAUSED,
                    info.positionMs,
                    info.playing ? info.rate : 0f
                )
                .build()
        );

        Notification notification = buildNotification();
        if (!foreground) {
            goForeground(notification);
        } else {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.notify(NOTIFICATION_ID, notification);
            }
        }
    }

    private void goForeground(Notification notification) {
        try {
            int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK : 0;
            ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, type);
            foreground = true;
        } catch (Exception e) {
            Log.w(TAG, "フォアグラウンド化に失敗しました", e);
        }
    }

    private void shutdown() {
        foreground = false;
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    // ================= カバー画像 =================

    private void updateArtwork(MediaInfo info) {
        String key = info.artworkBase64 != null
            ? "b64:" + info.artworkBase64.length() + ":" + info.artworkBase64.hashCode()
            : info.artworkUrl != null ? info.artworkUrl : null;
        if (key == null) {
            artwork = null;
            artworkKey = null;
            return;
        }
        if (key.equals(artworkKey)) {
            return;
        }
        artworkKey = key;
        artwork = null;
        if (info.artworkBase64 != null) {
            try {
                byte[] bytes = Base64.decode(info.artworkBase64, Base64.DEFAULT);
                artwork = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
            } catch (Exception e) {
                Log.w(TAG, "カバー画像を読み込めませんでした", e);
            }
            return;
        }
        final String url = info.artworkUrl;
        executor.execute(() -> {
            Bitmap bmp = download(url);
            mainHandler.post(() -> {
                if (bmp != null && url.equals(artworkKey) && current != null) {
                    artwork = bmp;
                    apply(current);
                }
            });
        });
    }

    @Nullable
    private static Bitmap download(String url) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(url).openConnection();
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            try (InputStream in = conn.getInputStream()) {
                return BitmapFactory.decodeStream(in);
            }
        } catch (Exception e) {
            Log.w(TAG, "カバー画像をダウンロードできませんでした", e);
            return null;
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    // ================= 通知 =================

    private void createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            getString(R.string.playback_channel_name),
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription(getString(R.string.playback_channel_description));
        channel.setShowBadge(false);
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.createNotificationChannel(channel);
        }
    }

    private PendingIntent serviceIntent(String action, int requestCode) {
        Intent intent = new Intent(this, PlaybackService.class).setAction(action);
        return PendingIntent.getService(this, requestCode, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private Notification buildNotification() {
        MediaInfo info = current != null ? current : new MediaInfo();
        boolean playing = info.playing;

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_dopamine)
            .setContentTitle(info.title == null || info.title.isEmpty() ? "Dopamine" : info.title)
            .setContentText(info.artist)
            .setSubText(info.album)
            .setLargeIcon(artwork)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setOngoing(playing)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
            .setDeleteIntent(serviceIntent(ACTION_STOP, 5))
            .addAction(R.drawable.ic_media_prev, "前の曲", serviceIntent(ACTION_PREV, 1))
            .addAction(
                playing ? R.drawable.ic_media_pause : R.drawable.ic_media_play,
                playing ? "一時停止" : "再生",
                serviceIntent(playing ? ACTION_PAUSE : ACTION_PLAY, 2)
            )
            .addAction(R.drawable.ic_media_next, "次の曲", serviceIntent(ACTION_NEXT, 3))
            .addAction(R.drawable.ic_media_close, "停止", serviceIntent(ACTION_STOP, 4))
            .setStyle(
                new androidx.media.app.NotificationCompat.MediaStyle()
                    .setMediaSession(session != null ? session.getSessionToken() : null)
                    .setShowActionsInCompactView(0, 1, 2)
                    .setShowCancelButton(true)
                    .setCancelButtonIntent(serviceIntent(ACTION_STOP, 6))
            );

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            builder.setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE);
        }

        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (launch != null) {
            launch.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            builder.setContentIntent(PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE));
        }
        return builder.build();
    }
}
