package de.jamdevlab.listhaven;

import android.Manifest;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONException;

/** The switch for the phone calendar; frontend/src/native/widgetApp.ts is the other side. */
@CapacitorPlugin(
    name = "PhoneCalendar",
    permissions = @Permission(alias = "calendar", strings = { Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR })
)
public class PhoneCalendarPlugin extends Plugin {

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(new JSObject().put("on", PhoneCalendar.isOn(getContext())));
    }

    @PluginMethod
    public void turnOn(PluginCall call) {
        if (getPermissionState("calendar") == PermissionState.GRANTED) asked(call);
        else requestPermissionForAlias("calendar", call, "asked");
    }

    @PermissionCallback
    private void asked(PluginCall call) {
        if (getPermissionState("calendar") == PermissionState.GRANTED) PhoneCalendar.turnOn(getContext());
        status(call);
    }

    @PluginMethod
    public void turnOff(PluginCall call) {
        PhoneCalendar.turnOff(getContext());
        call.resolve();
    }

    @PluginMethod
    public void show(PluginCall call) {
        try {
            PhoneCalendar.show(getContext(), call.getString("events", "[]"));
            call.resolve();
        } catch (JSONException | RuntimeException e) { // the calendar storage throws its own, e.g. when the permission was just taken away
            call.reject(e.getMessage() == null ? e.toString() : e.getMessage(), e);
        }
    }
}
