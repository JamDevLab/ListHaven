package de.jamdevlab.listhaven;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.util.Log;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.HashMap;
import java.util.Map;

/**
 * Rings the reminders the web app planned (frontend/src/app/notifications.ts). The notification plugin can only open the
 * app when a button is tapped; here "Done" is taken over in the background, the way a tick in a widget is.
 */
public class Reminders extends BroadcastReceiver {

    static final String RING = "de.jamdevlab.listhaven.RING";
    static final String RING_IDLE = "de.jamdevlab.listhaven.RING_IDLE";
    static final String DONE = "de.jamdevlab.listhaven.DONE";
    private static final String EXTRA_REMINDER = "reminder";
    private static final String CHANNEL = "default"; // the plugin's; what the user set for it stays

    private static final long WINDOW_MS = 10 * 60 * 1000; // the shortest Android 12+ allows without the permission for exact alarms

    /** What has not rung yet, by notification id. */
    private static SharedPreferences planned(Context context) {
        return context.getSharedPreferences("reminders", Context.MODE_PRIVATE);
    }

    static synchronized void replaceAll(Context context, String json) throws JSONException {
        JSONArray reminders = new JSONArray(json);
        Map<String, ?> before = planned(context).getAll();
        SharedPreferences.Editor edit = planned(context).edit().clear();
        for (String id : before.keySet()) {
            alarms(context).cancel(broadcast(context, RING, Integer.parseInt(id), null));
            alarms(context).cancel(broadcast(context, RING_IDLE, Integer.parseInt(id), null));
        }
        if (NotificationManagerCompat.from(context).areNotificationsEnabled()) {
            for (int i = 0; i < reminders.length(); i++) {
                JSONObject reminder = reminders.getJSONObject(i);
                String id = reminder.getString("id");
                if (reminder.getLong("at") > System.currentTimeMillis()) {
                    edit.putString(id, reminder.toString());
                    setAlarm(context, reminder);
                } else if (before.containsKey(id) && new JSONObject((String) before.get(id)).getLong("at") == reminder.getLong("at")) {
                    show(context, reminder); // due, but its late alarm was cancelled above
                }
            }
        }
        edit.apply();
    }

    /** Alarms can be gone after a restart or an update of the app. Of what a task missed meanwhile, only the last ring is made up for. */
    private static synchronized void restore(Context context) throws JSONException {
        Map<String, JSONObject> missed = new HashMap<>();
        SharedPreferences.Editor edit = planned(context).edit();
        for (Object json : planned(context).getAll().values()) {
            JSONObject reminder = new JSONObject((String) json);
            if (reminder.getLong("at") > System.currentTimeMillis()) {
                setAlarm(context, reminder);
                continue;
            }
            edit.remove(reminder.getString("id"));
            JSONObject other = missed.get(reminder.getString("taskId"));
            if (other == null || other.getLong("at") < reminder.getLong("at")) missed.put(reminder.getString("taskId"), reminder);
        }
        edit.apply();
        for (JSONObject reminder : missed.values()) show(context, reminder);
    }

    /**
     * Two inexact alarms, and the first to arrive rings: one at most ten minutes late, which waits while the phone sleeps
     * (Doze), and one that wakes a sleeping phone, but can come up to an hour late.
     */
    private static void setAlarm(Context context, JSONObject reminder) throws JSONException {
        int id = reminder.getInt("id");
        long at = reminder.getLong("at");
        alarms(context).setWindow(AlarmManager.RTC_WAKEUP, at, WINDOW_MS, broadcast(context, RING, id, reminder));
        alarms(context).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, broadcast(context, RING_IDLE, id, reminder));
    }

    private static synchronized void ring(Context context, JSONObject reminder) throws JSONException {
        String id = reminder.getString("id");
        if (!planned(context).contains(id)) return; // the other alarm was first
        planned(context).edit().remove(id).apply();
        show(context, reminder);
    }

    private static AlarmManager alarms(Context context) {
        return context.getSystemService(AlarmManager.class);
    }

    private static PendingIntent broadcast(Context context, String action, int id, JSONObject reminder) {
        Intent intent = new Intent(action, null, context, Reminders.class).putExtra(EXTRA_REMINDER, String.valueOf(reminder));
        return PendingIntent.getBroadcast(context, id, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent open(Context context, JSONObject reminder, String page) throws JSONException {
        Uri address = Uri.parse("https://localhost/#/list/" + Uri.encode(reminder.getString("listId")) + "/task/" + Uri.encode(reminder.getString("taskId")) + page);
        Intent open = new Intent(Intent.ACTION_VIEW, address, context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void show(Context context, JSONObject reminder) throws JSONException {
        if (Widgets.isToggled(context, reminder.getString("taskId"))) return; // ticked, only not in the database yet
        int id = reminder.getInt("id");
        context.getSystemService(NotificationManager.class).notify(id, new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification)
            .setColor(context.getColor(R.color.widget_accent))
            .setContentTitle(reminder.getString("title"))
            .setContentText(reminder.getString("body"))
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setDefaults(NotificationCompat.DEFAULT_ALL)
            .setAutoCancel(true)
            .setContentIntent(open(context, reminder, ""))
            .addAction(0, reminder.getString("done"), broadcast(context, DONE, id, reminder))
            .addAction(0, reminder.getString("move"), open(context, reminder, "/postpone"))
            .build());
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        try {
            if (Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction()) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) {
                restore(context);
                return;
            }
            JSONObject reminder = new JSONObject(String.valueOf(intent.getStringExtra(EXTRA_REMINDER)));
            if (RING.equals(intent.getAction()) || RING_IDLE.equals(intent.getAction())) {
                ring(context, reminder);
            } else if (DONE.equals(intent.getAction())) {
                context.getSystemService(NotificationManager.class).cancel(reminder.getInt("id"));
                String task = reminder.getString("taskId");
                if (!Widgets.isToggled(context, task)) Widgets.toggle(context, task, true, reminder.getString("due")); // a second toggle would take the tick back
                SyncJob.widgets(context);
            }
        } catch (JSONException e) {
            Log.w("ListHaven", "reminders", e);
        }
    }
}
