package xyz.enoki.dopamine;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.List;
import androidx.annotation.Nullable;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Android Auto など、アプリ画面（WebView）が無い状態でも Subsonic を閲覧・再生するための最小クライアント
 *
 * 保存したサーバーの一覧と使用中のサーバーは、アプリ画面から setSubsonicServers で渡される。
 * 曲ごとにどのサーバーの曲かを持っているので、キューに別サーバーの曲が混ざっていても再生できる。
 */
public final class SubsonicClient {

    private static final String PREFS = "dopamine_subsonic";
    private static final String API_VERSION = "1.16.1";
    private static final String CLIENT = "Dopamine";

    private final String serverId;
    private final String name;
    private final String url;
    private final String username;
    private final String password;
    private final boolean legacyAuth;
    private final int maxBitRate;
    private String salt;
    private String token;

    private SubsonicClient(@Nullable JSONObject cfg) {
        serverId = cfg != null ? cfg.optString("id") : "";
        name = cfg != null ? cfg.optString("name") : "";
        url = cfg != null ? normalizeUrl(cfg.optString("url")) : "";
        username = cfg != null ? cfg.optString("username") : "";
        password = cfg != null ? cfg.optString("password") : "";
        legacyAuth = cfg != null && cfg.optBoolean("legacyAuth");
        maxBitRate = cfg != null ? cfg.optInt("maxBitRate", 0) : 0;
    }

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** サーバー一覧と使用中のサーバーを保存 */
    static void saveServers(Context context, JSONArray servers, String activeId) {
        prefs(context).edit().putString("servers", servers.toString()).putString("activeId", activeId).apply();
    }

    private static JSONArray servers(Context context) {
        try {
            return new JSONArray(prefs(context).getString("servers", "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    @Nullable
    private static JSONObject find(Context context, @Nullable String id) {
        JSONArray arr = servers(context);
        for (int i = 0; i < arr.length(); i++) {
            JSONObject o = arr.optJSONObject(i);
            if (o != null && id != null && id.equals(o.optString("id"))) return o;
        }
        return null;
    }

    /** 使用中のサーバー */
    static SubsonicClient active(Context context) {
        return new SubsonicClient(find(context, prefs(context).getString("activeId", "")));
    }

    /** 曲が属するサーバー（見つからなければ使用中のサーバー） */
    static SubsonicClient forServer(Context context, @Nullable String serverId) {
        JSONObject cfg = serverId == null || serverId.isEmpty() ? null : find(context, serverId);
        return cfg != null ? new SubsonicClient(cfg) : active(context);
    }

    public String getServerId() {
        return serverId;
    }

    public String getName() {
        return name;
    }

    public boolean isConfigured() {
        return !url.isEmpty() && !username.isEmpty() && !password.isEmpty();
    }

    static String normalizeUrl(String url) {
        String u = url == null ? "" : url.trim();
        if (u.isEmpty()) return "";
        if (!u.matches("(?i)^https?://.*")) u = "http://" + u;
        while (u.endsWith("/")) u = u.substring(0, u.length() - 1);
        return u;
    }

    // ================= URL =================

    private synchronized Uri.Builder base(String endpoint) {
        Uri.Builder b = Uri.parse(url + "/rest/" + endpoint + ".view")
            .buildUpon()
            .appendQueryParameter("u", username)
            .appendQueryParameter("v", API_VERSION)
            .appendQueryParameter("c", CLIENT);
        if (legacyAuth) {
            b.appendQueryParameter("p", "enc:" + hex(password.getBytes(StandardCharsets.UTF_8)));
        } else {
            if (token == null) {
                byte[] s = new byte[8];
                new SecureRandom().nextBytes(s);
                salt = hex(s);
                token = md5(password + salt);
            }
            b.appendQueryParameter("t", token).appendQueryParameter("s", salt);
        }
        return b;
    }

    public String streamUrl(String id) {
        Uri.Builder b = base("stream").appendQueryParameter("id", id);
        if (maxBitRate > 0) b.appendQueryParameter("maxBitRate", String.valueOf(maxBitRate));
        return b.build().toString();
    }

    public String coverUrl(String coverId, int size) {
        return base("getCoverArt").appendQueryParameter("id", coverId).appendQueryParameter("size", String.valueOf(size)).build().toString();
    }

    // ================= API =================

    private JSONObject request(String endpoint, String... params) throws Exception {
        if (!isConfigured()) throw new IllegalStateException("Subsonic サーバーが未設定です");
        Uri.Builder b = base(endpoint).appendQueryParameter("f", "json");
        for (int i = 0; i + 1 < params.length; i += 2) {
            b.appendQueryParameter(params[i], params[i + 1]);
        }
        HttpURLConnection conn = (HttpURLConnection) new URL(b.build().toString()).openConnection();
        conn.setConnectTimeout(10000);
        conn.setReadTimeout(20000);
        try (InputStream in = conn.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            JSONObject body = new JSONObject(out.toString("UTF-8")).getJSONObject("subsonic-response");
            if (!"ok".equals(body.optString("status"))) {
                JSONObject err = body.optJSONObject("error");
                throw new IllegalStateException(err != null ? err.optString("message") : "Subsonic エラー");
            }
            return body;
        } finally {
            conn.disconnect();
        }
    }

    /** 単体でも配列でも JSONArray にそろえる */
    private static List<JSONObject> list(JSONObject parent, String key) {
        List<JSONObject> result = new ArrayList<>();
        if (parent == null) return result;
        Object v = parent.opt(key);
        if (v instanceof JSONArray) {
            JSONArray a = (JSONArray) v;
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.optJSONObject(i);
                if (o != null) result.add(o);
            }
        } else if (v instanceof JSONObject) {
            result.add((JSONObject) v);
        }
        return result;
    }

    public List<JSONObject> albumList(String type, int size) throws Exception {
        JSONObject body = request("getAlbumList2", "type", type, "size", String.valueOf(size));
        return list(body.optJSONObject("albumList2"), "album");
    }

    public List<JSONObject> albumSongs(String albumId) throws Exception {
        return list(request("getAlbum", "id", albumId).optJSONObject("album"), "song");
    }

    public List<JSONObject> artists() throws Exception {
        List<JSONObject> result = new ArrayList<>();
        for (JSONObject idx : list(request("getArtists").optJSONObject("artists"), "index")) {
            result.addAll(list(idx, "artist"));
        }
        return result;
    }

    public List<JSONObject> artistAlbums(String artistId) throws Exception {
        return list(request("getArtist", "id", artistId).optJSONObject("artist"), "album");
    }

    public List<JSONObject> randomSongs(int size) throws Exception {
        return list(request("getRandomSongs", "size", String.valueOf(size)).optJSONObject("randomSongs"), "song");
    }

    public List<JSONObject> searchSongs(String query, int count) throws Exception {
        JSONObject body = request("search3", "query", query, "songCount", String.valueOf(count), "albumCount", "0", "artistCount", "0");
        return list(body.optJSONObject("searchResult3"), "song");
    }

    public JSONObject song(String id) throws Exception {
        return request("getSong", "id", id).optJSONObject("song");
    }

    // ================= util =================

    private static String hex(byte[] bytes) {
        StringBuilder sb = new StringBuilder();
        for (byte b : bytes) sb.append(String.format("%02x", b & 0xff));
        return sb.toString();
    }

    private static String md5(String s) {
        try {
            return hex(MessageDigest.getInstance("MD5").digest(s.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }
}
