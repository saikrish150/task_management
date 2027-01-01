import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-skeleton-loader',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (variant() === 'stats') {
      <div class="skeleton-grid skeleton-grid--stats">
        @for (item of items(); track item) {
          <div class="sb-card sb-card--padded skeleton-stat">
            <div class="sb-skeleton skeleton-line skeleton-line--sm"></div>
            <div class="sb-skeleton skeleton-line skeleton-line--lg"></div>
            <div class="sb-skeleton skeleton-line skeleton-line--md"></div>
          </div>
        }
      </div>
    } @else if (variant() === 'list') {
      <div class="skeleton-list">
        @for (item of items(); track item) {
          <div class="sb-card skeleton-row">
            <div class="sb-skeleton skeleton-circle"></div>
            <div class="skeleton-row__lines">
              <div class="sb-skeleton skeleton-line skeleton-line--md"></div>
              <div class="sb-skeleton skeleton-line skeleton-line--sm"></div>
            </div>
          </div>
        }
      </div>
    } @else {
      <div class="skeleton-grid">
        @for (item of items(); track item) {
          <div class="sb-card sb-card--padded skeleton-card">
            <div class="sb-skeleton skeleton-line skeleton-line--md"></div>
            <div class="sb-skeleton skeleton-line skeleton-line--full"></div>
            <div class="sb-skeleton skeleton-line skeleton-line--sm"></div>
          </div>
        }
      </div>
    }
  `,
  styles: [
    `
      .skeleton-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
        gap: var(--space-4);

        &--stats {
          grid-template-columns: repeat(4, minmax(0, 1fr));

          @media (max-width: 1023px) {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }

          @media (max-width: 540px) {
            grid-template-columns: 1fr;
          }
        }
      }

      .skeleton-list {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }

      .skeleton-stat,
      .skeleton-card {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
      }

      .skeleton-row {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        padding: var(--space-4);

        &__lines {
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: var(--space-2);
        }
      }

      .skeleton-circle {
        width: 24px;
        height: 24px;
        border-radius: var(--radius-full);
        flex-shrink: 0;
      }

      .skeleton-line {
        height: 12px;

        &--sm {
          width: 38%;
        }

        &--md {
          width: 64%;
        }

        &--lg {
          width: 48%;
          height: 26px;
        }

        &--full {
          width: 100%;
        }
      }
    `
  ]
})
export class SkeletonLoaderComponent {
  readonly variant = input<'card' | 'list' | 'stats'>('card');
  readonly count = input<number>(3);

  readonly items = computed(() => Array.from({ length: this.count() }, (_, index) => index));
}
