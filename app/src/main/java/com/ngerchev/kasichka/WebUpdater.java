package com.ngerchev.kasichka;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * Updates the interface (index.html, logic.js) in place from the repository's "web" branch,
 * so new versions arrive without reinstalling. Data is never touched: it lives in SharedPreferences.
 */
final class WebUpdater {
    /** Version of the Android bridge this build offers; a web bundle needing more is skipped. */
    static final int BRIDGE_API = 2;
    private static final String BASE = "https://raw.githubusercontent.com/ngerchev-code/kasichka/web/";

    interface Listener { void onResult(int webVersion, int shellVersion, String error); }

    private WebUpdater() { }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(Notifier.PREFS, 0); }

    static int assetVersion(Context c) {
        try (InputStream in = c.getAssets().open("www/web.json")) {
            return new JSONObject(new String(readAll(in), "UTF-8")).optInt("version", 0);
        } catch (Exception e) { return 0; }
    }

    private static File dir(Context c, int v) { return new File(new File(c.getFilesDir(), "www"), String.valueOf(v)); }

    static int currentVersion(Context c) {
        int d = prefs(c).getInt("webVersion", 0), a = assetVersion(c);
        return (d > a && new File(dir(c, d), "index.html").exists()) ? d : a;
    }

    static String startUrl(Context c) {
        int d = prefs(c).getInt("webVersion", 0);
        File f = new File(dir(c, d), "index.html");
        if (d > assetVersion(c) && f.exists()) return "file://" + f.getAbsolutePath();
        return "file:///android_asset/www/index.html";
    }

    static void check(Context c, Listener l) {
        final Context app = c.getApplicationContext();
        new Thread(() -> {
            try {
                JSONObject m = new JSONObject(new String(get(BASE + "web.json?t=" + System.currentTimeMillis()), "UTF-8"));
                int v = m.getInt("version"), api = m.optInt("api", 1), shell = m.optInt("shell", 0);
                if (v <= currentVersion(app) || api > BRIDGE_API) { l.onResult(0, shell, null); return; }
                File root = new File(app.getFilesDir(), "www");
                File tmp = new File(root, "tmp");
                deleteTree(tmp);
                if (!tmp.mkdirs()) throw new Exception("storage");
                JSONArray files = m.getJSONArray("files");
                for (int i = 0; i < files.length(); i++) {
                    JSONObject f = files.getJSONObject(i);
                    String name = f.getString("name");
                    if (name.contains("/") || name.contains("..")) throw new Exception("bad name");
                    byte[] b = get(BASE + name + "?v=" + v);
                    if (!sha256(b).equalsIgnoreCase(f.getString("sha256"))) throw new Exception("checksum " + name);
                    try (FileOutputStream o = new FileOutputStream(new File(tmp, name))) { o.write(b); }
                }
                File target = dir(app, v);
                deleteTree(target);
                if (!tmp.renameTo(target)) throw new Exception("rename");
                prefs(app).edit().putInt("webVersion", v).apply();
                File[] old = root.listFiles();
                if (old != null) for (File o : old) if (!o.getName().equals(String.valueOf(v))) deleteTree(o);
                l.onResult(v, shell, null);
            } catch (Exception e) {
                l.onResult(0, 0, e.getMessage() == null ? "error" : e.getMessage());
            }
        }).start();
    }

    private static byte[] get(String url) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(url).openConnection();
        h.setConnectTimeout(10000);
        h.setReadTimeout(20000);
        h.setUseCaches(false);
        try {
            if (h.getResponseCode() != 200) throw new Exception("HTTP " + h.getResponseCode());
            try (InputStream in = h.getInputStream()) { return readAll(in); }
        } finally { h.disconnect(); }
    }

    private static byte[] readAll(InputStream in) throws Exception {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
        return o.toByteArray();
    }

    private static String sha256(byte[] b) throws Exception {
        StringBuilder s = new StringBuilder();
        for (byte x : MessageDigest.getInstance("SHA-256").digest(b)) s.append(String.format("%02x", x));
        return s.toString();
    }

    private static void deleteTree(File f) {
        if (f == null || !f.exists()) return;
        File[] k = f.listFiles();
        if (k != null) for (File x : k) deleteTree(x);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }
}
