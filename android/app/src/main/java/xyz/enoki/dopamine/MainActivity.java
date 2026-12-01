package xyz.enoki.dopamine;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // アプリ内の自作プラグインは super.onCreate より前に登録する
        registerPlugin(DopaminePlayerPlugin.class);
        registerPlugin(LocalLibraryPlugin.class);
        registerPlugin(SystemPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
