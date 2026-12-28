package de.jamdevlab.listhaven;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;

import androidx.core.content.pm.ShortcutInfoCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.drawable.IconCompat;

import java.util.Arrays;

/**
 * The menu behind a long press on the app icon. Set by the app and not in the manifest: Android starts the app anew for
 * shortcuts from the manifest, which would drop what is open in it, and their texts follow the phone's language only.
 */
final class Shortcuts {

    private Shortcuts() {}

    static void show(Context context) {
        Context texts = Widgets.localized(context, Widgets.data(context));
        // The first one is nearest to the icon.
        ShortcutManagerCompat.setDynamicShortcuts(context, Arrays.asList(
            shortcut(context, "add", 0, texts.getString(R.string.widget_add), R.drawable.ic_shortcut_add, new Intent("add", null, context, ShareActivity.class)),
            shortcut(context, "today", 1, texts.getString(R.string.widget_today), R.drawable.ic_shortcut_today, page(context, "today")),
            shortcut(context, "search", 2, texts.getString(R.string.shortcut_search), R.drawable.ic_shortcut_search, page(context, "search"))));
    }

    private static Intent page(Context context, String name) {
        return new Intent(Intent.ACTION_VIEW, Uri.parse("https://localhost/#/" + name), context, MainActivity.class);
    }

    private static ShortcutInfoCompat shortcut(Context context, String id, int rank, String label, int icon, Intent intent) {
        return new ShortcutInfoCompat.Builder(context, id).setRank(rank).setShortLabel(label).setIcon(IconCompat.createWithResource(context, icon)).setIntent(intent).build();
    }
}
