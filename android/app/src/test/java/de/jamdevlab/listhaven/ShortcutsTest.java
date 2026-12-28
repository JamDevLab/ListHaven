package de.jamdevlab.listhaven;

import static org.junit.Assert.assertEquals;

import android.content.Context;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Collectors;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35, qualifiers = "en")
public class ShortcutsTest {

    @Test
    public void theMenuOfTheIconSpeaksTheLanguageOfTheApp() {
        Context context = RuntimeEnvironment.getApplication();
        Widgets.save(context, "{\"language\":\"de\"}");
        Shortcuts.show(context);
        List<ShortcutInfo> menu = new ArrayList<>(context.getSystemService(ShortcutManager.class).getDynamicShortcuts());
        menu.sort(Comparator.comparing(ShortcutInfo::getRank));
        assertEquals(List.of("Neue Aufgabe", "Heute", "Suche"), menu.stream().map((s) -> s.getShortLabel().toString()).collect(Collectors.toList()));
        assertEquals(ShareActivity.class.getName(), menu.get(0).getIntent().getComponent().getClassName());
        assertEquals("https://localhost/#/today", menu.get(1).getIntent().getDataString());
    }
}
