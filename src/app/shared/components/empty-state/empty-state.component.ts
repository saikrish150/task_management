import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { IconName } from '../../../core/models/navigation.model';
import { AppIconComponent } from '../icon/icon.component';

@Component({
  selector: 'app-empty-state',
  standalone: true,
  imports: [AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="empty-state sb-card">
      <div class="empty-state__icon">
        <app-icon [name]="icon()" [size]="24" />
      </div>
      <h3 class="empty-state__title">{{ title() }}</h3>
      <p class="empty-state__description">{{ description() }}</p>
      @if (actionLabel()) {
        <button type="button" class="sb-btn sb-btn--primary sb-btn--sm" (click)="action.emit()">
          @if (actionIcon()) {
            <app-icon [name]="actionIcon()!" [size]="15" />
          }
          <span>{{ actionLabel() }}</span>
        </button>
      }
    </div>
  `,
  styles: [
    `
      .empty-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
        padding: var(--space-10) var(--space-6);
        border-style: dashed;
        border-color: var(--border-default);

        &__icon {
          width: 48px;
          height: 48px;
          border-radius: var(--radius-md);
          background-color: var(--accent-soft);
          color: var(--accent-text);
          display: flex;
          align-items: center;
          justify-content: center;
          margin-bottom: var(--space-4);
        }

        &__title {
          font-size: 1rem;
          font-weight: 600;
          color: var(--text-primary);
          margin-bottom: var(--space-2);
        }

        &__description {
          font-size: 0.875rem;
          color: var(--text-secondary);
          max-width: 420px;
          line-height: 1.55;
          margin-bottom: var(--space-5);
        }
      }
    `
  ]
})
export class EmptyStateComponent {
  readonly icon = input<IconName>('sparkles');
  readonly title = input.required<string>();
  readonly description = input.required<string>();
  readonly actionLabel = input<string>('');
  readonly actionIcon = input<IconName | null>('plus');
  readonly action = output<void>();
}
