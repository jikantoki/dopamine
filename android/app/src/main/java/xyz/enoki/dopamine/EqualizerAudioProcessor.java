package xyz.enoki.dopamine;

import androidx.annotation.NonNull;
import androidx.media3.common.C;
import androidx.media3.common.audio.AudioProcessor;
import androidx.media3.common.audio.BaseAudioProcessor;
import androidx.media3.common.util.UnstableApi;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/**
 * 10 バンドのイコライザ（ExoPlayer の音声処理として PCM に直接かける）
 *
 * Web 版（Web Audio API の BiquadFilterNode）と同じ RBJ Audio EQ Cookbook の式を使う。
 * - 最低域はローシェルフ、最高域はハイシェルフ、それ以外はピーキング（Q = 1.41）
 * - 端末のイコライザ機能（AudioEffect）に頼らないので、どの端末でも同じ帯域・同じ効き方になる
 * - 16bit 整数と float の PCM に対応（それ以外の形式はそのまま通す）
 */
@UnstableApi
final class EqualizerAudioProcessor extends BaseAudioProcessor {

    private static final double Q = 1.41;

    private int sampleRate;
    private int channels;
    private int encoding;

    /** 係数を計算したときの設定 */
    private EqualizerConfig.Values applied;
    private boolean active;
    private double preampGain = 1.0;
    /** [バンド][b0, b1, b2, a1, a2]（a0 で正規化済み） */
    private final double[][] coeffs = new double[EqualizerConfig.BANDS][5];
    /** [バンド][チャンネル][z1, z2]（転置直接型 II） */
    private double[][][] state = new double[EqualizerConfig.BANDS][0][2];

    @NonNull
    @Override
    protected AudioFormat onConfigure(@NonNull AudioFormat inputAudioFormat) throws UnhandledAudioFormatException {
        if (inputAudioFormat.encoding != C.ENCODING_PCM_16BIT && inputAudioFormat.encoding != C.ENCODING_PCM_FLOAT) {
            // 対応していない形式はこの処理を使わない（そのまま再生される）
            return AudioFormat.NOT_SET;
        }
        sampleRate = inputAudioFormat.sampleRate;
        channels = inputAudioFormat.channelCount;
        encoding = inputAudioFormat.encoding;
        state = new double[EqualizerConfig.BANDS][channels][2];
        applied = null;
        return inputAudioFormat;
    }

    @Override
    public void queueInput(@NonNull ByteBuffer inputBuffer) {
        int remaining = inputBuffer.remaining();
        if (remaining == 0) return;
        updateCoefficientsIfNeeded();
        ByteBuffer out = replaceOutputBuffer(remaining);
        if (!active) {
            out.put(inputBuffer);
            out.flip();
            return;
        }
        inputBuffer.order(ByteOrder.nativeOrder());
        if (encoding == C.ENCODING_PCM_16BIT) {
            int frames = remaining / (2 * channels);
            for (int f = 0; f < frames; f++) {
                for (int ch = 0; ch < channels; ch++) {
                    double x = inputBuffer.getShort() / 32768.0;
                    double y = process(x, ch);
                    if (y > 1.0) y = 1.0;
                    else if (y < -1.0) y = -1.0;
                    out.putShort((short) Math.round(y * 32767.0));
                }
            }
        } else {
            int frames = remaining / (4 * channels);
            for (int f = 0; f < frames; f++) {
                for (int ch = 0; ch < channels; ch++) {
                    double y = process(inputBuffer.getFloat(), ch);
                    if (y > 1.0) y = 1.0;
                    else if (y < -1.0) y = -1.0;
                    out.putFloat((float) y);
                }
            }
        }
        // 端数（フレームの途中）は来ない想定だが、念のため読み捨てる
        inputBuffer.position(inputBuffer.limit());
        out.flip();
    }

    private double process(double x, int ch) {
        double v = x * preampGain;
        for (int b = 0; b < EqualizerConfig.BANDS; b++) {
            double[] c = coeffs[b];
            double[] z = state[b][ch];
            double y = c[0] * v + z[0];
            z[0] = c[1] * v - c[3] * y + z[1];
            z[1] = c[2] * v - c[4] * y;
            v = y;
        }
        return v;
    }

    /** 設定が変わっていたら係数を作り直す（フィルタの状態は残すので、つなぎ目で音が途切れない） */
    private void updateCoefficientsIfNeeded() {
        EqualizerConfig.Values v = EqualizerConfig.get();
        if (v == applied) return;
        applied = v;
        boolean wasActive = active;
        active = v.active();
        if (!active) return;
        if (!wasActive) clearState();
        preampGain = Math.pow(10.0, v.preamp / 20.0);
        for (int b = 0; b < EqualizerConfig.BANDS; b++) {
            computeCoefficients(b, EqualizerConfig.FREQUENCIES[b], v.gains[b]);
        }
    }

    private void computeCoefficients(int band, double freq, double gainDb) {
        double[] c = coeffs[band];
        // ナイキスト周波数に近い帯域（サンプリング周波数が低い音源）は使わない
        if (gainDb == 0.0 || freq >= sampleRate * 0.45) {
            c[0] = 1;
            c[1] = 0;
            c[2] = 0;
            c[3] = 0;
            c[4] = 0;
            return;
        }
        double a = Math.pow(10.0, gainDb / 40.0);
        double w0 = 2.0 * Math.PI * freq / sampleRate;
        double cos = Math.cos(w0);
        double sin = Math.sin(w0);
        double b0, b1, b2, a0, a1, a2;
        if (band == 0 || band == EqualizerConfig.BANDS - 1) {
            double alpha = sin / 2.0 * Math.sqrt(2.0);
            double k = 2.0 * Math.sqrt(a) * alpha;
            if (band == 0) {
                b0 = a * (a + 1 - (a - 1) * cos + k);
                b1 = 2 * a * (a - 1 - (a + 1) * cos);
                b2 = a * (a + 1 - (a - 1) * cos - k);
                a0 = a + 1 + (a - 1) * cos + k;
                a1 = -2 * (a - 1 + (a + 1) * cos);
                a2 = a + 1 + (a - 1) * cos - k;
            } else {
                b0 = a * (a + 1 + (a - 1) * cos + k);
                b1 = -2 * a * (a - 1 + (a + 1) * cos);
                b2 = a * (a + 1 + (a - 1) * cos - k);
                a0 = a + 1 - (a - 1) * cos + k;
                a1 = 2 * (a - 1 - (a + 1) * cos);
                a2 = a + 1 - (a - 1) * cos - k;
            }
        } else {
            double alpha = sin / (2.0 * Q);
            b0 = 1 + alpha * a;
            b1 = -2 * cos;
            b2 = 1 - alpha * a;
            a0 = 1 + alpha / a;
            a1 = -2 * cos;
            a2 = 1 - alpha / a;
        }
        c[0] = b0 / a0;
        c[1] = b1 / a0;
        c[2] = b2 / a0;
        c[3] = a1 / a0;
        c[4] = a2 / a0;
    }

    private void clearState() {
        for (double[][] band : state) for (double[] z : band) {
            z[0] = 0;
            z[1] = 0;
        }
    }

    @Override
    protected void onFlush() {
        // シークなどで音が飛んだときは、前の音の残りを消す
        clearState();
    }

    @Override
    protected void onReset() {
        applied = null;
        active = false;
        state = new double[EqualizerConfig.BANDS][0][2];
    }

    /** {@link AudioProcessor} として ExoPlayer に渡す用 */
    static AudioProcessor[] asArray(EqualizerAudioProcessor p) {
        return new AudioProcessor[] { p };
    }
}
