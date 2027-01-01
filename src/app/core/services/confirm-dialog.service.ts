import { Injectable, signal } from '@angular/core';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface ActiveConfirm extends ConfirmOptions {
  resolve: (accepted: boolean) => void;
}

/**
 * Promise-based confirmation dialog service used across all destructive delete actions.
 */
@Injectable({ providedIn: 'root' })
export class ConfirmDialogService {
  readonly active = signal<ActiveConfirm | null>(null);

  ask(options: ConfirmOptions): Promise<boolean> {
    const previous = this.active();
    if (previous) {
      previous.resolve(false);
    }

    return new Promise<boolean>((resolve) => {
      this.active.set({
        confirmLabel: 'Delete',
        cancelLabel: 'Cancel',
        danger: true,
        ...options,
        resolve
      });
    });
  }

  respond(accepted: boolean): void {
    const current = this.active();
    if (!current) {
      return;
    }
    this.active.set(null);
    current.resolve(accepted);
  }
}
