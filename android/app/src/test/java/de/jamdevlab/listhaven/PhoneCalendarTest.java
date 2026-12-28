package de.jamdevlab.listhaven;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.robolectric.Shadows.shadowOf;

import android.Manifest;
import android.app.Application;
import android.content.ContentProvider;
import android.content.ContentUris;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.net.Uri;
import android.provider.CalendarContract;
import android.provider.CalendarContract.Events;

import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

import java.util.TimeZone;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class PhoneCalendarTest {

    /** Android's calendar storage, reduced to two tables; its own checks are missing here. */
    public static class Storage extends ContentProvider {
        SQLiteDatabase db;

        @Override
        public boolean onCreate() {
            db = SQLiteDatabase.create(null);
            db.execSQL("CREATE TABLE calendars (_id INTEGER PRIMARY KEY, account_name, account_type, ownerAccount, name, calendar_displayName, calendar_color, calendar_access_level, visible, sync_events)");
            db.execSQL("CREATE TABLE events (_id INTEGER PRIMARY KEY AUTOINCREMENT, calendar_id INTEGER, _sync_id, sync_data1, title, description, dtstart, dtend, duration, rrule, allDay, eventTimezone, availability)");
            return true;
        }

        @Override
        public Cursor query(Uri uri, String[] columns, String where, String[] args, String order) {
            return db.query(uri.getPathSegments().get(0), columns, where, args, null, null, order);
        }

        @Override
        public Uri insert(Uri uri, ContentValues values) {
            assertEquals("true", uri.getQueryParameter(CalendarContract.CALLER_IS_SYNCADAPTER));
            return ContentUris.withAppendedId(uri, db.insertOrThrow(uri.getPathSegments().get(0), null, values));
        }

        @Override
        public int delete(Uri uri, String where, String[] args) {
            if (uri.getPathSegments().size() == 2) return db.delete(uri.getPathSegments().get(0), "_id=?", new String[] { uri.getLastPathSegment() });
            return db.delete(uri.getPathSegments().get(0), where, args);
        }

        @Override
        public int update(Uri uri, ContentValues values, String where, String[] args) {
            throw new UnsupportedOperationException();
        }

        @Override
        public String getType(Uri uri) {
            return null;
        }
    }

    private Application context;
    private Storage storage;

    @Before
    public void start() {
        TimeZone.setDefault(TimeZone.getTimeZone("Europe/Berlin"));
        context = RuntimeEnvironment.getApplication();
        storage = Robolectric.setupContentProvider(Storage.class, CalendarContract.AUTHORITY);
        shadowOf(context).grantPermissions(Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR);
    }

    private String events() {
        StringBuilder all = new StringBuilder();
        try (Cursor c = storage.db.rawQuery("SELECT _id, title FROM events ORDER BY _id", null)) {
            while (c.moveToNext()) all.append(c.getLong(0)).append(c.getString(1)).append(' ');
        }
        return all.toString().trim();
    }

    private static String event(String id, String title) {
        return "{\"id\":\"" + id + "\",\"title\":\"" + title + "\",\"list\":\"L\",\"date\":\"2027-01-13\"}";
    }

    @Test
    public void onlyChangedEventsAreWritten() throws Exception {
        PhoneCalendar.show(context, "[" + event("a", "A") + "]");
        assertEquals("off: nothing is written", "", events());

        PhoneCalendar.turnOn(context);
        PhoneCalendar.show(context, "[" + event("a", "A") + "," + event("b", "B") + "," + event("c", "C") + "]");
        assertEquals("1A 2B 3C", events());
        PhoneCalendar.show(context, "[" + event("c", "C") + "," + event("b", "B2") + "]");
        assertEquals("3C 4B2", events());
        PhoneCalendar.show(context, "[{\"id\":\"x\",\"title\":\"X\",\"date\":\"soon\"}," + event("c", "C") + "]");
        assertEquals("a broken date does not stop the rest", "3C", events());
        try (Cursor c = storage.db.rawQuery("SELECT * FROM calendars", null)) {
            assertEquals("one calendar, however often it is filled", 1, c.getCount());
        }

        PhoneCalendar.turnOff(context);
        assertFalse(PhoneCalendar.isOn(context));
        try (Cursor c = storage.db.rawQuery("SELECT * FROM calendars", null)) {
            assertEquals(0, c.getCount());
        }
    }

    @Test
    public void withoutThePermissionItIsOff() {
        PhoneCalendar.turnOn(context);
        shadowOf(context).denyPermissions(Manifest.permission.WRITE_CALENDAR);
        assertFalse(PhoneCalendar.isOn(context));
    }

    @Test
    public void wholeDaysAreInUtcAndTimesInTheTimeZone() throws Exception {
        ContentValues day = PhoneCalendar.values(new JSONObject(event("a", "A")), "Europe/Berlin");
        assertEquals(1799798400000L, (long) day.getAsLong(Events.DTSTART)); // 2027-01-13T00:00Z
        assertEquals(1799884800000L, (long) day.getAsLong(Events.DTEND));
        assertEquals("UTC", day.getAsString(Events.EVENT_TIMEZONE));

        ContentValues timed = PhoneCalendar.values(new JSONObject(event("a", "A")).put("time", "14:00").put("rrule", "FREQ=WEEKLY"), "Europe/Berlin");
        assertEquals(1799845200000L, (long) timed.getAsLong(Events.DTSTART)); // 13:00Z
        assertEquals("P1800S", timed.getAsString(Events.DURATION));
        assertNull(timed.getAsLong(Events.DTEND));
    }
}
