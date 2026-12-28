package de.jamdevlab.listhaven;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract;
import android.provider.CalendarContract.Calendars;
import android.provider.CalendarContract.Events;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;

/**
 * Shows due tasks in the phone's calendar apps, in a calendar of its own that only exists on this device.
 * One way: the user cannot change events there, and nothing is read back. Events come from frontend/src/native/widget.ts.
 */
final class PhoneCalendar {

    private static final String ACCOUNT = "ListHaven";
    private static final int COLOR = 0xff4a63c8;
    private static final long DAY_MS = 24 * 60 * 60 * 1000L;
    private static final long LENGTH_MS = 30 * 60 * 1000L; // a task has no end; this is long enough to read its title

    private PhoneCalendar() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("phone-calendar", Context.MODE_PRIVATE);
    }

    static boolean isOn(Context context) {
        return prefs(context).getBoolean("on", false)
            && context.checkSelfPermission(Manifest.permission.READ_CALENDAR) == PackageManager.PERMISSION_GRANTED
            && context.checkSelfPermission(Manifest.permission.WRITE_CALENDAR) == PackageManager.PERMISSION_GRANTED;
    }

    static void turnOn(Context context) {
        prefs(context).edit().putBoolean("on", true).apply();
    }

    static void turnOff(Context context) {
        // Without the permission there is nothing we could delete.
        if (isOn(context)) context.getContentResolver().delete(asOwner(Calendars.CONTENT_URI), OWN, new String[] { ACCOUNT, CalendarContract.ACCOUNT_TYPE_LOCAL });
        prefs(context).edit().clear().apply();
    }

    private static final String OWN = Calendars.ACCOUNT_NAME + "=? AND " + Calendars.ACCOUNT_TYPE + "=?";

    /** Only the owner of a calendar may create it, delete it for good and set the fields for syncing. */
    private static Uri asOwner(Uri uri) {
        return uri.buildUpon()
            .appendQueryParameter(CalendarContract.CALLER_IS_SYNCADAPTER, "true")
            .appendQueryParameter(Calendars.ACCOUNT_NAME, ACCOUNT)
            .appendQueryParameter(Calendars.ACCOUNT_TYPE, CalendarContract.ACCOUNT_TYPE_LOCAL)
            .build();
    }

    private static long calendar(ContentResolver resolver) {
        try (Cursor found = resolver.query(Calendars.CONTENT_URI, new String[] { Calendars._ID }, OWN, new String[] { ACCOUNT, CalendarContract.ACCOUNT_TYPE_LOCAL }, null)) {
            if (found != null && found.moveToFirst()) return found.getLong(0);
        }
        ContentValues values = new ContentValues();
        values.put(Calendars.ACCOUNT_NAME, ACCOUNT);
        values.put(Calendars.ACCOUNT_TYPE, CalendarContract.ACCOUNT_TYPE_LOCAL);
        values.put(Calendars.OWNER_ACCOUNT, ACCOUNT);
        values.put(Calendars.NAME, ACCOUNT);
        values.put(Calendars.CALENDAR_DISPLAY_NAME, ACCOUNT);
        values.put(Calendars.CALENDAR_COLOR, COLOR);
        values.put(Calendars.CALENDAR_ACCESS_LEVEL, Calendars.CAL_ACCESS_READ);
        values.put(Calendars.VISIBLE, 1);
        values.put(Calendars.SYNC_EVENTS, 1);
        Uri created = resolver.insert(asOwner(Calendars.CONTENT_URI), values);
        if (created == null) throw new IllegalStateException("The phone has no calendar storage");
        return ContentUris.parseId(created);
    }

    /** Brings the calendar in line with `json`; events that did not change stay untouched. */
    static synchronized void show(Context context, String json) throws JSONException {
        if (!isOn(context)) return;
        ContentResolver resolver = context.getContentResolver();
        long calendar = calendar(resolver);
        String zone = TimeZone.getDefault().getID();

        Map<String, String> wanted = new HashMap<>();
        JSONArray events = new JSONArray(json);
        for (int i = 0; i < events.length(); i++) wanted.put(events.getJSONObject(i).getString("id"), events.getJSONObject(i) + zone);

        String[] columns = { Events._ID, Events._SYNC_ID, Events.SYNC_DATA1 };
        try (Cursor there = resolver.query(asOwner(Events.CONTENT_URI), columns, Events.CALENDAR_ID + "=?", new String[] { String.valueOf(calendar) }, null)) {
            while (there != null && there.moveToNext()) {
                String id = there.getString(1);
                if (wanted.containsKey(id) && wanted.get(id).equals(there.getString(2))) wanted.remove(id);
                else resolver.delete(ContentUris.withAppendedId(asOwner(Events.CONTENT_URI), there.getLong(0)), null, null);
            }
        }
        for (int i = 0; i < events.length(); i++) {
            JSONObject event = events.getJSONObject(i);
            String state = wanted.get(event.getString("id"));
            if (state == null) continue;
            try {
                ContentValues values = values(event, zone);
                values.put(Events.CALENDAR_ID, calendar);
                values.put(Events._SYNC_ID, event.getString("id"));
                values.put(Events.SYNC_DATA1, state);
                resolver.insert(asOwner(Events.CONTENT_URI), values);
            } catch (ParseException | IllegalArgumentException e) { // one odd date or rule must not keep out the others
                Log.w("ListHaven", "phone calendar", e);
            }
        }
    }

    static ContentValues values(JSONObject event, String zone) throws JSONException, ParseException {
        String time = event.optString("time");
        boolean allDay = time.isEmpty();
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.ROOT);
        format.setTimeZone(TimeZone.getTimeZone(allDay ? "UTC" : zone)); // Android wants whole days in UTC
        long start = format.parse(event.getString("date") + " " + (allDay ? "00:00" : time)).getTime();

        ContentValues values = new ContentValues();
        values.put(Events.TITLE, event.getString("title"));
        values.put(Events.DESCRIPTION, event.optString("list"));
        values.put(Events.DTSTART, start);
        values.put(Events.ALL_DAY, allDay ? 1 : 0);
        values.put(Events.EVENT_TIMEZONE, allDay ? "UTC" : zone);
        values.put(Events.AVAILABILITY, Events.AVAILABILITY_FREE);
        String rule = event.optString("rrule");
        // A repeating event has a length, a single one has an end; Android refuses the other way round.
        if (rule.isEmpty()) values.put(Events.DTEND, start + (allDay ? DAY_MS : LENGTH_MS));
        else {
            values.put(Events.RRULE, rule);
            values.put(Events.DURATION, allDay ? "P1D" : "P" + LENGTH_MS / 1000 + "S");
        }
        return values;
    }
}
