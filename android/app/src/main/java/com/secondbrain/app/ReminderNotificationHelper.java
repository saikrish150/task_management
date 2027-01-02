package com.secondbrain.app;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.widget.RemoteViews;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Set;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Helper for scheduling and rendering custom Second Brain reminder notifications
 * with all 4 direct inline actions: +1h, +2h, +1d, and Done.
 * Standard Android addAction() caps at 3 visible buttons; DecoratedCustomViewStyle
 * with RemoteViews renders all 4 cleanly across light and dark shades.
 */
public final class ReminderNotificationHelper {

    public static final String CHANNEL_ID = "sb_reminders";
    public static final String ACTION_PUBLISH = "com.secondbrain.app.ACTION_PUBLISH_REMINDER";
    public static final String ACTION_BUTTON = "com.secondbrain.app.ACTION_REMINDER_BUTTON";

    public static final String EXTRA_NOTIF_ID = "sb_notif_id";
    public static final String EXTRA_REMINDER_ID = "sb_reminder_id";
    public static final String EXTRA_TITLE = "sb_title";
    public static final String EXTRA_BODY = "sb_body";
    public static final String EXTRA_USER_ACTION = "sb_user_action";
    public static final String EXTRA_REPEAT_MS = "sb_repeat_ms";
    public static final long THREE_HOURS_MS = 3L * 60L * 60L * 1000L;

    public static final String USER_ACTION_SNOOZE_1H = "snooze_1h";
    public static final String USER_ACTION_SNOOZE_2H = "snooze_2h";
    public static final String USER_ACTION_SNOOZE_1D = "snooze_1d";
    public static final String USER_ACTION_COMPLETE = "complete";

    private static final String PREFS_NAME = "sb_pending_notif_actions";
    private static final String KEY_QUEUE = "queue";
    private static final String ALARMS_PREFS_NAME = "sb_scheduled_alarms";
    private static final String KEY_ALARMS = "alarms";
    private static final Object QUEUE_LOCK = new Object();
    private static final Object ALARMS_LOCK = new Object();

    private ReminderNotificationHelper() {}

