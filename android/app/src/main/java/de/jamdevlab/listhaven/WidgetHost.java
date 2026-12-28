package de.jamdevlab.listhaven;

import android.content.Context;
import android.util.Log;
import android.webkit.JavascriptInterface;

import org.json.JSONException;

/** The part for widgets and phone calendar of `window.ListHavenHost` (frontend/src/native/widget.ts), for every page without the app around it. */
class WidgetHost {

    private final Context context;

    WidgetHost(Context context) {
        this.context = context;
    }

    @JavascriptInterface
    public void showWidgets(String data) {
        Widgets.save(context, data);
    }

    @JavascriptInterface
    public void showInCalendar(String events) {
        try {
            PhoneCalendar.show(context, events);
        } catch (JSONException | RuntimeException e) {
            Log.w("ListHaven", "phone calendar", e);
        }
    }

    @JavascriptInterface
    public String widgetToggles() {
        return Widgets.toggles(context);
    }

    @JavascriptInterface
    public void widgetToggled(String ids) {
        try {
            Widgets.toggled(context, ids);
        } catch (JSONException e) {
            Log.w("ListHaven", "widgets", e);
        }
    }
}
