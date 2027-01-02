package com.secondbrain.app;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;

/**
 * Custom Capacitor plugin exposing rich reminder notifications with 4 direct
 * shade buttons (+1h, +2h, +1d, Done) and reliable background action queueing.
 */
@CapacitorPlugin(name = "SecondBrainNotifications")
public class SecondBrainNotificationPlugin extends Plugin {

    private static volatile SecondBrainNotificationPlugin activeInstance;
    private static volatile boolean isResumed = false;

    @Override
    public void load() {
        activeInstance = this;
        ReminderNotificationHelper.ensureChannel(getContext());
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        isResumed = true;
    }

    @Override
    protected void handleOnPause() {
        isResumed = false;
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        isResumed = false;
        if (activeInstance == this) {
            activeInstance = null;
        }
        super.handleOnDestroy();
    }

    @PluginMethod
    public void schedule(PluginCall call) {
        Integer id = call.getInt("id");
        String reminderId = call.getString("reminderId", "");
        String title = call.getString("title", "Second Brain Reminder");
        String body = call.getString("body", "Scheduled reminder is due.");
        Long triggerAtMs = call.getLong("triggerAtMs", 0L);
        Long repeatIntervalMs = call.getLong("repeatIntervalMs", 0L);

        if (id == null || reminderId == null || reminderId.isEmpty() || triggerAtMs == null || triggerAtMs <= 0L) {
            call.reject("Missing required notification scheduling fields.");
            return;
        }
        ReminderNotificationHelper.scheduleAlarm(
            getContext(),
            id,
            reminderId,
            title,
            body,
            triggerAtMs,
            repeatIntervalMs != null ? repeatIntervalMs : 0L
        );
        call.resolve();
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        Integer id = call.getInt("id");
        if (id != null) {
            ReminderNotificationHelper.cancelAlarm(getContext(), id);
        }
        call.resolve();
    }

    @PluginMethod
    public void showNow(PluginCall call) {
        Integer id = call.getInt("id", 1001);
        String reminderId = call.getString("reminderId", "test-reminder");
        String title = call.getString("title", "Second Brain Reminder");
        String body = call.getString("body", "Tap +1h, +2h, +1d, or Done.");
        Long repeatIntervalMs = call.getLong("repeatIntervalMs", 0L);
        ReminderNotificationHelper.showNotification(
            getContext(),
            id != null ? id : 1001,
            reminderId,
            title,
            body,
            repeatIntervalMs != null ? repeatIntervalMs : 0L
        );
        call.resolve();
    }

    @PluginMethod
    public void consumePendingActions(PluginCall call) {
        JSONArray queue = ReminderNotificationHelper.consumePendingActions(getContext());
        JSObject result = new JSObject();
        try {
            result.put("actions", JSArray.from(queue));
        } catch (Exception ex) {
            result.put("actions", new JSArray());
        }
        call.resolve(result);
    }

    public static boolean emitActionIfAlive(String reminderId, String action, long nextTriggerMs) {
        SecondBrainNotificationPlugin instance = activeInstance;
        if (instance == null || !isResumed || !instance.hasListeners("reminderAction")) {
            return false;
        }
        JSObject payload = new JSObject();
        payload.put("reminderId", reminderId);
        payload.put("action", action);
        payload.put("nextTriggerMs", nextTriggerMs);
        instance.notifyListeners("reminderAction", payload);
        return true;
    }
}
