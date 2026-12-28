package de.jamdevlab.listhaven;

import static org.junit.Assert.assertEquals;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.junit.Test;

public class BackupPluginTest {

    @Test
    public void onlyOldDailyFilesAreOutdated() {
        List<String> names = Arrays.asList(
            "listhaven-2026-12-24.json", "listhaven-2026-12-26.json", "listhaven-2025-12-31.json", "listhaven-2026-12-25.json",
            "listhaven-2020-01-01 (1).json", "photo.jpg", "listhaven-2020-01-01.json.bak", null);
        assertEquals(Arrays.asList("listhaven-2026-12-24.json", "listhaven-2025-12-31.json"), BackupPlugin.outdated(names, 2));
        assertEquals(Collections.emptyList(), BackupPlugin.outdated(names, 7));
    }
}
