package com.ngerchev.kasichka;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.graphics.Color;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Hosts the app's interface (assets/www) and connects it to Android notifications. */
public class MainActivity extends Activity {
    private WebView web;
    private boolean ready;
    private String pendingAdd;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Notifier.channel(this);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setTextZoom(100);
        web.setBackgroundColor(0xFFFFFFFF);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                ready = true;
                deliverIntent();
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if ("file".equals(u.getScheme())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(this), "Android");
        setContentView(web);
        pendingAdd = getIntent().getStringExtra("add");
        web.loadUrl(WebUpdater.startUrl(this));
        checkUpdates(false);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        pendingAdd = intent.getStringExtra("add");
        if (ready) deliverIntent();
    }

    /** App-icon shortcuts ("Добави разход / приход") open the quick-add sheet. */
    private void deliverIntent() {
        if (pendingAdd == null || web == null) return;
        String t = "in".equals(pendingAdd) ? "in" : "out";
        pendingAdd = null;
        web.evaluateJavascript("window.quickAdd&&window.quickAdd('" + t + "')", null);
    }

    void js(String code) { runOnUiThread(() -> { if (web != null) web.evaluateJavascript(code, null); }); }

    void checkUpdates(boolean manual) {
        WebUpdater.check(this, (v, shell, err) -> {
            if (shell > BuildConfig.SHELL_VERSION) js("window.onShellUpdate&&window.onShellUpdate(" + shell + ")");
            if (v > 0) js("window.onWebUpdate&&window.onWebUpdate(" + v + ")");
            else if (manual) js("window.onNoUpdate&&window.onNoUpdate(" + (err == null ? "null" : "'" + err.replace("'", "") + "'") + ")");
        });
    }

    void applyUpdate() {
        runOnUiThread(() -> { ready = false; web.loadUrl(WebUpdater.startUrl(this)); });
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.evaluateJavascript("window.onResumeApp&&window.onResumeApp()", null);
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.onBack?window.onBack():false", v -> {
            if (!"true".equals(v)) finish();
        });
    }

    void askNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 1);
        } else {
            Intent i = new Intent("android.settings.APP_NOTIFICATION_SETTINGS");
            i.putExtra("android.provider.extra.APP_PACKAGE", getPackageName());
            try { startActivity(i); } catch (Exception ignored) { }
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        if (web != null) web.evaluateJavascript("window.onPerm&&window.onPerm()", null);
    }

    void setBars(String color) {
        try {
            int c = Color.parseColor(color);
            getWindow().setStatusBarColor(c);
            getSharedPreferences(Notifier.PREFS, 0).edit().putInt("accent", c).apply();
        } catch (Exception ignored) { }
    }

    /** Switches the launcher icon (one activity-alias per theme) when the app leaves the screen. */
    @Override
    protected void onStop() {
        super.onStop();
        String want = getSharedPreferences(Notifier.PREFS, 0).getString("icon", null);
        if (want == null) return;
        String[] all = {"Emerald", "Night", "Sunset"};
        PackageManager pm = getPackageManager();
        for (String n : all) {
            boolean on = n.equalsIgnoreCase(want);
            ComponentName cn = new ComponentName(this, getPackageName() + ".Launcher" + n);
            int state = on ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED;
            try {
                if (pm.getComponentEnabledSetting(cn) != state) pm.setComponentEnabledSetting(cn, state, PackageManager.DONT_KILL_APP);
            } catch (Exception ignored) { }
        }
    }

    void share(String text) {
        Intent i = new Intent(Intent.ACTION_SEND);
        i.setType("text/plain");
        i.putExtra(Intent.EXTRA_SUBJECT, "Касичка — архив");
        i.putExtra(Intent.EXTRA_TEXT, text);
        startActivity(Intent.createChooser(i, "Запази архива"));
    }
}
