package xyz.enoki.dopamine;

import android.content.Context;
import android.util.Log;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.text.Collator;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Android 版のローカルライブラリ（取り込んだ曲のメタデータ）
 *
 * 曲ファイル自体はコピーせず、Storage Access Framework の content:// URI を保持する。
 * アプリ画面（WebView）と再生サービス（Android Auto）の両方から同じデータを参照する。
 */
public final class LibraryStore {

    private static final String TAG = "DopamineLibrary";
    private static final String FILE_NAME = "library.json";
    private static LibraryStore instance;

    private final File file;
    private final File coversDir;
    /** id → 曲（JSON） */
    private final LinkedHashMap<String, JSONObject> tracks = new LinkedHashMap<>();
    private boolean loaded;

    private LibraryStore(Context context) {
        Context app = context.getApplicationContext();
        file = new File(app.getFilesDir(), FILE_NAME);
        coversDir = new File(app.getFilesDir(), "covers");
        if (!coversDir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            coversDir.mkdirs();
        }
    }

    public static synchronized LibraryStore get(Context context) {
        if (instance == null) {
            instance = new LibraryStore(context);
        }
        return instance;
    }

    public File getCoversDir() {
        return coversDir;
    }

    public File coverFile(String id) {
        return new File(coversDir, id + ".jpg");
    }

    // ================= 読み書き =================

    private synchronized void ensureLoaded() {
        if (loaded) {
            return;
        }
        loaded = true;
        if (!file.exists()) {
            return;
        }
        try (FileInputStream in = new FileInputStream(file)) {
            byte[] buf = new byte[(int) file.length()];
            int off = 0;
            while (off < buf.length) {
                int n = in.read(buf, off, buf.length - off);
                if (n < 0) break;
                off += n;
            }
            JSONArray arr = new JSONArray(new String(buf, 0, off, StandardCharsets.UTF_8));
            for (int i = 0; i < arr.length(); i++) {
                JSONObject t = arr.getJSONObject(i);
                tracks.put(t.getString("id"), t);
            }
        } catch (Exception e) {
            Log.e(TAG, "ライブラリを読み込めませんでした", e);
        }
    }

    private synchronized void save() {
        JSONArray arr = new JSONArray();
        for (JSONObject t : tracks.values()) {
            arr.put(t);
        }
        File tmp = new File(file.getParentFile(), FILE_NAME + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(arr.toString().getBytes(StandardCharsets.UTF_8));
            out.getFD().sync();
        } catch (Exception e) {
            Log.e(TAG, "ライブラリを保存できませんでした", e);
            return;
        }
        if (!tmp.renameTo(file)) {
            Log.e(TAG, "ライブラリファイルの置き換えに失敗しました");
        }
    }

    // ================= 参照 =================

    public synchronized List<JSONObject> all() {
        ensureLoaded();
        return new ArrayList<>(tracks.values());
    }

    public synchronized JSONObject find(String id) {
        ensureLoaded();
        return tracks.get(id);
    }

    public synchronized Set<String> knownUris() {
        ensureLoaded();
        Set<String> set = new HashSet<>();
        for (JSONObject t : tracks.values()) {
            set.add(t.optString("uri"));
        }
        return set;
    }

    /** フォルダ名 → 曲数（名前順） */
    public synchronized Map<String, Integer> folders() {
        ensureLoaded();
        TreeMap<String, Integer> map = new TreeMap<>(collator());
        for (JSONObject t : tracks.values()) {
            String f = t.optString("folder");
            Integer n = map.get(f);
            map.put(f, n == null ? 1 : n + 1);
        }
        return map;
    }

    /** フォルダ内の曲（アルバム → ディスク → トラック番号 → ファイル名順） */
    public synchronized List<JSONObject> inFolder(String folder) {
        ensureLoaded();
        List<JSONObject> list = new ArrayList<>();
        for (JSONObject t : tracks.values()) {
            if (folder == null || folder.equals(t.optString("folder"))) {
                list.add(t);
            }
        }
        sort(list);
        return list;
    }

    public static void sort(List<JSONObject> list) {
        Collator c = collator();
        Collections.sort(list, (a, b) -> {
            int r = c.compare(a.optString("album"), b.optString("album"));
            if (r != 0) return r;
            r = Integer.compare(a.optInt("discNo", 0), b.optInt("discNo", 0));
            if (r != 0) return r;
            r = Integer.compare(a.optInt("trackNo", 0), b.optInt("trackNo", 0));
            if (r != 0) return r;
            return c.compare(a.optString("fileName"), b.optString("fileName"));
        });
    }

    private static Collator collator() {
        Collator c = Collator.getInstance(Locale.JAPANESE);
        c.setStrength(Collator.SECONDARY);
        return c;
    }

    /** タイトル・アーティスト・アルバム・ファイル名の部分一致（スペース区切り AND） */
    public synchronized List<JSONObject> search(String query, int limit) {
        ensureLoaded();
        List<JSONObject> result = new ArrayList<>();
        String[] words = normalize(query).split("\\s+");
        for (JSONObject t : tracks.values()) {
            String hay = normalize(
                t.optString("title") + "\n" + t.optString("artist") + "\n" + t.optString("album") + "\n" + t.optString("fileName")
            );
            boolean ok = true;
            for (String w : words) {
                if (!w.isEmpty() && !hay.contains(w)) {
                    ok = false;
                    break;
                }
            }
            if (ok) {
                result.add(t);
                if (result.size() >= limit) break;
            }
        }
        return result;
    }

    /** 全角/半角・大文字/小文字・カタカナ/ひらがなを同一視 */
    public static String normalize(String s) {
        String n = java.text.Normalizer.normalize(s == null ? "" : s, java.text.Normalizer.Form.NFKC).toLowerCase(Locale.ROOT);
        StringBuilder sb = new StringBuilder(n.length());
        for (int i = 0; i < n.length(); i++) {
            char ch = n.charAt(i);
            if (ch >= 'ァ' && ch <= 'ヶ') {
                ch = (char) (ch - 0x60);
            }
            sb.append(ch);
        }
        return sb.toString();
    }

    // ================= 更新 =================

    public synchronized void addAll(Collection<JSONObject> list) {
        ensureLoaded();
        for (JSONObject t : list) {
            tracks.put(t.optString("id"), t);
        }
        save();
    }

    /** folder / duration など一部の項目だけ更新 */
    public synchronized void update(JSONArray patches) {
        ensureLoaded();
        for (int i = 0; i < patches.length(); i++) {
            JSONObject p = patches.optJSONObject(i);
            if (p == null) continue;
            JSONObject t = tracks.get(p.optString("id"));
            if (t == null) continue;
            try {
                if (p.has("folder")) t.put("folder", p.getString("folder"));
                if (p.has("duration")) t.put("duration", p.getDouble("duration"));
            } catch (Exception e) {
                Log.w(TAG, "更新に失敗しました", e);
            }
        }
        save();
    }

    public synchronized void remove(Collection<String> ids) {
        ensureLoaded();
        for (String id : ids) {
            tracks.remove(id);
            //noinspection ResultOfMethodCallIgnored
            coverFile(id).delete();
        }
        save();
    }

    public synchronized void clear() {
        ensureLoaded();
        for (String id : new ArrayList<>(tracks.keySet())) {
            //noinspection ResultOfMethodCallIgnored
            coverFile(id).delete();
        }
        tracks.clear();
        save();
    }
}