    public static void ensureChannel(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Reminders",
                NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Second Brain timed reminders with quick snooze and complete actions.");
            channel.enableVibration(true);
            NotificationManager nm = context.getSystemService(NotificationManager.class);
            if (nm != null) {
                nm.createNotificationChannel(channel);
            }
        }
    }

    public static void scheduleAlarm(
        Context context,
        int notifId,
        String reminderId,
        String title,
        String body,
        long triggerAtMs
    ) {
        scheduleAlarm(context, notifId, reminderId, title, body, triggerAtMs, 0L);
    }

    public static void scheduleAlarm(
        Context context,
        int notifId,
        String reminderId,
        String title,
        String body,
        long triggerAtMs,
        long repeatIntervalMs
    ) {
        ensureChannel(context);
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null || triggerAtMs <= System.currentTimeMillis()) {
            return;
        }

        PendingIntent pi = buildPublishPendingIntent(context, notifId, reminderId, title, body, repeatIntervalMs);
        scheduleWithExactFallback(am, triggerAtMs, pi);
        persistScheduledAlarm(context, notifId, reminderId, title, body, triggerAtMs, repeatIntervalMs);
    }

    private static void scheduleWithExactFallback(AlarmManager am, long triggerAtMs, PendingIntent pi) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
            return;
        }
        try {
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
        } catch (SecurityException ex) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
        }
    }

    public static void cancelAlarm(Context context, int notifId) {
        NotificationManagerCompat.from(context).cancel(notifId);
        removePersistedAlarm(context, notifId);
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) {
            return;
        }
        Intent intent = new Intent(context, ReminderPublisher.class);
        intent.setAction(ACTION_PUBLISH);
        PendingIntent pi = PendingIntent.getBroadcast(
            context,
            notifId,
            intent,
            pendingIntentFlags()
        );
        if (pi != null) {
            am.cancel(pi);
        }
    }

    public static void clearAllAlarms(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        synchronized (ALARMS_LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(ALARMS_PREFS_NAME, Context.MODE_PRIVATE);
            try {
                JSONObject map = new JSONObject(prefs.getString(KEY_ALARMS, "{}"));
                Iterator<String> keys = map.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    JSONObject entry = map.optJSONObject(key);
                    int notifId = entry != null ? entry.optInt("id", 0) : 0;
                    if (am != null) {
                        Intent intent = new Intent(context, ReminderPublisher.class);
                        intent.setAction(ACTION_PUBLISH);
                        PendingIntent pi = PendingIntent.getBroadcast(context, notifId, intent, pendingIntentFlags());
                        if (pi != null) {
                            am.cancel(pi);
                        }
                    }
                }
            } catch (JSONException ignored) {}
            prefs.edit().remove(KEY_ALARMS).commit();
        }
        synchronized (QUEUE_LOCK) {
            SharedPreferences qPrefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            qPrefs.edit().remove(KEY_QUEUE).commit();
        }
        NotificationManagerCompat.from(context).cancelAll();
    }

    public static void removePersistedAlarm(Context context, int notifId) {
        synchronized (ALARMS_LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(ALARMS_PREFS_NAME, Context.MODE_PRIVATE);
            try {
                JSONObject map = new JSONObject(prefs.getString(KEY_ALARMS, "{}"));
                String key = String.valueOf(notifId);
                if (map.has(key)) {
                    map.remove(key);
                    prefs.edit().putString(KEY_ALARMS, map.toString()).commit();
                }
            } catch (JSONException ignored) {
                prefs.edit().remove(KEY_ALARMS).commit();
            }
        }
    }

    public static void reschedulePersistedAlarms(Context context) {
        ensureChannel(context);
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) {
            return;
        }
        long now = System.currentTimeMillis();
        synchronized (ALARMS_LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(ALARMS_PREFS_NAME, Context.MODE_PRIVATE);
            JSONObject map;
            try {
                map = new JSONObject(prefs.getString(KEY_ALARMS, "{}"));
            } catch (JSONException ex) {
                prefs.edit().remove(KEY_ALARMS).commit();
                return;
            }
            JSONObject updated = new JSONObject();
            Iterator<String> keys = map.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                JSONObject entry = map.optJSONObject(key);
                if (entry == null) {
                    continue;
                }
                int notifId = entry.optInt("id", 0);
                String reminderId = entry.optString("reminderId", "");
                String title = entry.optString("title", "Second Brain Reminder");
                String body = entry.optString("body", "Scheduled reminder is due.");
                long triggerAtMs = entry.optLong("triggerAtMs", 0L);
                long repeatIntervalMs = entry.optLong("repeatIntervalMs", 0L);

                if (reminderId.isEmpty() || triggerAtMs <= 0L) {
                    continue;
                }

                long nextTriggerMs = triggerAtMs;
                if (nextTriggerMs <= now) {
                    if (repeatIntervalMs <= 0L) {
                        continue;
                    }
                    long elapsed = now - nextTriggerMs;
                    long steps = (elapsed / repeatIntervalMs) + 1L;
                    nextTriggerMs = nextTriggerMs + (steps * repeatIntervalMs);
                }

                PendingIntent pi = buildPublishPendingIntent(context, notifId, reminderId, title, body, repeatIntervalMs);
                scheduleWithExactFallback(am, nextTriggerMs, pi);
                try {
                    entry.put("triggerAtMs", nextTriggerMs);
                    updated.put(key, entry);
                } catch (JSONException ignored) {}
            }
            prefs.edit().putString(KEY_ALARMS, updated.toString()).commit();
        }
    }

    private static void persistScheduledAlarm(
        Context context,
        int notifId,
        String reminderId,
        String title,
        String body,
        long triggerAtMs,
        long repeatIntervalMs
    ) {
        synchronized (ALARMS_LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(ALARMS_PREFS_NAME, Context.MODE_PRIVATE);
            JSONObject map;
            try {
                map = new JSONObject(prefs.getString(KEY_ALARMS, "{}"));
            } catch (JSONException ex) {
                map = new JSONObject();
            }
            JSONObject entry = new JSONObject();
            try {
                entry.put("id", notifId);
                entry.put("reminderId", reminderId);
                entry.put("title", title != null ? title : "Second Brain Reminder");
                entry.put("body", body != null ? body : "Scheduled reminder is due.");
                entry.put("triggerAtMs", triggerAtMs);
                entry.put("repeatIntervalMs", Math.max(0L, repeatIntervalMs));
                map.put(String.valueOf(notifId), entry);
            } catch (JSONException ignored) {}
            prefs.edit().putString(KEY_ALARMS, map.toString()).commit();
        }
    }

    public static void showNotification(
        Context context,
        int notifId,
        String reminderId,
        String title,
        String body
    ) {
        showNotification(context, notifId, reminderId, title, body, 0L);
    }

    public static void showNotification(
        Context context,
        int notifId,
        String reminderId,
        String title,
        String body,
        long repeatIntervalMs
    ) {
        ensureChannel(context);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
                return;
            }
        }

        String safeTitle = title != null && !title.trim().isEmpty() ? title : "Second Brain Reminder";
        String safeBody = body != null && !body.trim().isEmpty() ? body : "Scheduled reminder is due.";

        RemoteViews collapsed = new RemoteViews(context.getPackageName(), R.layout.notification_reminder_collapsed);
        collapsed.setTextViewText(R.id.sb_notif_title, safeTitle);
        collapsed.setTextViewText(R.id.sb_notif_body, safeBody);

        RemoteViews expanded = new RemoteViews(context.getPackageName(), R.layout.notification_reminder_expanded);
        expanded.setTextViewText(R.id.sb_notif_title, safeTitle);
        expanded.setTextViewText(R.id.sb_notif_body, safeBody);

        expanded.setOnClickPendingIntent(
            R.id.sb_btn_snooze_1h,
            buildActionPendingIntent(context, notifId, reminderId, safeTitle, safeBody, USER_ACTION_SNOOZE_1H, 1, repeatIntervalMs)
        );
        expanded.setOnClickPendingIntent(
            R.id.sb_btn_snooze_2h,
            buildActionPendingIntent(context, notifId, reminderId, safeTitle, safeBody, USER_ACTION_SNOOZE_2H, 2, repeatIntervalMs)
        );
        expanded.setOnClickPendingIntent(
            R.id.sb_btn_snooze_1d,
            buildActionPendingIntent(context, notifId, reminderId, safeTitle, safeBody, USER_ACTION_SNOOZE_1D, 3, repeatIntervalMs)
        );
        expanded.setOnClickPendingIntent(
            R.id.sb_btn_complete,
            buildActionPendingIntent(context, notifId, reminderId, safeTitle, safeBody, USER_ACTION_COMPLETE, 4, repeatIntervalMs)
        );

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent contentPi = PendingIntent.getActivity(context, notifId, openIntent, pendingIntentFlags());

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(safeTitle)
            .setContentText(safeBody)
            .setCustomContentView(collapsed)
            .setCustomBigContentView(expanded)
            .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setColor(0xFFC9A86A)
            .setAutoCancel(true)
            .setContentIntent(contentPi)
            .setDefaults(NotificationCompat.DEFAULT_ALL);

        NotificationManagerCompat.from(context).notify(notifId, builder.build());
    }

    public static void enqueuePendingAction(Context context, String reminderId, String action, long nextTriggerMs) {
        synchronized (QUEUE_LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            JSONArray arr;
            try {
                arr = new JSONArray(prefs.getString(KEY_QUEUE, "[]"));
            } catch (JSONException ex) {
                arr = new JSONArray();
            }
            JSONObject item = new JSONObject();
            try {
                item.put("actionId", UUID.randomUUID().toString());
                item.put("reminderId", reminderId);
                item.put("action", action);
                item.put("nextTriggerMs", nextTriggerMs);
                item.put("timestampMs", System.currentTimeMillis());
                arr.put(item);
            } catch (JSONException ignored) {}
            prefs.edit().putString(KEY_QUEUE, arr.toString()).commit();
        }
    }

    public static JSONArray peekPendingActions(Context context) {
        synchronized (QUEUE_LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String raw = prefs.getString(KEY_QUEUE, "[]");
            try {
                return new JSONArray(raw);
            } catch (JSONException ex) {
                return new JSONArray();
            }
        }
    }

    public static void clearPendingActions(Context context, JSONArray ids) {
        if (ids == null || ids.length() == 0) {
            return;
        }
        Set<String> removeIds = new HashSet<>();
        for (int i = 0; i < ids.length(); i++) {
            String id = ids.optString(i, "");
            if (!id.isEmpty()) {
                removeIds.add(id);
            }
        }
        if (removeIds.isEmpty()) {
            return;
        }
        synchronized (QUEUE_LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            JSONArray existing;
            try {
                existing = new JSONArray(prefs.getString(KEY_QUEUE, "[]"));
            } catch (JSONException ex) {
                prefs.edit().remove(KEY_QUEUE).commit();
                return;
            }
            JSONArray kept = new JSONArray();
            for (int i = 0; i < existing.length(); i++) {
                JSONObject item = existing.optJSONObject(i);
                if (item == null) {
                    continue;
                }
                String actionId = item.optString("actionId", "");
                if (actionId.isEmpty() || !removeIds.contains(actionId)) {
                    kept.put(item);
                }
            }
            if (kept.length() == 0) {
                prefs.edit().remove(KEY_QUEUE).commit();
            } else {
                prefs.edit().putString(KEY_QUEUE, kept.toString()).commit();
            }
        }
    }

    public static JSONArray consumePendingActions(Context context) {
        synchronized (QUEUE_LOCK) {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String raw = prefs.getString(KEY_QUEUE, "[]");
            prefs.edit().remove(KEY_QUEUE).commit();
            try {
                return new JSONArray(raw);
            } catch (JSONException ex) {
                return new JSONArray();
            }
        }
    }

    private static PendingIntent buildPublishPendingIntent(
        Context context,
        int notifId,
        String reminderId,
        String title,
        String body,
        long repeatIntervalMs
    ) {
        Intent intent = new Intent(context, ReminderPublisher.class);
        intent.setAction(ACTION_PUBLISH);
        intent.putExtra(EXTRA_NOTIF_ID, notifId);
        intent.putExtra(EXTRA_REMINDER_ID, reminderId);
        intent.putExtra(EXTRA_TITLE, title);
        intent.putExtra(EXTRA_BODY, body);
        intent.putExtra(EXTRA_REPEAT_MS, repeatIntervalMs);
        return PendingIntent.getBroadcast(context, notifId, intent, pendingIntentFlags());
    }

    private static PendingIntent buildActionPendingIntent(
        Context context,
        int notifId,
        String reminderId,
        String title,
        String body,
        String userAction,
        int slot,
        long repeatIntervalMs
    ) {
        Intent intent = new Intent(context, ReminderActionReceiver.class);
        intent.setAction(ACTION_BUTTON);
        intent.putExtra(EXTRA_NOTIF_ID, notifId);
        intent.putExtra(EXTRA_REMINDER_ID, reminderId);
        intent.putExtra(EXTRA_TITLE, title);
        intent.putExtra(EXTRA_BODY, body);
        intent.putExtra(EXTRA_USER_ACTION, userAction);
        intent.putExtra(EXTRA_REPEAT_MS, repeatIntervalMs);
        int requestCode = (notifId & 0x0FFFFFFF) * 10 + slot;
        return PendingIntent.getBroadcast(context, requestCode, intent, pendingIntentFlags());
    }

    private static int pendingIntentFlags() {
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return flags;
    }
}
