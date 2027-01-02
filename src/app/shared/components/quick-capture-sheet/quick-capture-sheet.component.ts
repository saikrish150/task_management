import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { CaptureIntent, LayoutService } from '../../../core/services/layout.service';
import { IconName } from '../../../core/models/navigation.model';
import { AppIconComponent } from '../icon/icon.component';

interface CaptureOption {
  id: CaptureIntent;
  label: string;
  description: string;
  icon: IconName;
}

const CAPTURE_OPTIONS: CaptureOption[] = [
  {
    id: 'task',
    label: 'New Task',
    description: 'Open popup with priority cards, reminder, note & subtasks',
    icon: 'check-square'
  },
  {
    id: 'habit',
    label: 'New Habit',
    description: 'Track a daily check-in habit and streak',
    icon: 'flame'
  },
  {
    id: 'goal',
    label: 'New Goal',
    description: 'Create an outcome with measurable sub-goals',
    icon: 'target'
  },
  {
    id: 'reminder',
    label: 'New Reminder',
    description: 'Schedule a timed alert or follow-up',
    icon: 'bell'
  },
  {
    id: 'note',
    label: 'New Note',
    description: 'Write markdown notes with tags and area links',
    icon: 'file-text'
  },
  {
    id: 'drawing',
    label: 'New Drawing Note',
    description: 'Open sketch canvas directly for diagrams & notes',
    icon: 'pen-tool'
  }
];

@Component({
  selector: 'app-quick-capture-sheet',
  standalone: true,
  imports: [AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (layout.quickCaptureOpen()) {
      <div class="capture-backdrop" (click)="layout.closeQuickCapture()">
        <div
          class="capture-dialog sb-card"
          role="dialog"
          aria-modal="true"
          aria-label="Quick Capture"
          (click)="$event.stopPropagation()"
        >
          <div class="capture-dialog__header">
            <div>
              <h2>Quick Capture</h2>
              <p>Jump straight into creating an item across your Second Brain.</p>
            </div>
            <button
              type="button"
              class="sb-btn sb-btn--ghost sb-btn--icon"
              aria-label="Close Quick Capture"
              (click)="layout.closeQuickCapture()"
            >
              <app-icon name="x" [size]="18" />
            </button>
          </div>

          <div class="capture-dialog__grid">
            @for (option of options; track option.id) {
              <button
                type="button"
                class="capture-option sb-card sb-card--interactive"
                (click)="selectOption(option)"
              >
                <span class="capture-option__icon">
                  <app-icon [name]="option.icon" [size]="18" />
                </span>
                <span class="capture-option__text">
                  <span class="capture-option__title">{{ option.label }}</span>
                  <span class="capture-option__desc">{{ option.description }}</span>
                </span>
                <app-icon name="arrow-right" [size]="15" class="capture-option__arrow" />
              </button>
            }
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .capture-backdrop {
        position: fixed;
        top: 0;
        right: 0;
        bottom: 0;
        left: 0;
        z-index: var(--z-modal);
        background-color: var(--backdrop);
        backdrop-filter: blur(8px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: var(--space-4);
      }

      .capture-dialog {
        width: 100%;
        max-width: 520px;
        padding: var(--space-5);
        background-color: var(--bg-glass);
        backdrop-filter: blur(18px);
        border: 1px solid var(--border-default);
        border-radius: var(--radius-lg);
        box-shadow: var(--shadow-lg);
        animation: capture-in 170ms var(--ease-out);

        &__header {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: var(--space-3);
          margin-bottom: var(--space-4);

          h2 {
            font-size: 1.0625rem;
            font-weight: 600;
          }

          p {
            margin-top: 2px;
            font-size: 0.8125rem;
            color: var(--text-secondary);
          }
        }

        &__grid {
          display: flex;
          flex-direction: column;
        }
      }

      .capture-option {
        display: flex;
        align-items: center;
        padding: 12px 14px;
        text-align: left;
        background-color: var(--bg-subtle);

        & + .capture-option {
          margin-top: 8px;
        }

        &:hover .capture-option__arrow {
          color: var(--accent-text);
          transform: translateX(2px);
        }

        &__icon {
          width: 36px;
          height: 36px;
          margin-right: 12px;
          border-radius: var(--radius-sm);
          background-color: var(--accent-soft);
          color: var(--accent-text);
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
        }

        &__text {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
        }

        &__title {
          font-size: 0.875rem;
          font-weight: 600;
          color: var(--text-primary);
        }

        &__desc {
          font-size: 0.75rem;
          color: var(--text-secondary);
        }

        &__arrow {
          color: var(--text-muted);
          transition: color var(--transition-fast), transform var(--transition-fast);
        }
      }

      @keyframes capture-in {
        from {
          opacity: 0;
          transform: scale(0.97) translateY(6px);
        }
        to {
          opacity: 1;
          transform: scale(1) translateY(0);
        }
      }
    `
  ]
})
export class QuickCaptureSheetComponent {
  readonly layout = inject(LayoutService);
  readonly options = CAPTURE_OPTIONS;

  selectOption(option: CaptureOption): void {
    this.layout.openCapture(option.id);
  }
}
