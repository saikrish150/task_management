import { Injectable, inject, signal } from '@angular/core';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Reminder, Task } from '../models/domain.model';
import { ToastService } from './toast.service';
import { addDays, formatShortDate, hashToNotificationId, isOverdueDate } from '../utils/date.util';

const OVERDUE_REPEAT_MS = 3 * 60 * 60 * 1000;
const OVERDUE_WEB_KEY = 'sb_overdue_nag_v1';
const OVERDUE_NATIVE_KEY = 'sb_overdue_native_v1';

export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';
export type NativeReminderActionType = 'snooze_1h' | 'snooze_2h' | 'snooze_1d' | 'complete';

export interface NativeReminderActionEvent {
  reminderId: string;
  action: NativeReminderActionType;
  nextTriggerMs: number;
  timestampMs?: number;
}

interface SecondBrainNotificationsPlugin {
  schedule(opts: {
    id: number;
    reminderId: string;
    title: string;
    body: string;
    triggerAtMs: number;
    repeatIntervalMs?: number;
  }): Promise<void>;
  cancel(opts: { id: number }): Promise<void>;
  showNow(opts: {
    id: number;
    reminderId: string;
    title: string;
    body: string;
    repeatIntervalMs?: number;
  }): Promise<void>;
  consumePendingActions(): Promise<{ actions: NativeReminderActionEvent[] }>;
  addListener(
    eventName: 'reminderAction',
    listenerFunc: (event: NativeReminderActionEvent) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

const SecondBrainNotifications = registerPlugin<SecondBrainNotificationsPlugin>('SecondBrainNotifications');

/**
 * Manages in-app reminder polling, Web Notifications API alerts, and native
 * Android local notifications with inline +1h / +2h / +1d / Done actions.
 */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly toast = inject(ToastService);
  private readonly firedReminderIds = new Set<string>();
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private getRemindersFn: (() => Reminder[]) | null = null;
  private getTasksFn: (() => Task[]) | null = null;
  private actionHandler: ((event: NativeReminderActionEvent) => Promise<void> | void) | null = null;
  private nativeListenersWired = false;

  readonly isNative = Capacitor.isNativePlatform();
  readonly permission = signal<NotificationPermissionState>(this.readInitialPermission());

  setActionHandler(handler: (event: NativeReminderActionEvent) => Promise<void> | void): void {
    this.actionHandler = handler;
    if (this.isNative && !this.nativeListenersWired) {
      this.nativeListenersWired = true;
      void SecondBrainNotifications.addListener('reminderAction', (event) => {
        void this.dispatchAction(event);
      }).catch(() => {});
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (!document.hidden) {
            void this.drainPendingNativeActions();
          }
        });
      }
    }
  }

  async drainPendingNativeActions(): Promise<void> {
    if (!this.isNative || !this.actionHandler) {
      return;
    }
    try {
      const res = await SecondBrainNotifications.consumePendingActions();
      for (const act of res.actions ?? []) {
        await this.dispatchAction(act);
      }
    } catch {
      // Ignore if custom plugin is unavailable in browser previews
    }
  }

  private async dispatchAction(event: NativeReminderActionEvent): Promise<void> {
    if (!this.actionHandler || !event?.reminderId || !event?.action) {
      return;
    }
    await this.actionHandler(event);
  }

  async requestPermission(): Promise<NotificationPermissionState> {
    if (this.isNative) {
      try {
        const res = await LocalNotifications.requestPermissions();
        const mapped: NotificationPermissionState =
          res.display === 'granted' ? 'granted' : res.display === 'denied' ? 'denied' : 'default';
        this.permission.set(mapped);
        return mapped;
      } catch {
        this.permission.set('unsupported');
        return 'unsupported';
      }
    }

    if (typeof window === 'undefined' || !('Notification' in window)) {
      this.permission.set('unsupported');
      return 'unsupported';
    }

    try {
      const result = await Notification.requestPermission();
      this.permission.set(result);
      return result;
    } catch {
      this.permission.set('default');
      return 'default';
    }
  }

  async refreshPermission(): Promise<NotificationPermissionState> {
    if (this.isNative) {
      try {
        const res = await LocalNotifications.checkPermissions();
        const mapped: NotificationPermissionState =
          res.display === 'granted' ? 'granted' : res.display === 'denied' ? 'denied' : 'default';
        this.permission.set(mapped);
        return mapped;
      } catch {
        this.permission.set('unsupported');
        return 'unsupported';
      }
    }

    const current = this.readInitialPermission();
    this.permission.set(current);
    return current;
  }

  startPolling(getReminders: () => Reminder[], getTasks?: () => Task[]): void {
    this.getRemindersFn = getReminders;
    if (getTasks) {
      this.getTasksFn = getTasks;
    }
    if (this.pollTimer) {
      return;
    }
    this.checkDueReminders();
    this.pollTimer = setInterval(() => this.checkDueReminders(), 30_000);
  }

  stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  checkDueReminders(): void {
    const now = Date.now();
    if (this.getRemindersFn) {
      const reminders = this.getRemindersFn();

      for (const r of reminders) {
        if (r.status === 'done') {
          continue;
        }
        const targetIso = r.status === 'snoozed' && r.snoozed_until ? r.snoozed_until : r.remind_at;
        const targetMs = new Date(targetIso).getTime();
        if (Number.isNaN(targetMs)) {
          continue;
        }
        const fireKey = `${r.id}:${targetIso}`;
        if (targetMs <= now && now - targetMs < 60 * 60 * 1000 && !this.firedReminderIds.has(fireKey)) {
          this.firedReminderIds.add(fireKey);
          this.toast.warning(`Reminder: ${r.title}`, r.note || 'Scheduled reminder is due now.');
          this.showBrowserNotification(r.title, r.note || 'Second Brain reminder is due.');
        }
      }
    }

    this.checkOverdueTasks(now);
  }

  private checkOverdueTasks(now: number): void {
    if (!this.getTasksFn) {
      return;
    }
    const reminders = this.getRemindersFn ? this.getRemindersFn() : [];
    const map = this.readNagMap(OVERDUE_WEB_KEY);
    const activeIds = new Set<string>();
    let changed = false;

    for (const t of this.getTasksFn()) {
      if (!isOverdueDate(t.due_date, t.status, t.due_time)) {
        continue;
      }
      activeIds.add(t.id);
      const dueKey = `${t.due_date ?? ''}|${t.due_time ?? ''}`;
      const linkedRemMs = this.latestLinkedReminderMs(t.id, reminders);
      const prev = map[t.id];

      // Avoid double-firing right after a linked task reminder already notified within the last 3h.
      if (linkedRemMs !== null && linkedRemMs <= now && now - linkedRemMs < OVERDUE_REPEAT_MS) {
        if (!prev || prev.dueKey !== dueKey || prev.lastFiredMs < linkedRemMs) {
          map[t.id] = { lastFiredMs: linkedRemMs, dueKey };
          changed = true;
        }
        continue;
      }

      const shouldFire = !prev || prev.dueKey !== dueKey || now - prev.lastFiredMs >= OVERDUE_REPEAT_MS;
      if (shouldFire) {
        map[t.id] = { lastFiredMs: now, dueKey };
        changed = true;
        const when = `${formatShortDate(t.due_date)}${t.due_time ? ' · ' + t.due_time.slice(0, 5) : ''}`;
        const body = `Due ${when} — repeating every 3 hours until completed.`;
        this.toast.error(`Overdue: ${t.title}`, body);
        this.showBrowserNotification(`Overdue: ${t.title}`, body);
      }
    }

    for (const id of Object.keys(map)) {
      if (!activeIds.has(id)) {
        delete map[id];
        changed = true;
      }
    }
    if (changed) {
      this.writeNagMap(OVERDUE_WEB_KEY, map);
    }
  }

  async syncAllNativeOverdueTasks(tasks: Task[], reminders: Reminder[] = []): Promise<void> {
    if (!this.isNative) {
      return;
    }
    const map = this.readNagMap(OVERDUE_NATIVE_KEY);
    const keepIds = new Set<string>();
    let changed = false;

    let granted = false;
    try {
      granted = (await this.refreshPermission()) === 'granted';
    } catch {
      return;
    }
    if (!granted) {
      return;
    }

    const now = Date.now();
    for (const t of tasks) {
      if (t.status === 'done' || !t.due_date) {
        continue;
      }
      keepIds.add(t.id);
      const linkedRemMs = this.latestLinkedReminderMs(t.id, reminders);
      const dueKey = `${t.due_date}|${t.due_time ?? ''}|${linkedRemMs ?? ''}`;
      const notifId = hashToNotificationId(`overdue:${t.id}`);
      const overdue = isOverdueDate(t.due_date, t.status, t.due_time);
      const prev = map[t.id];

      if (prev && prev.dueKey === dueKey && prev.armedState === (overdue ? 'overdue' : 'future')) {
        continue;
      }

      let triggerAtMs: number;
      if (overdue) {
        if (linkedRemMs !== null && linkedRemMs <= now && now - linkedRemMs < OVERDUE_REPEAT_MS) {
          triggerAtMs = linkedRemMs + OVERDUE_REPEAT_MS;
        } else if (linkedRemMs !== null && linkedRemMs > now) {
          triggerAtMs = linkedRemMs + OVERDUE_REPEAT_MS;
        } else {
          triggerAtMs = now + 3_000;
        }
      } else {
        const isoDate = t.due_date.slice(0, 10);
        const dueDateTime = t.due_time
          ? new Date(`${isoDate}T${t.due_time.slice(0, 5)}:00`)
          : new Date(`${addDays(isoDate, 1)}T00:00:00`);
        if (Number.isNaN(dueDateTime.getTime())) {
          continue;
        }
        // If a linked reminder already fires for this task, start the 3h overdue nag 3h after it instead of 1 min later.
        triggerAtMs =
          linkedRemMs !== null
            ? Math.max(dueDateTime.getTime(), linkedRemMs) + OVERDUE_REPEAT_MS
            : dueDateTime.getTime() + 60_000;
      }

      const when = `${formatShortDate(t.due_date)}${t.due_time ? ' · ' + t.due_time.slice(0, 5) : ''}`;
      try {
        await SecondBrainNotifications.schedule({
          id: notifId,
          reminderId: `overdue:${t.id}`,
          title: `Overdue: ${t.title}`,
          body: `Due ${when} — repeats every 3h until Done.`,
          triggerAtMs,
          repeatIntervalMs: OVERDUE_REPEAT_MS
        });
        map[t.id] = { lastFiredMs: now, dueKey, armedState: overdue ? 'overdue' : 'future' };
        changed = true;
      } catch {
        // Ignore native scheduling errors
      }
    }

    for (const id of Object.keys(map)) {
      if (!keepIds.has(id)) {
        try {
          await SecondBrainNotifications.cancel({ id: hashToNotificationId(`overdue:${id}`) });
        } catch {
          // Ignore cancel errors
        }
        delete map[id];
        changed = true;
      }
    }
    if (changed) {
      this.writeNagMap(OVERDUE_NATIVE_KEY, map);
    }
  }

  async clearNativeOverdueTask(taskId: string): Promise<void> {
    const webMap = this.readNagMap(OVERDUE_WEB_KEY);
    if (webMap[taskId]) {
      delete webMap[taskId];
      this.writeNagMap(OVERDUE_WEB_KEY, webMap);
    }
    const nativeMap = this.readNagMap(OVERDUE_NATIVE_KEY);
    if (nativeMap[taskId]) {
      delete nativeMap[taskId];
      this.writeNagMap(OVERDUE_NATIVE_KEY, nativeMap);
    }
    if (!this.isNative) {
      return;
    }
    try {
      await SecondBrainNotifications.cancel({ id: hashToNotificationId(`overdue:${taskId}`) });
    } catch {
      // Ignore cancel errors
    }
  }

  async scheduleNativeReminder(reminder: Reminder): Promise<void> {
    if (!this.isNative || reminder.status === 'done') {
      return;
    }
    const targetIso =
      reminder.status === 'snoozed' && reminder.snoozed_until
        ? reminder.snoozed_until
        : reminder.remind_at;
    const at = new Date(targetIso);
    if (Number.isNaN(at.getTime()) || at.getTime() <= Date.now()) {
      return;
    }

    try {
      const perm = await this.refreshPermission();
      if (perm !== 'granted') {
        return;
      }
      await SecondBrainNotifications.schedule({
        id: hashToNotificationId(reminder.id),
        reminderId: reminder.id,
        title: reminder.title,
        body: reminder.note || 'Second Brain reminder is due.',
        triggerAtMs: at.getTime()
      });
    } catch {
      // Ignore native scheduling errors in unsupported WebView environments
    }
  }

  async cancelNativeReminder(reminderId: string): Promise<void> {
    if (!this.isNative) {
      return;
    }
    const id = hashToNotificationId(reminderId);
    try {
      await SecondBrainNotifications.cancel({ id });
    } catch {
      // Ignore cancellation errors
    }
    try {
      await LocalNotifications.cancel({ notifications: [{ id }] });
    } catch {
      // Clean up legacy plugin alarms if present
    }
  }

  async showTestNativeReminder(reminder: Reminder): Promise<void> {
    if (!this.isNative) {
      return;
    }
    const perm = await this.refreshPermission();
    if (perm !== 'granted') {
      await this.requestPermission();
    }
    await SecondBrainNotifications.showNow({
      id: hashToNotificationId(reminder.id),
      reminderId: reminder.id,
      title: reminder.title,
      body: reminder.note || 'Tap +1h, +2h, +1d, or Done.'
    });
  }

  async syncAllNativeReminders(reminders: Reminder[]): Promise<void> {
    if (!this.isNative) {
      return;
    }
    for (const r of reminders) {
      if (r.status === 'done') {
        await this.cancelNativeReminder(r.id);
      } else {
        await this.scheduleNativeReminder(r);
      }
    }
  }

  private showBrowserNotification(title: string, body: string): void {
    if (this.isNative || typeof window === 'undefined' || !('Notification' in window)) {
      return;
    }
    if (Notification.permission === 'granted') {
      try {
        new Notification(title, {
          body,
          icon: '/icons/icon-192x192.png'
        });
      } catch {
        // Some browsers require service worker notifications in background tabs
      }
    }
  }

  private latestLinkedReminderMs(taskId: string, reminders: Reminder[]): number | null {
    let latest: number | null = null;
    for (const r of reminders) {
      if (r.status === 'done' || r.entity_type !== 'task' || r.entity_id !== taskId) {
        continue;
      }
      const iso = r.status === 'snoozed' && r.snoozed_until ? r.snoozed_until : r.remind_at;
      const ms = new Date(iso).getTime();
      if (!Number.isNaN(ms) && (latest === null || ms > latest)) {
        latest = ms;
      }
    }
    return latest;
  }

  private readNagMap(key: string): Record<string, { lastFiredMs: number; dueKey: string; armedState?: string }> {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as Record<string, { lastFiredMs: number; dueKey: string; armedState?: string }>) : {};
    } catch {
      return {};
    }
  }

  private writeNagMap(key: string, map: Record<string, { lastFiredMs: number; dueKey: string; armedState?: string }>): void {
    try {
      localStorage.setItem(key, JSON.stringify(map));
    } catch {
      // Ignore storage quota issues
    }
  }

  private readInitialPermission(): NotificationPermissionState {
    if (this.isNative) {
      return 'default';
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return Notification.permission;
  }
}
