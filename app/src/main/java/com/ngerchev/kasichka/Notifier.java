package com.ngerchev.kasichka;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

/** Shows notifications and keeps the alarms the interface plans (payments due, missing income, digests). */
final class Notifier {
    static final String PREFS = "kasichka";
    static final String CHANNEL = "alerts";
    static final String ACTION = "com.ngerchev.kasichka.ALARM";

    private Notifier() { }

    static void channel(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null || nm.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, "Сигнали за бюджета", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Липсващ приход, отклонения в разходите, предстоящи плащания");
        nm.createNotificationChannel(ch);
    }

    static void show(Context c, int id, String title, String text) {
        channel(c);
        Intent open = new Intent(c, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, id, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_notify)
                .setColor(c.getSharedPreferences(PREFS, 0).getInt("accent", 0xFF0A6B58))
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setAutoCancel(true)
                .setContentIntent(pi)
                .build();
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        try { if (nm != null) nm.notify(id, n); } catch (SecurityException ignored) { }
    }

    private static PendingIntent alarmIntent(Context c, int id, String title, String text) {
        Intent i = new Intent(c, AlarmReceiver.class);
        i.setAction(ACTION);
        i.putExtra("id", id);
        i.putExtra("title", title);
        i.putExtra("text", text);
        return PendingIntent.getBroadcast(c, id, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Replaces all planned alarms with the list [{id, at, title, text}] (at = epoch ms). */
    static void schedule(Context c, String json) {
        SharedPreferences p = c.getSharedPreferences(PREFS, 0);
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) return;
        for (String s : p.getString("alarmIds", "").split(",")) {
            if (s.isEmpty()) continue;
            try { am.cancel(alarmIntent(c, Integer.parseInt(s), "", "")); } catch (Exception ignored) { }
        }
        StringBuilder ids = new StringBuilder();
        long now = System.currentTimeMillis();
        try {
            JSONArray a = new JSONArray(json);
            for (int k = 0; k < a.length(); k++) {
                JSONObject o = a.getJSONObject(k);
                long at = o.getLong("at");
                if (at <= now) continue;
                int id = o.getInt("id");
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at,
                        alarmIntent(c, id, o.optString("title"), o.optString("text")));
                ids.append(id).append(',');
            }
        } catch (Exception ignored) { }
        p.edit().putString("alarms", json).putString("alarmIds", ids.toString()).apply();
    }

    static void reschedule(Context c) {
        String json = c.getSharedPreferences(PREFS, 0).getString("alarms", "[]");
        schedule(c, json);
    }
}
