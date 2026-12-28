package de.jamdevlab.listhaven;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotSame;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.content.pm.PackageInfo;
import android.os.Bundle;
import android.os.Looper;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;

import com.getcapacitor.CapConfig;

import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowWebView;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class MainActivityTest {

    /** Robolectric has no service workers. */
    public static class TestActivity extends MainActivity {
        @Override
        public void onCreate(Bundle state) {
            config = new CapConfig.Builder(this).setResolveServiceWorkerRequests(false).create();
            super.onCreate(state);
        }
    }

    @Before
    public void installWebView() {
        PackageInfo webView = new PackageInfo();
        webView.packageName = "com.google.android.webview";
        webView.versionName = "140.0";
        ShadowWebView.setCurrentWebViewPackage(webView);
    }

    private static boolean pageGone(MainActivity activity, boolean crashed) {
        WebView view = activity.getBridge().getWebView();
        return shadowOf(view).getWebViewClient().onRenderProcessGone(view, new RenderProcessGoneDetail() {
            @Override
            public boolean didCrash() {
                return crashed;
            }

            @Override
            public int rendererPriorityAtExit() {
                return WebView.RENDERER_PRIORITY_WAIVED;
            }
        });
    }

    @Test
    public void aPageAndroidEndedInTheBackgroundIsOpenedAgainWithTheApp() {
        ActivityController<TestActivity> app = Robolectric.buildActivity(TestActivity.class).setup();
        MainActivity first = app.get();
        app.pause().stop();
        assertTrue(pageGone(first, false)); // false would end the whole app
        shadowOf(Looper.getMainLooper()).idle();
        assertSame(first, app.get());
        app.restart().start();
        shadowOf(Looper.getMainLooper()).idle();
        assertNotSame(first, app.get());
    }

    @Test
    public void aCrashedPageIsNotOpenedAgainAndAgain() {
        assertFalse(pageGone(Robolectric.buildActivity(TestActivity.class).setup().get(), true));
    }
}
