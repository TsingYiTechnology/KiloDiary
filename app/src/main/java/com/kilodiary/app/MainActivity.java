package com.kilodiary.app;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/**
 * KiloDiary demo shell.
 *
 * The interface is bundled as offline HTML/CSS/JS assets and rendered in a
 * hardware-accelerated WebView. This activity owns the Android integration:
 * system bars, file picker for imports, Downloads export, hardware back
 * handling, and persistent web storage.
 */
public class MainActivity extends Activity {
    private static final int CREAM = Color.rgb(246, 244, 236);
    private static final int FILE_PICKER_REQUEST = 4712;
    private static final String APP_HOST = "appassets.androidplatform.net";
    private static final String START_URL = "https://appassets.androidplatform.net/index.html";

    private WebView webView;
    private ValueCallback<Uri[]> pendingFileCallback;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applySystemBars(CREAM, true);

        webView = new WebView(this);
        webView.setBackgroundColor(CREAM);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setLongClickable(false);
        webView.setOnLongClickListener(v -> true);
        webView.setWebContentsDebuggingEnabled(true);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setTextZoom(100);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        webView.addJavascriptInterface(new NativeBridge(), "KiloNative");
        webView.setWebViewClient(new KiloWebViewClient());
        webView.setWebChromeClient(new KiloChromeClient());
        setContentView(webView);
        webView.loadUrl(START_URL);
    }

    /**
     * Applies the active web palette to the Android system bars. Called from
     * onCreate and from the page's limited theme bridge whenever the user
     * switches palette.
     */
    private void applySystemBars(final int color, final boolean darkIcons) {
        runOnUiThread(() -> {
            Window window = getWindow();
            window.clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS
                    | WindowManager.LayoutParams.FLAG_TRANSLUCENT_NAVIGATION);
            window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                window.setDecorFitsSystemWindows(true);
            }
            window.setStatusBarColor(color);
            window.setNavigationBarColor(color);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                window.setNavigationBarContrastEnforced(false);
            }
            int flags = darkIcons ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : 0;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && darkIcons) {
                flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
            window.getDecorView().setSystemUiVisibility(flags);
            if (webView != null) {
                webView.setBackgroundColor(color);
            }
        });
    }

    private final class KiloWebViewClient extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (uri != null && APP_HOST.equals(uri.getHost())) {
                return serveAsset(uri.getPath());
            }
            return super.shouldInterceptRequest(view, request);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (uri != null && APP_HOST.equals(uri.getHost())) {
                return false;
            }
            if (uri != null && ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()))) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                    // No browser available; stay inside the demo.
                }
            }
            return true;
        }
    }

    private WebResourceResponse serveAsset(String requestedPath) {
        String path = requestedPath == null ? "" : requestedPath;
        if (path.isEmpty() || "/".equals(path)) {
            path = "/index.html";
        }
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-cache");
        headers.put("X-Content-Type-Options", "nosniff");
        headers.put("Referrer-Policy", "no-referrer");

        if (path.contains("..") || path.contains("\\")) {
            return textResponse(404, "Not Found", "Invalid path", headers);
        }
        try {
            InputStream stream = getAssets().open("www" + path);
            String mime = mimeFor(path);
            boolean textual = isTextMime(mime);
            return new WebResourceResponse(mime, textual ? "utf-8" : null, 200, "OK", headers, stream);
        } catch (IOException error) {
            return textResponse(404, "Not Found", "Not found", headers);
        }
    }

    private static WebResourceResponse textResponse(int code, String reason, String body, Map<String, String> headers) {
        return new WebResourceResponse(
                "text/plain", "utf-8", code, reason, headers,
                new ByteArrayInputStream(body.getBytes(StandardCharsets.UTF_8)));
    }

    private static String mimeFor(String path) {
        String lower = path.toLowerCase();
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".woff")) return "font/woff";
        if (lower.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }

    private static boolean isTextMime(String mime) {
        return mime.startsWith("text/")
                || mime.equals("application/javascript")
                || mime.equals("application/json")
                || mime.equals("image/svg+xml");
    }

    private final class KiloChromeClient extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                         FileChooserParams params) {
            if (pendingFileCallback != null) {
                pendingFileCallback.onReceiveValue(null);
            }
            pendingFileCallback = callback;
            try {
                Intent picker = params.createIntent();
                picker.addCategory(Intent.CATEGORY_OPENABLE);
                startActivityForResult(picker, FILE_PICKER_REQUEST);
                return true;
            } catch (Exception error) {
                pendingFileCallback = null;
                return false;
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_PICKER_REQUEST && pendingFileCallback != null) {
            Uri[] result = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            pendingFileCallback.onReceiveValue(result);
            pendingFileCallback = null;
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
            webView.resumeTimers();
            webView.evaluateJavascript(
                    "window.KiloApp && window.KiloApp.onResume ? window.KiloApp.onResume() : null",
                    null);
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
            webView.pauseTimers();
        }
        super.onPause();
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
                "(window.KiloApp && window.KiloApp.handleBack) ? window.KiloApp.handleBack() : false",
                value -> {
                    if (!"true".equals(value)) {
                        MainActivity.super.onBackPressed();
                    }
                });
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.removeJavascriptInterface("KiloNative");
            webView.loadUrl("about:blank");
            webView.stopLoading();
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    /**
     * Small, intentionally limited native bridge. The only capability exposed
     * to the offline page is writing a JSON backup into the Downloads area.
     */
    private final class NativeBridge {
        @JavascriptInterface
        public void setSystemBars(String backgroundHex, boolean darkIcons) {
            try {
                applySystemBars(Color.parseColor(backgroundHex), darkIcons);
            } catch (Exception ignored) {
                // Keep the current system bar colour if the theme value is malformed.
            }
        }

        @JavascriptInterface
        public String exportBackup(String requestedName, String content) {
            try {
                String filename = sanitizeFilename(requestedName);
                byte[] data = content.getBytes(StandardCharsets.UTF_8);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, "application/json");
                    values.put(MediaStore.MediaColumns.RELATIVE_PATH,
                            Environment.DIRECTORY_DOWNLOADS + "/KiloDiary");
                    values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                    Uri target = getContentResolver().insert(
                            MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (target == null) {
                        return "";
                    }
                    try (OutputStream output = getContentResolver().openOutputStream(target)) {
                        if (output == null) {
                            getContentResolver().delete(target, null, null);
                            return "";
                        }
                        output.write(data);
                        output.flush();
                    } catch (IOException error) {
                        getContentResolver().delete(target, null, null);
                        return "";
                    }
                    values.clear();
                    values.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    getContentResolver().update(target, values, null, null);
                    // MediaStore appends " (1)" etc. when a file with the same name exists.
                    // Read back the actual display name so the toast reports a real path.
                    String savedName = filename;
                    try (android.database.Cursor cursor = getContentResolver().query(
                            target, new String[] { MediaStore.MediaColumns.DISPLAY_NAME }, null, null, null)) {
                        if (cursor != null && cursor.moveToFirst()) {
                            int index = cursor.getColumnIndex(MediaStore.MediaColumns.DISPLAY_NAME);
                            if (index >= 0) {
                                String actual = cursor.getString(index);
                                if (actual != null && !actual.isEmpty()) {
                                    savedName = actual;
                                }
                            }
                        }
                    }
                    return "下载/KiloDiary/" + savedName;
                }

                File directory = getExternalFilesDir(Environment.DIRECTORY_DOCUMENTS);
                if (directory == null) {
                    directory = getFilesDir();
                }
                directory = new File(directory, "KiloDiary");
                if (!directory.exists() && !directory.mkdirs()) {
                    return "";
                }
                File backup = new File(directory, filename);
                try (FileOutputStream output = new FileOutputStream(backup)) {
                    output.write(data);
                    output.flush();
                }
                return backup.getAbsolutePath();
            } catch (Exception error) {
                return "";
            }
        }
    }

    private static String sanitizeFilename(String requested) {
        String name = requested == null ? "" : requested;
        name = name.replaceAll("[^A-Za-z0-9._-]", "_");
        while (name.startsWith(".")) {
            name = name.substring(1);
        }
        if (name.isEmpty()) {
            name = "KiloDiary-backup.json";
        }
        if (!name.toLowerCase().endsWith(".json")) {
            name += ".json";
        }
        return name;
    }
}
