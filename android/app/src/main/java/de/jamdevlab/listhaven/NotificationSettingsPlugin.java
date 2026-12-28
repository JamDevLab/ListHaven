package de.jamdevlab.listhaven;

import android.content.Intent;
import android.provider.Settings;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;

/** The reminders' alarms, and the system page where a refused notification permission can be given; used by frontend/src/app/notifications.ts. */
@CapacitorPlugin(name = "NotificationSettings")
public class NotificationSettingsPlugin extends Plugin {

    @PluginMethod
    public void open(PluginCall call) {
        getActivity().startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName()));
        call.resolve();
    }

    @PluginMethod
    public void news(PluginCall call) {
        try {
            News.show(getContext(), call.getString("messages", "[]"));
            call.resolve();
        } catch (JSONException e) {
            call.reject("Not a list of messages", e);
        }
    }

    @PluginMethod
    public void schedule(PluginCall call) {
        try {
            Reminders.replaceAll(getContext(), call.getString("reminders", "[]"));
            call.resolve();
        } catch (JSONException e) {
            call.reject("Not a list of reminders", e);
        }
    }
}
