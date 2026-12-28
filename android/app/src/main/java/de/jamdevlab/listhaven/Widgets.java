package de.jamdevlab.listhaven;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Bundle;
import android.util.AtomicFile;
import android.util.Log;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.Map;

/**
 * What the widgets show and what was ticked in them. The data is a copy the web app leaves here
 * (frontend/src/native/widget.ts); a tick waits in a queue until a page of the app has put it into the database.
 */
final class Widgets {

    /** The source of a widget that shows what is due instead of a list. */
    static final String TODAY = "today";
    static final String EXTRA_SOURCE = "source";

    private static final int SMALL_HEIGHT = 110; // dp; below this there is no room for rows
    private static final int WIDE_BUTTON = 130; // dp; from here the button for a new task carries its label

    private Widgets() {}

    // Data

    private static AtomicFile file(Context context) {
        return new AtomicFile(new File(context.getFilesDir(), "widgets.json"));
    }

    static void save(Context context, String data) {
        AtomicFile file = file(context);
        FileOutputStream out = null;
        try {
            out = file.startWrite();
            out.write(data.getBytes(StandardCharsets.UTF_8));
            file.finishWrite(out);
        } catch (IOException e) {
            file.failWrite(out);
            Log.w("ListHaven", "widgets", e);
        }
        refresh(context);
    }

    /** `null` until the app was opened once. */
    static JSONObject data(Context context) {
        try {
            return new JSONObject(new String(file(context).readFully(), StandardCharsets.UTF_8));
        } catch (FileNotFoundException e) {
            return null;
        } catch (IOException | JSONException e) {
            Log.w("ListHaven", "widgets", e);
            return null;
        }
    }

    static JSONObject list(JSONObject data, String id) {
        JSONArray lists = data == null ? null : data.optJSONArray("lists");
        for (int i = 0; lists != null && i < lists.length(); i++) {
            JSONObject list = lists.optJSONObject(i);
            if (list != null && list.optString("id").equals(id)) return list;
        }
        return null;
    }

