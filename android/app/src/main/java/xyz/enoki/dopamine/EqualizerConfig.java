package xyz.enoki.dopamine;

import android.content.Context;
import android.content.SharedPreferences;

/**
 * イコライザの設定（10 バンド・dB）
 *
 * アプリ画面（プラグイン）から変更され、再生スレッドの {@link EqualizerAudioProcessor} が読む。
 * Android Auto などアプリ画面が無いときにも効くように SharedPreferences に保存する。
 */
final class EqualizerConfig {

    static final int[] FREQUENCIES = { 31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000 };
    static final int BANDS = FREQUENCIES.length;
    static final float MIN_DB = -12f;
    static final float MAX_DB = 12f;

    private static final String PREFS = "dopamine_equalizer";

    /** 設定一式（差し替えで更新するので、読む側はロック不要） */
    static final class Values {

        final boolean enabled;
        final float preamp;
        final float[] gains;

        Values(boolean enabled, float preamp, float[] gains) {
            this.enabled = enabled;
            this.preamp = clamp(preamp);
            this.gains = new float[BANDS];
            for (int i = 0; i < BANDS; i++) this.gains[i] = i < gains.length ? clamp(gains[i]) : 0f;
        }

        /** 実際に音を変えるか（オフ、またはすべて 0 なら素通し） */
        boolean active() {
            if (!enabled) return false;
            if (preamp != 0f) return true;
            for (float g : gains) if (g != 0f) return true;
            return false;
        }
    }

    private static volatile Values values = new Values(false, 0f, new float[BANDS]);
    private static boolean loaded;

    private EqualizerConfig() {}

    static Values get() {
        return values;
    }

    static synchronized void load(Context context) {
        if (loaded) return;
        loaded = true;
        SharedPreferences p = prefs(context);
        float[] gains = new float[BANDS];
        String[] parts = p.getString("gains", "").split(",");
        for (int i = 0; i < BANDS && i < parts.length; i++) {
            try {
                gains[i] = Float.parseFloat(parts[i]);
            } catch (NumberFormatException ignored) {}
        }
        values = new Values(p.getBoolean("enabled", false), p.getFloat("preamp", 0f), gains);
    }

    static synchronized void set(Context context, boolean enabled, float preamp, float[] gains) {
        loaded = true;
        Values v = new Values(enabled, preamp, gains);
        values = v;
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < BANDS; i++) {
            if (i > 0) sb.append(',');
            sb.append(v.gains[i]);
        }
        prefs(context).edit().putBoolean("enabled", v.enabled).putFloat("preamp", v.preamp).putString("gains", sb.toString()).apply();
    }

    private static float clamp(float v) {
        if (Float.isNaN(v)) return 0f;
        return Math.max(MIN_DB, Math.min(MAX_DB, v));
    }

    private static SharedPreferences prefs(Context context) {
        return context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
