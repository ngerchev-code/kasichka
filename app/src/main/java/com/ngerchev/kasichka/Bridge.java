package com.ngerchev.kasichka;

import android.app.NotificationManager;
import android.content.SharedPreferences;
import android.webkit.JavascriptInterface;

/** Methods the interface calls as window.Android.*. Data stays only on this phone. */
public class Bridge {
    private final MainActivity a;

    Bridge(MainActivity a) { this.a = a; }

    private SharedPreferences prefs() { return a.getSharedPreferences(Notifier.PREFS, 0); }

    @JavascriptInterface public String load() { return prefs().getString("data", ""); }

    @JavascriptInterface public void save(String json) { prefs().edit().putString("data", json).apply(); }

    @JavascriptInterface public void schedule(String json) { Notifier.schedule(a, json); }

    @JavascriptInterface public void notifyNow(String title, String text, int id) { Notifier.show(a, id, title, text); }

    @JavascriptInterface public boolean canNotify() {
        NotificationManager nm = a.getSystemService(NotificationManager.class);
        return nm != null && nm.areNotificationsEnabled();
    }

    @JavascriptInterface public void askNotify() { a.runOnUiThread(a::askNotificationPermission); }

    @JavascriptInterface public void share(String text) { a.runOnUiThread(() -> a.share(text)); }

    @JavascriptInterface public String version() { return BuildConfig.VERSION_NAME; }

    @JavascriptInterface public int webVersion() { return WebUpdater.currentVersion(a); }

    @JavascriptInterface public int api() { return WebUpdater.BRIDGE_API; }

    /** Status bar colour of the chosen theme, e.g. "#0A6B58". */
    @JavascriptInterface public void setBars(String color) {
        a.runOnUiThread(() -> a.setBars(color));
    }

    /** Launcher icon of the chosen theme: emerald, night or sunset. Applied when the app goes to the background. */
    @JavascriptInterface public void setIcon(String name) {
        prefs().edit().putString("icon", name).apply();
    }

    @JavascriptInterface public void checkUpdates() { a.checkUpdates(true); }

    @JavascriptInterface public void applyUpdate() { a.applyUpdate(); }
}
