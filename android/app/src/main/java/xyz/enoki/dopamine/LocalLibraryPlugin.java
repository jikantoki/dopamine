package xyz.enoki.dopamine;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.util.Log;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/**
 * Android 版のローカルライブラリ
 *
 * Storage Access Framework でファイル／フォルダを選び、content:// URI と読み取り許可を保持する。
 * ファイルはコピーしないので容量を消費しない。タグは MediaMetadataRetriever で読む。
 */
@CapacitorPlugin(name = "LocalLibrary")
public class LocalLibraryPlugin extends Plugin {

    private static final String TAG = "DopamineImport";
    private static final List<String> AUDIO_EXT = Arrays.asList(
        "mp3", "m4a", "aac", "flac", "ogg", "oga", "opus", "wav", "webm", "weba", "mp4", "aif", "aiff", "wma", "mka", "3gp", "amr"
    );

    private final ExecutorService worker = Executors.newSingleThreadExecutor();

    private LibraryStore store() {
        return LibraryStore.get(getContext());
    }

    // ================= 一覧・更新 =================

    @PluginMethod
    public void list(PluginCall call) {
        worker.execute(() -> {
            JSArray arr = new JSArray();
            for (JSONObject t : store().all()) arr.put(t);
            JSObject r = new JSObject();
            r.put("tracks", arr);
            r.put("coversDir", store().getCoversDir().getAbsolutePath());
            call.resolve(r);
        });
    }

    /** [{ id, folder?, duration? }] */
    @PluginMethod
    public void update(PluginCall call) {
        JSArray patches = call.getArray("tracks", new JSArray());
        worker.execute(() -> {
            store().update(patches);
            call.resolve();
        });
    }

    @PluginMethod
    public void remove(PluginCall call) {
        JSArray ids = call.getArray("ids", new JSArray());
        worker.execute(() -> {
            List<String> list = new ArrayList<>();
            for (int i = 0; i < ids.length(); i++) list.add(ids.optString(i));
            store().remove(list);
            call.resolve();
        });
    }

    @PluginMethod
    public void clear(PluginCall call) {
        worker.execute(() -> {
            store().clear();
            // 保持していた読み取り許可も手放す
            ContentResolver resolver = getContext().getContentResolver();
            for (android.content.UriPermission p : resolver.getPersistedUriPermissions()) {
                try {
                    resolver.releasePersistableUriPermission(p.getUri(), Intent.FLAG_GRANT_READ_URI_PERMISSION);
                } catch (Exception ignored) {}
            }
            call.resolve();
        });
    }

    // ================= 取り込み =================

