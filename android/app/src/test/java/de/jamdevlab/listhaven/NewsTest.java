package de.jamdevlab.listhaven;

import static org.junit.Assert.assertEquals;
import static org.robolectric.Shadows.shadowOf;

import android.app.Application;
import android.app.Notification;
import android.app.NotificationManager;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class NewsTest {

    @Test
    public void showsOpensTheListAndGoesWhenTheAppOpens() throws Exception {
        Application context = RuntimeEnvironment.getApplication();
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        News.show(context, "[{\"id\":7,\"listId\":\"home\",\"title\":\"Home\",\"body\":\"Anna added: Milk\"}]");
        Notification shown = shadowOf(manager).getNotification(News.TAG, 7);
        assertEquals("Anna added: Milk", shown.extras.getCharSequence(Notification.EXTRA_TEXT).toString());
        assertEquals("https://localhost/#/list/home", shadowOf(shown.contentIntent).getSavedIntent().getDataString());
        News.clear(context);
        assertEquals(0, manager.getActiveNotifications().length);
    }
}
