package com.secondbrain.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Triggered by AlarmManager when a scheduled reminder reaches its due time.
 */
public class ReminderPublisher extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) {
            return;
        }
        if (intent.getAction() != null && !ReminderNotificationHelper.ACTION_PUBLISH.equals(intent.getAction())) {
            return;
        }
        int notifId = intent.getIntExtra(ReminderNotificationHelper.EXTRA_NOTIF_ID, 0);
        String reminderId = intent.getStringExtra(ReminderNotificationHelper.EXTRA_REMINDER_ID);
        String title = intent.getStringExtra(ReminderNotificationHelper.EXTRA_TITLE);
        String body = intent.getStringExtra(ReminderNotificationHelper.EXTRA_BODY);
        long repeatIntervalMs = intent.getLongExtra(ReminderNotificationHelper.EXTRA_REPEAT_MS, 0L);

        if (reminderId == null || reminderId.isEmpty()) {
            return;
        }
        if (repeatIntervalMs <= 0L) {
            ReminderNotificationHelper.removePersistedAlarm(context, notifId);
        }
        ReminderNotificationHelper.showNotification(context, notifId, reminderId, title, body, repeatIntervalMs);
        if (repeatIntervalMs > 0L) {
            ReminderNotificationHelper.scheduleAlarm(
                context,
                notifId,
                reminderId,
                title,
                body,
                System.currentTimeMillis() + repeatIntervalMs,
                repeatIntervalMs
            );
        }
    }
}
