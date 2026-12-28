package de.jamdevlab.listhaven;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;

import org.json.JSONObject;

/** Widget with the tasks of one list; also the base of the other two. */
public class ListWidget extends AppWidgetProvider {

    /** Runs when a widget is added, after a restart and once an hour, so the day changes without the app. */
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) Widgets.draw(context, manager, id, getClass());
        JSONObject data = Widgets.data(context);
        if (data != null && !data.optString("day").equals(Widgets.today())) SyncJob.widgets(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle size) {
        Widgets.draw(context, manager, id, getClass());
    }

    @Override
    public void onDeleted(Context context, int[] ids) {
        Widgets.forget(context, ids);
    }
}
