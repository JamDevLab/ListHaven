package de.jamdevlab.listhaven;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.robolectric.Shadows.shadowOf;

import android.app.AlarmManager;
import android.app.Application;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobScheduler;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;

import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.shadows.ShadowNotificationManager;

import java.io.File;
import java.io.FileOutputStream;

@RunWith(RobolectricTestRunner.class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = 35, qualifiers = "xxhdpi")
public class RemindersTest {

    private static final long HOUR = 3_600_000;
    private final long now = System.currentTimeMillis();
    private Application context;
    private ShadowNotificationManager shown;

    @Before
    public void app() {
        context = RuntimeEnvironment.getApplication();
        shown = shadowOf(context.getSystemService(NotificationManager.class));
    }

    private static String reminder(int id, String task, long at) {
        return ("{'id':" + id + ",'taskId':'" + task + "','listId':'home','due':'2026-12-27','title':'Call','body':'Home','at':" + at + ",'done':'Done','move':'Move'}").replace('\'', '"');
    }

    /** Each reminder has two. */
    private int alarms() {
        return shadowOf(context.getSystemService(AlarmManager.class)).getScheduledAlarms().size();
    }

    private void send(PendingIntent intent) {
        new Reminders().onReceive(context, shadowOf(intent).getSavedIntent());
    }

    private Notification ring(String task) throws Exception {
        Reminders.replaceAll(context, "[" + reminder(1, task, now + HOUR) + "]");
        send(shadowOf(context.getSystemService(AlarmManager.class)).getScheduledAlarms().get(0).operation);
        return shown.getNotification(1);
    }

    @Test
    public void aNewPlanReplacesTheOldOne() throws Exception {
        Reminders.replaceAll(context, "[" + reminder(1, "a", now + HOUR) + "," + reminder(2, "b", now + HOUR) + "]");
        assertEquals(4, alarms());
        Reminders.replaceAll(context, "[" + reminder(2, "b", now + 2 * HOUR) + "]");
        assertEquals(2, alarms());
    }

    @Test
    public void ofTheTwoAlarmsOnlyTheFirstRings() throws Exception {
        assertNotNull(ring("a"));
        context.getSystemService(NotificationManager.class).cancelAll();
        send(shadowOf(context.getSystemService(AlarmManager.class)).getScheduledAlarms().get(1).operation);
        assertNull(shown.getNotification(1));
    }

    @Test
    public void aNewPlanRingsWhatIsOverdueOnce() throws Exception {
        long soon = System.currentTimeMillis() + 500;
        Reminders.replaceAll(context, "[" + reminder(1, "a", soon) + "," + reminder(2, "b", soon) + "," + reminder(3, "c", soon) + "]");
        Thread.sleep(550);
        // The alarms are late, and the app plans anew: b is done, c was moved to another past time.
        String plan = "[" + reminder(1, "a", soon) + "," + reminder(3, "c", soon - HOUR) + "]";
        Reminders.replaceAll(context, plan);
        assertNotNull(shown.getNotification(1));
        assertNull(shown.getNotification(2));
        assertNull(shown.getNotification(3));
        context.getSystemService(NotificationManager.class).cancelAll();
        Reminders.replaceAll(context, plan);
        assertNull(shown.getNotification(1));
    }

    @Test
    public void doneTicksWithoutOpeningTheApp() throws Exception {
        Notification notification = ring("a");
        assertEquals(R.drawable.ic_notification, notification.getSmallIcon().getResId());
        send(notification.actions[0].actionIntent);
        send(notification.actions[0].actionIntent); // a double tap
        assertNull(shown.getNotification(1));
        assertEquals("{\"done\":true,\"due\":\"2026-12-27\"}", new JSONObject(Widgets.toggles(context)).getString("a"));
        assertEquals(1, context.getSystemService(JobScheduler.class).getAllPendingJobs().size());
        assertNull(shadowOf(context).getNextStartedActivity());
        assertNull(ring("a")); // until the tick is in the database
    }

    @Test
    public void tapAndMoveOpenTheTask() throws Exception {
        Notification notification = ring("a");
        assertEquals("https://localhost/#/list/home/task/a", shadowOf(notification.contentIntent).getSavedIntent().getDataString());
        assertEquals("https://localhost/#/list/home/task/a/postpone", shadowOf(notification.actions[1].actionIntent).getSavedIntent().getDataString());
    }

    @Test
    public void afterARestartTheLastMissedRingIsMadeUpFor() throws Exception {
        long soon = System.currentTimeMillis() + 500;
        Reminders.replaceAll(context, "[" + reminder(1, "a", soon - 100) + "," + reminder(2, "a", soon) + "," + reminder(3, "a", soon + 24 * HOUR) + "]");
        Thread.sleep(550); // switched off meanwhile
        new Reminders().onReceive(context, new Intent(Intent.ACTION_BOOT_COMPLETED));
        assertNull(shown.getNotification(1));
        assertNotNull(shown.getNotification(2));
        assertNull(shown.getNotification(3));
    }

    /** Writes the icon to build/ to look at it. */
    @Test
    public void icon() throws Exception {
        Bitmap picture = Bitmap.createBitmap(480, 260, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(picture);
        canvas.drawColor(0xFF4A63C8);
        int x = 10;
        for (int size : new int[] { 240, 96, 48, 24 }) {
            Drawable icon = context.getDrawable(R.drawable.ic_notification);
            icon.setBounds(x, 10, x + size, 10 + size);
            icon.draw(canvas);
            x += size + 15;
        }
        try (FileOutputStream out = new FileOutputStream(new File("build/notification-icon.png"))) {
            picture.compress(Bitmap.CompressFormat.PNG, 100, out);
        }
    }
}
