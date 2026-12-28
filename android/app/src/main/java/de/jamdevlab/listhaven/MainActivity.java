package de.jamdevlab.listhaven;

import android.os.Bundle;
import android.os.Environment;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;

import androidx.activity.EdgeToEdge;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

import java.io.File;

public class MainActivity extends BridgeActivity {

    /** Read by the background sync, which has nothing to do while the app is on the screen. */
    static boolean visible;

    /** Android ended the page's process while the app was in the background. */
    private boolean pageGone;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BackupPlugin.class);
        registerPlugin(WidgetPlugin.class);
        registerPlugin(PhoneCalendarPlugin.class);
        registerPlugin(NotificationSettingsPlugin.class);
        bridgeBuilder.addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (detail.didCrash()) return false; // the page could crash again and again
                pageGone = true;
                if (visible) recreate();
                return true; // without this Android would end the whole app, often just when it is opened again
            }
        });
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        if (savedInstanceState == null) deleteCameraFiles();
    }

    /** The camera app leaves the full picture, with the place it was taken, in this app's folder; the web app keeps its own small copy. */
    private void deleteCameraFiles() {
        File folder = getExternalFilesDir(Environment.DIRECTORY_PICTURES);
        File[] files = folder == null ? null : folder.listFiles();
        if (files == null) return;
        for (File file : files) file.delete();
    }

    @Override
    public void onStart() {
        super.onStart();
        visible = true;
        if (pageGone) recreate();
        News.clear(this);
    }

    @Override
    public void onStop() {
        super.onStop();
        visible = false;
        SyncJob.keepRunning(this);
    }
}
