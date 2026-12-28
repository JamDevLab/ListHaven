package de.jamdevlab.listhaven;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

/**
 * Takes the taps on the rows of a widget and is gone before anything shows. An activity and not a receiver:
 * all rows share one intent, and a receiver may not open the app from the background.
 */
public class WidgetClickActivity extends Activity {

    static final String EXTRA_ID = "id";
    static final String EXTRA_TICK = "tick";
    static final String EXTRA_DONE = "done";
    static final String EXTRA_DUE = "due";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent tap = getIntent();
        String id = tap.getStringExtra(EXTRA_ID);
        if (id != null && tap.getBooleanExtra(EXTRA_TICK, false)) {
            Widgets.toggle(this, id, tap.getBooleanExtra(EXTRA_DONE, true), String.valueOf(tap.getStringExtra(EXTRA_DUE)));
            SyncJob.widgets(this);
        } else if (id != null) {
            String source = tap.getStringExtra(Widgets.EXTRA_SOURCE);
            String page = Widgets.TODAY.equals(source) ? "today" : "list/" + Uri.encode(source);
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://localhost/#/" + page + "/task/" + Uri.encode(id)), this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
        finish();
    }
}
