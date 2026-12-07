package com.citysprint.runner;

import android.app.Activity;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.DisplayCutout;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

/**
 * Full-screen WebView around the game. Files are served from the APK's assets on
 * a private https origin, so ES modules, fetch and localStorage work offline.
 */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private WebView web;
    private int cutoutTop;
    private int cutoutBottom;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams p = getWindow().getAttributes();
            p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(p);
        }

        // lets a computer inspect the game over USB/Wi-Fi in debuggable builds only
        if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(20, 33, 61));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setHapticFeedbackEnabled(false);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100); // the HUD must not grow with the system font size
        web.setWebViewClient(new LocalFiles());
        web.setOnApplyWindowInsetsListener((v, insets) -> {
            readCutout(insets);
            return v.onApplyWindowInsets(insets);
        });
        setContentView(web);
        web.loadUrl("https://" + HOST + "/index.html?app");
    }

    private void readCutout(WindowInsets insets) {
        if (Build.VERSION.SDK_INT < 28) return;
        DisplayCutout c = insets.getDisplayCutout();
        float density = getResources().getDisplayMetrics().density;
        cutoutTop = c == null ? 0 : Math.round(c.getSafeInsetTop() / density);
        cutoutBottom = c == null ? 0 : Math.round(c.getSafeInsetBottom() / density);
        applyCutout();
    }

    private void applyCutout() {
        js("document.documentElement.style.setProperty('--sat','" + cutoutTop + "px');"
                + "document.documentElement.style.setProperty('--sab','" + cutoutBottom + "px')");
    }

    private void js(String code) {
        if (web != null) web.evaluateJavascript(code, null);
    }

    private void immersive() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) immersive();
    }

    @Override
    protected void onPause() {
        js("window.appPause && window.appPause()"); // pause the run and silence all audio
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        js("window.appResume && window.appResume()");
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("!!(window.appBack && window.appBack())", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        web = null;
        super.onDestroy();
    }

    private class LocalFiles extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            if (!HOST.equals(request.getUrl().getHost())) return notFound();
            String path = request.getUrl().getPath();
            if (path == null || path.equals("/")) path = "/index.html";
            if (path.contains("..")) return notFound();
            try {
                Map<String, String> headers = new HashMap<>();
                headers.put("Cache-Control", "no-cache");
                return new WebResourceResponse(mime(path), null, 200, "OK", headers,
                        getAssets().open("www" + path));
            } catch (IOException e) {
                android.util.Log.w("CitySprint", "missing asset: " + path);
                return notFound();
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return !HOST.equals(request.getUrl().getHost()); // never leave the game
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            applyCutout();
        }
    }

    private static WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                new HashMap<>(), new ByteArrayInputStream(new byte[0]));
    }

    private static String mime(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".js")) return "text/javascript";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".json")) return "application/json";
        if (path.endsWith(".webmanifest")) return "application/manifest+json";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".glb")) return "model/gltf-binary";
        if (path.endsWith(".wav")) return "audio/wav";
        return "application/octet-stream";
    }
}
