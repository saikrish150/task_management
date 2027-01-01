import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastService } from '../../../core/services/toast.service';
import { AppIconComponent } from '../icon/icon.component';
import { IconName } from '../../../core/models/navigation.model';
import { ToastType } from '../../../core/models/toast.model';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  imports: [AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="toast-stack" role="region" aria-label="Notifications" aria-live="polite">
      @for (toast of toastService.toasts(); track toast.id) {
        <div class="toast" [class]="'toast toast--' + toast.type">
          <div class="toast__icon">
            <app-icon [name]="iconFor(toast.type)" [size]="17" />
          </div>
          <div class="toast__body">
            <p class="toast__title">{{ toast.title }}</p>
            @if (toast.description) {
              <p class="toast__desc">{{ toast.description }}</p>
            }
          </div>
          <button
            type="button"
            class="toast__close"
            aria-label="Dismiss notification"
            (click)="toastService.dismiss(toast.id)"
          >
            <app-icon name="x" [size]="15" />
          </button>
        </div>
      }
    </div>
  `,
  styles: [
    `
      .toast-stack {
        position: fixed;
        right: var(--space-5);
        bottom: var(--space-5);
        z-index: var(--z-toast);
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
        max-width: 380px;
        width: calc(100vw - 32px);
        pointer-events: none;
      }

      @media (max-width: 767px) {
        .toast-stack {
          right: var(--space-4);
          bottom: calc(var(--mobile-nav-height) + 22px + env(safe-area-inset-bottom, 0px));
        }
      }

      .toast {
        pointer-events: auto;
        display: flex;
        align-items: flex-start;
        gap: var(--space-3);
        padding: var(--space-3) var(--space-4);
        background-color: var(--bg-glass);
        backdrop-filter: blur(16px);
        border: 1px solid var(--border-default);
        border-radius: var(--radius-md);
        box-shadow: var(--shadow-lg);
        animation: toast-enter 200ms var(--ease-out);

        &__icon {
          display: flex;
          align-items: center;
          justify-content: center;
          width: 28px;
          height: 28px;
          border-radius: var(--radius-sm);
          flex-shrink: 0;
        }

        &--success .toast__icon {
          background-color: var(--accent-soft);
          color: var(--accent-text);
        }

        &--info .toast__icon {
          background-color: var(--accent-soft);
          color: var(--accent-text);
        }

        &--warning .toast__icon {
          background-color: var(--warning-soft);
          color: var(--warning);
        }

        &--error .toast__icon {
          background-color: var(--danger-soft);
          color: var(--danger);
        }

        &__body {
          flex: 1;
          min-width: 0;
        }

        &__title {
          font-size: 0.875rem;
          font-weight: 600;
          color: var(--text-primary);
          line-height: 1.35;
        }

        &__desc {
          margin-top: 2px;
          font-size: 0.8125rem;
          color: var(--text-secondary);
          line-height: 1.4;
        }

        &__close {
          color: var(--text-muted);
          padding: 4px;
          border-radius: var(--radius-xs);
          transition: color var(--transition-fast), background-color var(--transition-fast);

          &:hover {
            color: var(--text-primary);
            background-color: var(--bg-hover);
          }
        }
      }

      @keyframes toast-enter {
        from {
          opacity: 0;
          transform: translateY(10px) scale(0.97);
        }
        to {
          opacity: 1;
          transform: translateY(0) scale(1);
        }
      }
    `
  ]
})
export class ToastContainerComponent {
  readonly toastService = inject(ToastService);

  iconFor(type: ToastType): IconName {
    switch (type) {
      case 'success':
        return 'check';
      case 'warning':
        return 'alert-triangle';
      case 'error':
        return 'alert-circle';
      default:
        return 'info';
    }
  }
}
