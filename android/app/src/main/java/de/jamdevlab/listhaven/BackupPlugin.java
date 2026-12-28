package de.jamdevlab.listhaven;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Saves backups where the user wants them, through Android's file picker, so the app needs no storage permission.
 * The interface is described in frontend/src/backup/device.ts.
 */
@CapacitorPlugin(name = "Backup")
public class BackupPlugin extends Plugin {

    private static final String JSON = "application/json";
    private static final String FOLDER = "folder";
    private static final String LAST = "last";
    private static final int READ_WRITE = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences("backup", Context.MODE_PRIVATE);
    }

    private Uri folder() {
        String saved = prefs().getString(FOLDER, null);
        return saved == null ? null : Uri.parse(saved);
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(statusOf(folder()));
    }

    private JSObject statusOf(Uri tree) {
        JSObject status = new JSObject();
        if (tree != null) {
            status.put("folder", nameOf(tree));
            if (prefs().contains(LAST)) status.put("last", prefs().getLong(LAST, 0));
        }
        return status;
    }

    @PluginMethod
    public void chooseFolder(PluginCall call) {
        open(call, new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), "folderChosen");
    }

    @ActivityCallback
    private void folderChosen(PluginCall call, ActivityResult result) {
        Uri tree = pickedUri(result);
        Uri old = folder();
        if (tree != null) {
            try {
                // Without this the access ends when the phone restarts.
                getContext().getContentResolver().takePersistableUriPermission(tree, READ_WRITE);
            } catch (SecurityException e) {
                if (call != null) call.reject("This folder cannot be used", e);
                return;
            }
            if (!tree.equals(old)) {
                release(old);
                prefs().edit().putString(FOLDER, tree.toString()).remove(LAST).apply();
            }
        }
        if (call != null) call.resolve(statusOf(folder()));
    }

    @PluginMethod
    public void forgetFolder(PluginCall call) {
        release(folder());
        prefs().edit().clear().apply();
        call.resolve();
    }

    @PluginMethod
    public void writeDaily(PluginCall call) {
        Uri tree = folder();
        String name = call.getString("name");
        String data = call.getString("data");
        int keep = call.getInt("keep", 7);
        if (tree == null || name == null || data == null) {
            call.reject("No folder, name or data");
            return;
        }
        try {
            ContentResolver resolver = getContext().getContentResolver();
            Map<String, String> files = filesIn(tree);
            String existing = files.get(name);
            Uri file = existing != null
                ? DocumentsContract.buildDocumentUriUsingTree(tree, existing)
                : DocumentsContract.createDocument(resolver, rootOf(tree), JSON, name);
            write(file, data);
            prefs().edit().putLong(LAST, System.currentTimeMillis()).apply();
            files.put(name, null);
            for (String old : outdated(files.keySet(), keep)) {
                DocumentsContract.deleteDocument(resolver, DocumentsContract.buildDocumentUriUsingTree(tree, files.get(old)));
            }
            call.resolve();
        } catch (IOException | RuntimeException e) { // providers throw both, e.g. SecurityException for a removed folder
            call.reject(message(e), e);
        }
    }

    /**
     * The file is picked first and written in a second call: Android saves the open call's data while the
     * picker is in front, and a large backup there would crash the app.
     */
    @PluginMethod
    public void createFile(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(JSON)
            .putExtra(Intent.EXTRA_TITLE, call.getString("name"));
        open(call, intent, "fileCreated");
    }

    @ActivityCallback
    private void fileCreated(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri file = pickedUri(result);
        JSObject answer = new JSObject();
        if (file != null) answer.put("uri", file.toString());
        call.resolve(answer);
    }

    @PluginMethod
    public void writeFile(PluginCall call) {
        String uri = call.getString("uri");
        String data = call.getString("data");
        if (uri == null || data == null) {
            call.reject("No file or data");
            return;
        }
        try {
            write(Uri.parse(uri), data);
            call.resolve();
        } catch (IOException | RuntimeException e) {
            call.reject(message(e), e);
        }
    }

    /** Daily files (listhaven-YYYY-MM-DD.json) beyond the newest `keep`; other files are never touched. */
    static List<String> outdated(Collection<String> names, int keep) {
        List<String> daily = new ArrayList<>();
        for (String name : names) {
            if (name != null && name.matches("listhaven-\\d{4}-\\d{2}-\\d{2}\\.json")) daily.add(name);
        }
        Collections.sort(daily, Collections.reverseOrder());
        return daily.subList(Math.min(keep, daily.size()), daily.size());
    }

    private void open(PluginCall call, Intent intent, String callback) {
        try {
            startActivityForResult(call, intent, callback);
        } catch (ActivityNotFoundException e) {
            call.reject("This device has no file picker", e);
        }
    }

    private static Uri pickedUri(ActivityResult result) {
        Intent data = result.getResultCode() == Activity.RESULT_OK ? result.getData() : null;
        return data == null ? null : data.getData();
    }

    private void release(Uri tree) {
        if (tree == null) return;
        try {
            getContext().getContentResolver().releasePersistableUriPermission(tree, READ_WRITE);
        } catch (SecurityException e) {
            // Already gone, which is what we want.
        }
    }

    private static Uri rootOf(Uri tree) {
        return DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
    }

    private String nameOf(Uri tree) {
        String[] columns = { Document.COLUMN_DISPLAY_NAME };
        try (Cursor cursor = getContext().getContentResolver().query(rootOf(tree), columns, null, null, null)) {
            if (cursor != null && cursor.moveToFirst() && cursor.getString(0) != null) return cursor.getString(0);
        } catch (RuntimeException e) {
            // The folder is gone; the next backup reports it.
        }
        return String.valueOf(tree.getLastPathSegment());
    }

    /** Document ids of the files in the folder by name. */
    private Map<String, String> filesIn(Uri tree) throws IOException {
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        String[] columns = { Document.COLUMN_DISPLAY_NAME, Document.COLUMN_DOCUMENT_ID };
        Map<String, String> files = new HashMap<>();
        try (Cursor cursor = getContext().getContentResolver().query(children, columns, null, null, null)) {
            if (cursor == null) throw new IOException("The folder cannot be read");
            while (cursor.moveToNext()) files.put(cursor.getString(0), cursor.getString(1));
        }
        return files;
    }

    private void write(Uri file, String data) throws IOException {
        // "wt" cuts the old content off; plain "w" may leave its end behind a shorter backup.
        try (OutputStream out = file == null ? null : getContext().getContentResolver().openOutputStream(file, "wt")) {
            if (out == null) throw new IOException("The file cannot be written");
            out.write(data.getBytes(StandardCharsets.UTF_8));
        }
    }

    private static String message(Exception e) {
        return e.getMessage() == null ? e.toString() : e.getMessage();
    }
}
