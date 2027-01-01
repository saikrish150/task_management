import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconName } from '../../../core/models/navigation.model';
import { ToastService } from '../../../core/services/toast.service';
import { PageHeaderComponent } from '../page-header/page-header.component';
import { EmptyStateComponent } from '../empty-state/empty-state.component';
import { SkeletonLoaderComponent } from '../skeleton-loader/skeleton-loader.component';
import { AppIconComponent } from '../icon/icon.component';

@Component({
  selector: 'app-module-preview',
  standalone: true,
  imports: [
    RouterLink,
    PageHeaderComponent,
    EmptyStateComponent,
    SkeletonLoaderComponent,
    AppIconComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-page-header [title]="title()" [subtitle]="subtitle()">
      <div actions class="module-actions">
        <button type="button" class="sb-btn sb-btn--secondary sb-btn--sm" (click)="toggleSkeleton()">
          <app-icon name="sparkles" [size]="15" />
          <span>{{ showSkeleton() ? 'Show View' : 'Test Skeleton' }}</span>
        </button>
        <a routerLink="/dashboard" class="sb-btn sb-btn--ghost sb-btn--sm">
          <app-icon name="home" [size]="15" />
          <span>Dashboard</span>
        </a>
      </div>
    </app-page-header>

    @if (showSkeleton()) {
      <app-skeleton-loader variant="card" [count]="3" />
    } @else {
      <div class="module-grid">
        <app-empty-state
          [icon]="icon()"
          [title]="emptyTitle()"
          [description]="emptyDescription()"
          [actionLabel]="ctaLabel()"
          (action)="onAction()"
        />

        <section class="sb-card sb-card--padded module-roadmap">
          <div class="module-roadmap__head">
            <h2>Planned Capabilities</h2>
            <span class="sb-badge sb-badge--accent">{{ phaseLabel() }}</span>
          </div>
          <ul class="module-roadmap__list">
            @for (feature of features(); track feature) {
              <li>
                <app-icon name="check" [size]="15" class="module-roadmap__check" />
                <span>{{ feature }}</span>
              </li>
            }
          </ul>
        </section>
      </div>
    }
  `,
  styles: [
    `
      .module-actions {
        display: flex;
        align-items: center;
        gap: var(--space-2);
      }

      .module-grid {
        display: grid;
        grid-template-columns: 1.4fr 1fr;
        gap: var(--space-5);
        align-items: start;

        @media (max-width: 900px) {
          grid-template-columns: 1fr;
        }
      }

      .module-roadmap {
        &__head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: var(--space-2);
          margin-bottom: var(--space-4);

          h2 {
            font-size: 0.9375rem;
            font-weight: 600;
          }
        }

        &__list {
          display: flex;
          flex-direction: column;
          gap: var(--space-3);

          li {
            display: flex;
            align-items: flex-start;
            gap: var(--space-2);
            font-size: 0.875rem;
            color: var(--text-secondary);
            line-height: 1.45;
          }
        }

        &__check {
          color: var(--accent-text);
          margin-top: 2px;
        }
      }
    `
  ]
})
export class ModulePreviewComponent {
  private readonly toast = inject(ToastService);

  readonly title = input.required<string>();
  readonly subtitle = input.required<string>();
  readonly icon = input.required<IconName>();
  readonly phaseLabel = input.required<string>();
  readonly emptyTitle = input.required<string>();
  readonly emptyDescription = input.required<string>();
  readonly ctaLabel = input<string>('Preview Action');
  readonly features = input.required<string[]>();

  readonly showSkeleton = signal(false);

  toggleSkeleton(): void {
    this.showSkeleton.update((v) => !v);
  }

  onAction(): void {
    this.toast.info(
      `${this.title()} ready for ${this.phaseLabel()}`,
      'Routing and shell verified. Data persistence and CRUD arrive after Supabase Auth in Phase 2.'
    );
  }
}
