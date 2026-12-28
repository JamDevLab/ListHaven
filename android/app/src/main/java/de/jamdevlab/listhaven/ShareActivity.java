package de.jamdevlab.listhaven;

import android.content.Intent;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.FrameLayout;

import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;

import org.json.JSONObject;

import java.util.HashMap;
import java.util.Map;

/** The small window behind "ListHaven" in Android's share menu behind the "+" of the widgets and behind "New task" at the app icon. It lies over the other app and closes after saving. */
public class ShareActivity extends AppCompatActivity {

    /** The window that is open; a new share closes it, so an old one with old text never comes back. */
    private static ShareActivity open;

    private WebView page;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (open != null) open.finish();
        open = this;

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        FrameLayout frame = new FrameLayout(this);
        // Keeps the page above the keyboard and the navigation bar.
        ViewCompat.setOnApplyWindowInsetsListener(frame, (view, insets) -> {
            Insets free = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            view.setPadding(free.left, free.top, free.right, free.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        page = HostedPage.open(this, "share", new Host(shared(getIntent())), this::finish);
        frame.addView(page);
        setContentView(frame);
    }

    @Override
    protected void onDestroy() {
        if (open == this) open = null;
        page.destroy();
        super.onDestroy();
    }

    private static String shared(Intent intent) {
        // As CharSequence: some apps send styled text, which getStringExtra would drop.
        Map<String, String> values = new HashMap<>();
        CharSequence subject = intent.getCharSequenceExtra(Intent.EXTRA_SUBJECT);
        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (subject != null) values.put("subject", subject.toString());
        if (text != null) values.put("text", text.toString());
        String source = intent.getStringExtra(Widgets.EXTRA_SOURCE); // opened by a widget
        if (Widgets.TODAY.equals(source)) values.put("dueDate", Widgets.today());
        else if (source != null && !source.isEmpty()) values.put("listId", source);
        return new JSONObject(values).toString();
    }

    private class Host extends WidgetHost {
        private final String shared;

        Host(String shared) {
            super(getApplicationContext());
            this.shared = shared;
        }

        @JavascriptInterface
        public String shared() {
            return shared;
        }

        @JavascriptInterface
        public void syncSoon() {
            SyncJob.soon(getApplicationContext());
        }

        @JavascriptInterface
        public void done() {
            runOnUiThread(ShareActivity.this::finish);
        }
    }
}