    static String today() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(new Date());
    }

    /** Texts in the language chosen in the app. */
    static Context localized(Context context, JSONObject data) {
        String language = data == null ? "" : data.optString("language");
        if (language.isEmpty()) return context;
        Configuration config = new Configuration(context.getResources().getConfiguration());
        config.setLocale(Locale.forLanguageTag(language));
        return context.createConfigurationContext(config);
    }

    // The list each list widget shows, by widget id

    private static SharedPreferences choices(Context context) {
        return context.getSharedPreferences("widgets", Context.MODE_PRIVATE);
    }

    static void choose(Context context, int widget, String listId) {
        choices(context).edit().putString(String.valueOf(widget), listId).apply();
    }

    static void forget(Context context, int[] widgets) {
        SharedPreferences.Editor edit = choices(context).edit();
        for (int widget : widgets) edit.remove(String.valueOf(widget));
        edit.apply();
    }

    // Ticks: task id → "true|2026-12-31" (the new state and the due date the widget showed)

    private static SharedPreferences queue(Context context) {
        return context.getSharedPreferences("widget-toggles", Context.MODE_PRIVATE);
    }

    /** A second tap before the first one was taken over cancels it. */
    static void toggle(Context context, String id, boolean done, String due) {
        SharedPreferences queue = queue(context);
        if (queue.contains(id)) queue.edit().remove(id).apply();
        else queue.edit().putString(id, done + "|" + due).apply();
        refresh(context);
    }

    static boolean isToggled(Context context, String id) {
        return queue(context).contains(id);
    }

    static String toggles(Context context) {
        JSONObject all = new JSONObject();
        try {
            for (Map.Entry<String, ?> entry : queue(context).getAll().entrySet()) {
                String[] parts = String.valueOf(entry.getValue()).split("\\|", -1);
                all.put(entry.getKey(), new JSONObject().put("done", Boolean.parseBoolean(parts[0])).put("due", parts[1]));
            }
        } catch (JSONException e) {
            throw new IllegalStateException(e); // only for numbers JSON cannot hold
        }
        return all.toString();
    }

    static void toggled(Context context, String ids) throws JSONException {
        SharedPreferences.Editor edit = queue(context).edit();
        JSONArray list = new JSONArray(ids);
        for (int i = 0; i < list.length(); i++) edit.remove(list.getString(i));
        edit.apply();
    }

    // Drawing

    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return; // a device without widgets
        for (Class<?> provider : new Class<?>[] { TodayWidget.class, ListWidget.class, AddWidget.class }) {
            for (int id : manager.getAppWidgetIds(new ComponentName(context, provider))) draw(context, manager, id, provider);
        }
    }

    static void draw(Context context, AppWidgetManager manager, int id, Class<?> provider) {
        Bundle size = manager.getAppWidgetOptions(id);
        // The size in portrait: the narrower width and the larger height.
        int width = size.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
        int height = size.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        JSONObject data = data(context);
        Context texts = localized(context, data);
        if (provider == AddWidget.class) {
            manager.updateAppWidget(id, addButton(context, texts, id, width));
            return;
        }
        String source = provider == TodayWidget.class ? TODAY : choices(context).getString(String.valueOf(id), "");
        manager.updateAppWidget(id, rows(context, texts, data, id, source, height > 0 && height < SMALL_HEIGHT));
        manager.notifyAppWidgetViewDataChanged(id, R.id.widget_rows);
    }

    private static RemoteViews addButton(Context context, Context texts, int id, int width) {
        RemoteViews view = new RemoteViews(context.getPackageName(), R.layout.widget_add);
        view.setTextViewText(R.id.widget_add_label, texts.getString(R.string.widget_add));
        view.setViewVisibility(R.id.widget_add_label, width >= WIDE_BUTTON ? View.VISIBLE : View.GONE);
        view.setContentDescription(R.id.widget_add, texts.getString(R.string.widget_add));
        view.setOnClickPendingIntent(R.id.widget_add, add(context, id, ""));
        return view;
    }

    static RemoteViews rows(Context context, Context texts, JSONObject data, int id, String source, boolean small) {
        boolean today = source.equals(TODAY);
        JSONObject list = list(data, source);
        RemoteViews view = new RemoteViews(context.getPackageName(), small ? R.layout.widget_small : R.layout.widget_list);
        String title = today ? texts.getString(R.string.widget_today) : list == null ? context.getString(R.string.app_name) : list.optString("name");
        view.setTextViewText(R.id.widget_title, title);
        view.setContentDescription(R.id.widget_add, texts.getString(R.string.widget_add));
        boolean usable = data != null && (today || list != null);
        view.setViewVisibility(R.id.widget_add, usable ? View.VISIBLE : View.GONE);
        view.setTextViewText(R.id.widget_count, usable ? String.valueOf(WidgetRows.open(context, data, source)) : "");

        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse("https://localhost/#/" + (today ? "today" : "list/" + Uri.encode(source))), context, MainActivity.class);
        if (data == null) open.setData(null);
        else if (!usable) { // the list was deleted or left: a tap picks another one
            open = new Intent(context, WidgetSetupActivity.class).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        }
        PendingIntent opening = PendingIntent.getActivity(context, id, open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        view.setOnClickPendingIntent(R.id.widget_head, opening);
        view.setOnClickPendingIntent(R.id.widget_add, add(context, id, source));
        if (small) return view;

        view.setTextViewText(R.id.widget_empty, texts.getString(data == null ? R.string.widget_open_app : !usable ? R.string.widget_gone : today ? R.string.widget_nothing_due : R.string.widget_empty));
        view.setOnClickPendingIntent(R.id.widget_empty, opening);
        // Android keeps one adapter per intent; extras do not count, the address does.
        Intent adapter = new Intent(context, WidgetRows.class).putExtra(EXTRA_SOURCE, source);
        adapter.setData(Uri.parse("listhaven://widget/" + id + "/" + Uri.encode(source)));
        view.setRemoteAdapter(R.id.widget_rows, adapter);
        view.setEmptyView(R.id.widget_rows, R.id.widget_empty);
        // Mutable: every row fills in which task was tapped, and where.
        int mutable = android.os.Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
        view.setPendingIntentTemplate(R.id.widget_rows, PendingIntent.getActivity(context, id, new Intent(context, WidgetClickActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | mutable));
        return view;
    }

    /** The small window for a new task, the one the share menu opens too. */
    private static PendingIntent add(Context context, int id, String source) {
        Intent add = new Intent(context, ShareActivity.class).putExtra(EXTRA_SOURCE, source).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        add.setAction("add"); // set apart from other intents to the same window
        return PendingIntent.getActivity(context, id, add, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