    /** 複数ファイルを選んで、指定したフォルダ名で取り込む */
    @PluginMethod
    public void pickFiles(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("audio/*");
        intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "audio/*", "application/ogg", "application/x-flac", "video/mp4" });
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "onFilesPicked");
    }

    /** フォルダを選んで、中のフォルダ構成ごと取り込む */
    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "onFolderPicked");
    }

    private static final class Entry {

        final Uri uri;
        final String name;
        final String mime;
        final long size;
        final String folder;
        /** 同じフォルダにある同じ名前の .lrc（歌詞） */
        Uri lrc;

        Entry(Uri uri, String name, String mime, long size, String folder) {
            this.uri = uri;
            this.name = name;
            this.mime = mime;
            this.size = size;
            this.folder = folder;
        }
    }

    @ActivityCallback
    private void onFilesPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null) {
            call.reject("canceled", "CANCELED");
            return;
        }
        List<Uri> uris = new ArrayList<>();
        ClipData clip = data.getClipData();
        if (clip != null) {
            for (int i = 0; i < clip.getItemCount(); i++) uris.add(clip.getItemAt(i).getUri());
        } else if (data.getData() != null) {
            uris.add(data.getData());
        }
        String folder = call.getString("folder", "未分類");
        worker.execute(() -> {
            ContentResolver resolver = getContext().getContentResolver();
            List<Entry> entries = new ArrayList<>();
            for (Uri uri : uris) {
                try {
                    resolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                } catch (Exception e) {
                    Log.w(TAG, "読み取り許可を保持できませんでした: " + uri, e);
                }
                String name = uri.getLastPathSegment();
                long size = 0;
                try (Cursor c = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE }, null, null, null)) {
                    if (c != null && c.moveToFirst()) {
                        name = c.getString(0);
                        size = c.isNull(1) ? 0 : c.getLong(1);
                    }
                } catch (Exception ignored) {}
                entries.add(new Entry(uri, name == null ? "unknown" : name, resolver.getType(uri), size, folder));
            }
            importEntries(call, entries, 0);
        });
    }

    @ActivityCallback
    private void onFolderPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            call.reject("canceled", "CANCELED");
            return;
        }
        Uri tree = data.getData();
        worker.execute(() -> {
            ContentResolver resolver = getContext().getContentResolver();
            try {
                resolver.takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } catch (Exception e) {
                Log.w(TAG, "フォルダの読み取り許可を保持できませんでした", e);
            }
            String rootId = DocumentsContract.getTreeDocumentId(tree);
            String rootName = rootId;
            try (
                Cursor c = resolver.query(
                    DocumentsContract.buildDocumentUriUsingTree(tree, rootId),
                    new String[] { DocumentsContract.Document.COLUMN_DISPLAY_NAME },
                    null,
                    null,
                    null
                )
            ) {
                if (c != null && c.moveToFirst()) rootName = c.getString(0);
            } catch (Exception ignored) {}
            List<Entry> entries = new ArrayList<>();
            int[] skipped = { 0 };
            notifyProgress(0, 0, "フォルダを読み込んでいます…");
            Map<String, Uri> lrcs = new HashMap<>();
            walk(resolver, tree, rootId, rootName, entries, lrcs, skipped);
            for (Entry e : entries) e.lrc = lrcs.get(lrcKey(e.folder, e.name));
            importEntries(call, entries, skipped[0]);
        });
    }

    /** 「フォルダ/拡張子を除いたファイル名」（小文字）。音声ファイルと .lrc を対応づける */
    private static String lrcKey(String folder, String name) {
        int dot = name.lastIndexOf('.');
        String base = dot > 0 ? name.substring(0, dot) : name;
        return (folder + "/" + base).toLowerCase(Locale.ROOT);
    }

    private void walk(ContentResolver resolver, Uri tree, String docId, String path, List<Entry> out, Map<String, Uri> lrcs, int[] skipped) {
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId);
        String[] projection = {
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_SIZE
        };
        List<String[]> dirs = new ArrayList<>();
        try (Cursor c = resolver.query(children, projection, null, null, null)) {
            if (c == null) return;
            while (c.moveToNext()) {
                String id = c.getString(0);
                String name = c.getString(1);
                String mime = c.getString(2);
                long size = c.isNull(3) ? 0 : c.getLong(3);
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                    dirs.add(new String[] { id, name });
                } else if (isAudio(name, mime)) {
                    out.add(new Entry(DocumentsContract.buildDocumentUriUsingTree(tree, id), name, mime, size, path));
                } else if (name != null && name.toLowerCase(Locale.ROOT).endsWith(".lrc")) {
                    lrcs.put(lrcKey(path, name), DocumentsContract.buildDocumentUriUsingTree(tree, id));
                } else {
                    skipped[0]++;
                }
            }
        } catch (Exception e) {
            Log.w(TAG, "フォルダを読めませんでした: " + path, e);
        }
        for (String[] d : dirs) walk(resolver, tree, d[0], path + "/" + d[1], out, lrcs, skipped);
    }

    private static boolean isAudio(String name, String mime) {
        if (mime != null && mime.startsWith("audio/")) return true;
        if (name == null) return false;
        int dot = name.lastIndexOf('.');
        return dot >= 0 && AUDIO_EXT.contains(name.substring(dot + 1).toLowerCase(Locale.ROOT));
    }

    private void notifyProgress(int done, int total, String current) {
        JSObject p = new JSObject();
        p.put("done", done);
        p.put("total", total);
        p.put("current", current);
        notifyListeners("importProgress", p);
    }

    private void importEntries(PluginCall call, List<Entry> entries, int skipped) {
        Set<String> known = store().knownUris();
        List<JSONObject> imported = new ArrayList<>();
        JSArray errors = new JSArray();
        int duplicates = 0;
        int done = 0;
        int batch = 0;
        List<JSONObject> pendingSave = new ArrayList<>();
        for (Entry e : entries) {
            notifyProgress(done, entries.size(), e.name);
            if (known.contains(e.uri.toString())) {
                duplicates++;
            } else {
                try {
                    JSONObject meta = readMeta(e);
                    imported.add(meta);
                    pendingSave.add(meta);
                    known.add(e.uri.toString());
                } catch (Exception ex) {
                    Log.w(TAG, "取り込みに失敗: " + e.name, ex);
                    errors.put(e.name);
                }
            }
            done++;
            // 大量取り込みの途中で落ちても進捗が残るように、こまめに保存
            if (++batch >= 50) {
                store().addAll(pendingSave);
                pendingSave.clear();
                batch = 0;
            }
        }
        if (!pendingSave.isEmpty()) store().addAll(pendingSave);
        notifyProgress(done, entries.size(), "");

        JSArray arr = new JSArray();
        for (JSONObject t : imported) arr.put(t);
        JSObject r = new JSObject();
        r.put("tracks", arr);
        r.put("errors", errors);
        r.put("skipped", skipped);
        r.put("duplicates", duplicates);
        call.resolve(r);
    }

    private JSONObject readMeta(Entry e) throws Exception {
        String id = UUID.randomUUID().toString();
        String base = e.name.contains(".") ? e.name.substring(0, e.name.lastIndexOf('.')) : e.name;
        JSONObject m = new JSONObject();
        m.put("id", id);
        m.put("uri", e.uri.toString());
        m.put("folder", e.folder);
        m.put("fileName", e.name);
        m.put("mime", e.mime != null ? e.mime : "audio/mpeg");
        m.put("size", e.size);
        m.put("addedAt", System.currentTimeMillis());
        if (e.lrc != null) m.put("lrcUri", e.lrc.toString());

        String title = null, artist = null, album = null, albumArtist = null, genre = null;
        byte[] picture = null;
        MediaMetadataRetriever r = new MediaMetadataRetriever();
        try {
            r.setDataSource(getContext(), e.uri);
            title = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE);
            artist = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST);
            album = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM);
            albumArtist = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUMARTIST);
            genre = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_GENRE);
            Integer track = leadingInt(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_CD_TRACK_NUMBER));
            Integer disc = leadingInt(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DISC_NUMBER));
            Integer year = leadingInt(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_YEAR));
            Integer durationMs = leadingInt(r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION));
            if (track != null) m.put("trackNo", track);
            if (disc != null) m.put("discNo", disc);
            if (year != null && year > 0) m.put("year", year);
            if (durationMs != null) m.put("duration", durationMs / 1000.0);
            picture = r.getEmbeddedPicture();
        } catch (Exception ex) {
            Log.w(TAG, "タグを読み取れませんでした: " + e.name, ex);
        } finally {
            try {
                r.release();
            } catch (Exception ignored) {}
        }
        m.put("title", title != null && !title.trim().isEmpty() ? title.trim() : base);
        m.put("artist", artist != null ? artist.trim() : "");
        m.put("album", album != null ? album.trim() : "");
        m.put("albumArtist", albumArtist != null ? albumArtist.trim() : "");
        if (genre != null) m.put("genre", genre.trim());
        m.put("hasCover", picture != null && saveCover(id, picture));
        return m;
    }

    private static Integer leadingInt(String s) {
        if (s == null) return null;
        StringBuilder sb = new StringBuilder();
        for (char ch : s.trim().toCharArray()) {
            if (Character.isDigit(ch)) sb.append(ch);
            else break;
        }
        if (sb.length() == 0) return null;
        try {
            return Integer.parseInt(sb.toString());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    /** カバー画像を最大 400px の JPEG にして保存 */
    private boolean saveCover(String id, byte[] data) {
        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(data, 0, data.length, bounds);
            int sample = 1;
            while (Math.max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= 400) sample *= 2;
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inSampleSize = sample;
            Bitmap bmp = BitmapFactory.decodeByteArray(data, 0, data.length, opts);
            if (bmp == null) return false;
            float scale = Math.min(1f, 400f / Math.max(bmp.getWidth(), bmp.getHeight()));
            if (scale < 1f) {
                Bitmap scaled = Bitmap.createScaledBitmap(bmp, Math.round(bmp.getWidth() * scale), Math.round(bmp.getHeight() * scale), true);
                if (scaled != bmp) bmp.recycle();
                bmp = scaled;
            }
            try (FileOutputStream out = new FileOutputStream(store().coverFile(id))) {
                bmp.compress(Bitmap.CompressFormat.JPEG, 85, out);
            }
            bmp.recycle();
            return true;
        } catch (Exception e) {
            Log.w(TAG, "カバー画像を保存できませんでした", e);
            return false;
        }
    }
}
