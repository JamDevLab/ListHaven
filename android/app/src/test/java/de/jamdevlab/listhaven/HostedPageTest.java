package de.jamdevlab.listhaven;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class HostedPageTest {

    @Test
    public void scriptsAndStylesGetTheTypeTheWebViewNeeds() {
        assertEquals("text/html", HostedPage.mimeType("/index.html"));
        assertEquals("text/javascript", HostedPage.mimeType("/assets/start-a.b1.js"));
        assertEquals("text/css", HostedPage.mimeType("/assets/start.css"));
        assertEquals("application/octet-stream", HostedPage.mimeType("/LICENSE"));
    }
}
