import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { AppIconComponent } from '../icon/icon.component';

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (confirm.active(); as dlg) {
      <div class="sb-modal-backdrop confirm-backdrop" (click)="confirm.respond(false)">
        <div
          class="sb-modal confirm-modal"
          role="alertdialog"
          aria-modal="true"
          [attr.aria-labelledby]="'confirm-title'"
          (click)="$event.stopPropagation()"
        >
          <div class="confirm-head">
            <span class="confirm-icon" [class.confirm-icon--danger]="dlg.danger">
              <app-icon [name]="dlg.danger ? 'alert-triangle' : 'info'" [size]="20" />
            </span>
            <div>
              <h2 id="confirm-title">{{ dlg.title }}</h2>
              <p>{{ dlg.message }}</p>
            </div>
          </div>

          <div class="sb-modal__actions">
            <button type="button" class="sb-btn sb-btn--ghost sb-btn--sm" (click)="confirm.respond(false)">
              {{ dlg.cancelLabel }}
            </button>
            <button
              type="button"
              class="sb-btn sb-btn--sm"
              [class.sb-btn--danger]="dlg.danger"
              [class.sb-btn--primary]="!dlg.danger"
              (click)="confirm.respond(true)"
            >
              {{ dlg.confirmLabel }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .confirm-backdrop {
        z-index: calc(var(--z-modal) + 10);
      }

      .confirm-modal {
        max-width: 420px;
      }

      .confirm-head {
        display: flex;
        align-items: flex-start;
        gap: var(--space-3);

        h2 {
          font-size: 1rem;
          font-weight: 600;
          margin-bottom: 4px;
        }

        p {
          font-size: 0.875rem;
          color: var(--text-secondary);
          line-height: 1.5;
        }
      }

      .confirm-icon {
        width: 38px;
        height: 38px;
        border-radius: var(--radius-sm);
        background: var(--accent-soft);
        color: var(--accent-text);
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;

        &--danger {
          background: var(--danger-soft);
          color: var(--danger);
        }
      }
    `
  ]
})
export class ConfirmDialogComponent {
  readonly confirm = inject(ConfirmDialogService);
}
