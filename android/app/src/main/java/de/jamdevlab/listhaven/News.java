package de.jamdevlab.listhaven;

import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.service.notification.StatusBarNotification;

import androidx.core.app.NotificationChannelCompat;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Messages about what other members did in a shared list (frontend/src/app/news.ts). They have a channel of their own, so Android can mute them alone. */
final class News {

    private static final String CHANNEL = "news";
    static final String TAG = "news"; // the web app leaves notifications with it alone

    private News() {}

    static void show(Context context, String json) throws JSONException {
        NotificationManagerCompat.from(context).createNotificationChannel(
            new NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_DEFAULT).setName(context.getString(R.string.news_channel)).build());
        JSONArray messages = new JSONArray(json);
        for (int i = 0; i < messages.length(); i++) {
            JSONObject message = messages.getJSONObject(i);
            Uri address = Uri.parse("https://localhost/#/list/" + Uri.encode(message.getString("listId")));
            Intent open = new Intent(Intent.ACTION_VIEW, address, context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            String body = message.getString("body");
            context.getSystemService(NotificationManager.class).notify(TAG, message.getInt("id"), new NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(R.drawable.ic_notification)
                .setColor(context.getColor(R.color.widget_accent))
                .setContentTitle(message.getString("title"))
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE))
                .build());
        }
    }

    /** Whoever opens the app sees it there. */
    static void clear(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        for (StatusBarNotification shown : manager.getActiveNotifications()) if (TAG.equals(shown.getTag())) manager.cancel(TAG, shown.getId());
    }
}
