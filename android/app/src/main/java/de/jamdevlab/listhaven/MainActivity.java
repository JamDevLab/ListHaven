package de.jamdevlab.listhaven;

import android.os.Bundle;
import android.os.Environment;

import com.getcapacitor.BridgeActivity;

import java.io.File;

public class MainActivity extends BridgeActivity {

    /** Read by the background sync, which has nothing to do while the app is on the screen. */
    static boolean visible;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BackupPlugin.class);
        registerPlugin(WidgetPlugin.class);
        registerPlugin(PhoneCalendarPlugin.class);
        registerPlugin(NotificationSettingsPlugin.class);
        super.onCreate(savedInstanceState);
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
        News.clear(this);
    }

    @Override
    public void onStop() {
        super.onStop();
        visible = false;
        SyncJob.keepRunning(this);
    }
}
