import { Injectable, signal } from '@angular/core';
import { ToastMessage, ToastType } from '../models/toast.model';

/**
 * Global signal-based toast notification service with automatic dismissal.
 */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  readonly toasts = signal<ToastMessage[]>([]);

  show(type: ToastType, title: string, description?: string, durationMs = 3600): string {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const toast: ToastMessage = { id, type, title, description, durationMs };

    this.toasts.update((list) => [...list.slice(-3), toast]);

    if (durationMs > 0) {
      const timer = setTimeout(() => this.dismiss(id), durationMs);
      this.timers.set(id, timer);
    }

    return id;
  }

  success(title: string, description?: string): string {
    return this.show('success', title, description);
  }

  info(title: string, description?: string): string {
    return this.show('info', title, description);
  }

  warning(title: string, description?: string): string {
    return this.show('warning', title, description);
  }

  error(title: string, description?: string): string {
    return this.show('error', title, description, 5000);
  }

  dismiss(id: string): void {
    const timer = this.timers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(id);
    }
    this.toasts.update((list) => list.filter((item) => item.id !== id));
  }

  clearAll(): void {
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers.clear();
    this.toasts.set([]);
  }
}
