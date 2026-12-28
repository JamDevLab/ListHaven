package de.jamdevlab.listhaven;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;

/** The widgets for the running app; frontend/src/native/widgetApp.ts is the other side. */
@CapacitorPlugin(name = "Widgets")
public class WidgetPlugin extends Plugin {

    @PluginMethod
    public void show(PluginCall call) {
        Widgets.save(getContext(), call.getString("data", "{}"));
        Shortcuts.show(getContext()); // here, as the data says which language the app speaks
        call.resolve();
    }

    @PluginMethod
    public void toggles(PluginCall call) {
        call.resolve(new JSObject().put("toggles", Widgets.toggles(getContext())));
    }

    @PluginMethod
    public void toggled(PluginCall call) {
        try {
            Widgets.toggled(getContext(), call.getString("ids", "[]"));
            call.resolve();
        } catch (JSONException e) {
            call.reject("Not a list of ids", e);
        }
    }
}
