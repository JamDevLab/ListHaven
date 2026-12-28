package de.jamdevlab.listhaven;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Color;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.IOException;
import java.util.Locale;

/**
 * A page of the web app without the app around it, for the share window and the background sync.
 * It has the app's origin, so it reads and writes the same database; native code never touches the data itself.
 */
final class HostedPage {

    private static final String ORIGIN_HOST = "localhost"; // Capacitor's default; another one would be an empty database

    private HostedPage() {}

    /**
     * @param host the object behind `window.ListHavenHost` (frontend/src/native/host.ts)
     * @param onGone runs when Android ended the page's process
     */
    @SuppressLint({"SetJavaScriptEnabled", "JavascriptInterface"}) // only files from the APK are ever loaded
    static WebView open(Context context, String page, Object host, Runnable onGone) {
        WebView view = new WebView(context);
        view.setBackgroundColor(Color.TRANSPARENT);
        view.getSettings().setJavaScriptEnabled(true);
        view.getSettings().setDomStorageEnabled(true);
        view.addJavascriptInterface(host, "ListHavenHost");
        view.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest request) {
                return ORIGIN_HOST.equals(request.getUrl().getHost()) ? file(context, request.getUrl().getPath()) : null;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                return true; // this page never leaves the app
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                onGone.run();
                return true; // without this Android would end the whole app
            }
        });
        view.loadUrl("https://" + ORIGIN_HOST + "/?page=" + page);
        return view;
    }

    private static WebResourceResponse file(Context context, String path) {
        String name = path == null || path.equals("/") ? "/index.html" : path;
        try {
            return new WebResourceResponse(mimeType(name), "utf-8", context.getAssets().open("public" + name));
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, null);
        }
    }

    /** Module scripts only run with the right type, and Android's own table lacks some of these. */
    static String mimeType(String name) {
        switch (name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT)) {
            case "html": return "text/html";
            case "js": return "text/javascript";
            case "css": return "text/css";
            case "json": return "application/json";
            case "svg": return "image/svg+xml";
            case "png": return "image/png";
            case "woff2": return "font/woff2";
            default: return "application/octet-stream";
        }
    }
}
