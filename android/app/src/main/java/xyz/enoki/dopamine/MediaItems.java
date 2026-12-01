package xyz.enoki.dopamine;

import android.net.Uri;
import android.os.Bundle;
import androidx.annotation.Nullable;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import java.io.File;
import org.json.JSONObject;

/**
 * Web 側の PlayableTrack（JSON）と Media3 の MediaItem の相互変換
 *
 * PlayableTrack: { key, source, id, title, artist, album, duration, fileName, folder, coverId, albumId, artistId }
 */
final class MediaItems {

    static final String EXTRA_TRACK = "dopamine.track";

    private MediaItems() {}

    /** ローカルライブラリの曲 → PlayableTrack */
    static JSONObject trackFromLocal(JSONObject m) {
        JSONObject t = new JSONObject();
        try {
            String id = m.optString("id");
            String title = m.optString("title");
            t.put("key", "local:" + id);
            t.put("source", "local");
            t.put("id", id);
            t.put("title", title.isEmpty() ? m.optString("fileName") : title);
            t.put("artist", m.optString("artist"));
            t.put("album", m.optString("album"));
            if (m.has("duration")) t.put("duration", m.optDouble("duration"));
            t.put("fileName", m.optString("fileName"));
            t.put("folder", m.optString("folder"));
            if (m.optBoolean("hasCover")) t.put("coverId", id);
        } catch (Exception ignored) {}
        return t;
    }

    /** Subsonic の曲の key（Web 側の subsonicKey と同じ形式） */
    static String subsonicKey(String id, @Nullable String serverId) {
        return serverId == null || serverId.isEmpty() ? "subsonic:" + id : "subsonic:" + serverId + ":" + id;
    }

    /** Subsonic の song → PlayableTrack */
    static JSONObject trackFromSubsonic(JSONObject s, @Nullable String serverId) {
        JSONObject t = new JSONObject();
        try {
            String id = s.optString("id");
            t.put("key", subsonicKey(id, serverId));
            t.put("source", "subsonic");
            if (serverId != null && !serverId.isEmpty()) t.put("serverId", serverId);
            t.put("id", id);
            t.put("title", s.optString("title"));
            t.put("artist", s.optString("artist"));
            t.put("album", s.optString("album"));
            if (s.has("duration")) t.put("duration", s.optDouble("duration"));
            String path = s.optString("path");
            if (!path.isEmpty()) t.put("fileName", path.substring(path.lastIndexOf('/') + 1));
            if (s.has("coverArt")) t.put("coverId", s.optString("coverArt"));
            if (s.has("albumId")) t.put("albumId", s.optString("albumId"));
            if (s.has("artistId")) t.put("artistId", s.optString("artistId"));
        } catch (Exception ignored) {}
        return t;
    }

    @Nullable
    static JSONObject trackOf(MediaItem item) {
        Bundle extras = item.mediaMetadata.extras;
        String json = extras != null ? extras.getString(EXTRA_TRACK) : null;
        if (json != null) {
            try {
                return new JSONObject(json);
            } catch (Exception ignored) {}
        }
        return null;
    }

    /** 再生できる MediaItem（URI 付き）を作る。解決できなければ null */
    @Nullable
    static MediaItem playable(android.content.Context context, LibraryStore library, JSONObject track) {
        String source = track.optString("source");
        String id = track.optString("id");
        Uri uri;
        Uri artwork = null;
        if ("local".equals(source)) {
            JSONObject meta = library.find(id);
            if (meta == null) return null;
            uri = Uri.parse(meta.optString("uri"));
            File cover = library.coverFile(id);
            if (cover.exists()) artwork = Uri.fromFile(cover);
        } else if ("subsonic".equals(source)) {
            SubsonicClient subsonic = SubsonicClient.forServer(context, track.optString("serverId"));
            if (!subsonic.isConfigured()) return null;
            uri = Uri.parse(subsonic.streamUrl(id));
            String coverId = track.optString("coverId");
            if (!coverId.isEmpty()) artwork = Uri.parse(subsonic.coverUrl(coverId, 512));
        } else {
            return null;
        }
        return new MediaItem.Builder()
            .setMediaId(track.optString("key"))
            .setUri(uri)
            .setMediaMetadata(metadata(track, artwork, true))
            .build();
    }

    /** ブラウズ一覧用（URI 無し・軽量） */
    static MediaItem browseTrack(JSONObject track) {
        return new MediaItem.Builder().setMediaId(track.optString("key")).setMediaMetadata(metadata(track, null, true)).build();
    }

    static MediaMetadata metadata(JSONObject track, @Nullable Uri artwork, boolean playable) {
        Bundle extras = new Bundle();
        extras.putString(EXTRA_TRACK, track.toString());
        MediaMetadata.Builder b = new MediaMetadata.Builder()
            .setTitle(track.optString("title"))
            .setArtist(track.optString("artist"))
            .setAlbumTitle(track.optString("album"))
            .setDisplayTitle(track.optString("title"))
            .setSubtitle(track.optString("artist"))
            .setIsPlayable(playable)
            .setIsBrowsable(false)
            .setMediaType(MediaMetadata.MEDIA_TYPE_MUSIC)
            .setExtras(extras);
        double duration = track.optDouble("duration", 0);
        if (duration > 0) b.setDurationMs((long) (duration * 1000));
        if (artwork != null) b.setArtworkUri(artwork);
        return b.build();
    }

    /** フォルダ・アルバムなどの階層 */
    static MediaItem browsable(String mediaId, String title, @Nullable String subtitle, int mediaType, @Nullable Uri artwork) {
        MediaMetadata.Builder b = new MediaMetadata.Builder()
            .setTitle(title)
            .setDisplayTitle(title)
            .setIsBrowsable(true)
            .setIsPlayable(false)
            .setMediaType(mediaType);
        if (subtitle != null) b.setSubtitle(subtitle);
        if (artwork != null) b.setArtworkUri(artwork);
        return new MediaItem.Builder().setMediaId(mediaId).setMediaMetadata(b.build()).build();
    }
}
