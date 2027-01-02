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
        long triggerAtMs = optLong(call, "triggerAtMs", 0L);
        long repeatIntervalMs = optLong(call, "repeatIntervalMs", 0L);

        if (id == null || reminderId == null || reminderId.isEmpty() || triggerAtMs <= 0L) {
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
            repeatIntervalMs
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
    public void clearAllAlarms(PluginCall call) {
        ReminderNotificationHelper.clearAllAlarms(getContext());
        call.resolve();
    }

    @PluginMethod
    public void showNow(PluginCall call) {
        Integer id = call.getInt("id", 1001);
        String reminderId = call.getString("reminderId", "test-reminder");
        String title = call.getString("title", "Second Brain Reminder");
        String body = call.getString("body", "Tap +1h, +2h, +1d, or Done.");
        long repeatIntervalMs = optLong(call, "repeatIntervalMs", 0L);
        ReminderNotificationHelper.showNotification(
            getContext(),
            id != null ? id : 1001,
            reminderId,
            title,
            body,
            repeatIntervalMs
        );
        call.resolve();
    }

    @PluginMethod
    public void peekPendingActions(PluginCall call) {
        JSONArray queue = ReminderNotificationHelper.peekPendingActions(getContext());
        JSObject result = new JSObject();
        result.put("actions", toJSArray(queue));
        call.resolve(result);
    }

    @PluginMethod
    public void clearPendingActions(PluginCall call) {
        JSArray ids = call.getArray("ids");
        ReminderNotificationHelper.clearPendingActions(getContext(), ids);
        call.resolve();
    }

    @PluginMethod
    public void consumePendingActions(PluginCall call) {
        JSONArray queue = ReminderNotificationHelper.consumePendingActions(getContext());
        JSObject result = new JSObject();
        result.put("actions", toJSArray(queue));
        call.resolve(result);
    }

    private static long optLong(PluginCall call, String name, long defaultValue) {
        Object value = call.getData().opt(name);
        if (value instanceof Number) {
            return ((Number) value).longValue();
        }
        return defaultValue;
    }

    private static JSArray toJSArray(JSONArray array) {
        try {
            return new JSArray(array.toString());
        } catch (Exception ex) {
            return new JSArray();
        }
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
