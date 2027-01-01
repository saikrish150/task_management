import { Injectable, inject, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Reminder } from '../models/domain.model';
import { ToastService } from './toast.service';
import { hashToNotificationId } from '../utils/date.util';

export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

/**
 * Manages in-app reminder polling, Web Notifications API alerts, and native
 * Android local notifications via Capacitor Local Notifications plugin.
 */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly toast = inject(ToastService);
  private readonly firedReminderIds = new Set<string>();
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private getRemindersFn: (() => Reminder[]) | null = null;

  readonly isNative = Capacitor.isNativePlatform();
  readonly permission = signal<NotificationPermissionState>(this.readInitialPermission());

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

  startPolling(getReminders: () => Reminder[]): void {
    this.getRemindersFn = getReminders;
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
    if (!this.getRemindersFn) {
      return;
    }
    const now = Date.now();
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
        this.showBrowserNotification(r);
      }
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
      await LocalNotifications.schedule({
        notifications: [
          {
            id: hashToNotificationId(reminder.id),
            title: reminder.title,
            body: reminder.note || 'Second Brain reminder is due.',
            schedule: { at, allowWhileIdle: true }
          }
        ]
      });
    } catch {
      // Ignore native scheduling errors in unsupported WebView environments
    }
  }

  async cancelNativeReminder(reminderId: string): Promise<void> {
    if (!this.isNative) {
      return;
    }
    try {
      await LocalNotifications.cancel({
        notifications: [{ id: hashToNotificationId(reminderId) }]
      });
    } catch {
      // Ignore cancellation errors
    }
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

  private showBrowserNotification(reminder: Reminder): void {
    if (this.isNative || typeof window === 'undefined' || !('Notification' in window)) {
      return;
    }
    if (Notification.permission === 'granted') {
      try {
        new Notification(reminder.title, {
          body: reminder.note || 'Second Brain reminder is due.',
          icon: '/icons/icon-192x192.png'
        });
      } catch {
        // Some browsers require service worker notifications in background tabs
      }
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
