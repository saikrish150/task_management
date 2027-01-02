package com.secondbrain.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.widget.Toast;

/**
 * Handles inline notification button taps (+1h, +2h, +1d, Done) directly from
 * the Android shade without forcing the user to open the app.
 */
public class ReminderActionReceiver extends BroadcastReceiver {

    private static final long ONE_HOUR_MS = 60L * 60L * 1000L;
    private static final long TWO_HOURS_MS = 2L * ONE_HOUR_MS;
    private static final long ONE_DAY_MS = 24L * ONE_HOUR_MS;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) {
            return;
        }
        int notifId = intent.getIntExtra(ReminderNotificationHelper.EXTRA_NOTIF_ID, 0);
        String reminderId = intent.getStringExtra(ReminderNotificationHelper.EXTRA_REMINDER_ID);
        String title = intent.getStringExtra(ReminderNotificationHelper.EXTRA_TITLE);
        String body = intent.getStringExtra(ReminderNotificationHelper.EXTRA_BODY);
        String userAction = intent.getStringExtra(ReminderNotificationHelper.EXTRA_USER_ACTION);
        long repeatIntervalMs = intent.getLongExtra(ReminderNotificationHelper.EXTRA_REPEAT_MS, 0L);

        if (reminderId == null || reminderId.isEmpty() || userAction == null) {
            return;
        }

        ReminderNotificationHelper.cancelAlarm(context, notifId);

        long nextTriggerMs = 0L;
        String toastMsg = null;

        if (ReminderNotificationHelper.USER_ACTION_SNOOZE_1H.equals(userAction)) {
            nextTriggerMs = System.currentTimeMillis() + ONE_HOUR_MS;
            toastMsg = "Snoozed 1 hour";
        } else if (ReminderNotificationHelper.USER_ACTION_SNOOZE_2H.equals(userAction)) {
            nextTriggerMs = System.currentTimeMillis() + TWO_HOURS_MS;
            toastMsg = "Snoozed 2 hours";
        } else if (ReminderNotificationHelper.USER_ACTION_SNOOZE_1D.equals(userAction)) {
            nextTriggerMs = System.currentTimeMillis() + ONE_DAY_MS;
            toastMsg = "Snoozed 1 day";
        } else if (ReminderNotificationHelper.USER_ACTION_COMPLETE.equals(userAction)) {
            toastMsg = "Reminder marked complete";
        }

        if (nextTriggerMs > 0L) {
            ReminderNotificationHelper.scheduleAlarm(
                context,
                notifId,
                reminderId,
                title,
                body,
                nextTriggerMs,
                repeatIntervalMs
            );
        }

        boolean deliveredLive = SecondBrainNotificationPlugin.emitActionIfAlive(
            reminderId,
            userAction,
            nextTriggerMs
        );
        if (!deliveredLive) {
            ReminderNotificationHelper.enqueuePendingAction(context, reminderId, userAction, nextTriggerMs);
        }

        if (toastMsg != null) {
            Toast.makeText(context, toastMsg, Toast.LENGTH_SHORT).show();
        }
    }
}
