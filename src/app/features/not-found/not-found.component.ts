import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppIconComponent } from '../../shared/components/icon/icon.component';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterLink, AppIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="not-found sb-card">
      <div class="not-found__icon">
        <app-icon name="alert-circle" [size]="28" />
      </div>
      <h1>Page not found</h1>
      <p>The view you requested does not exist or has moved. Return to your Dashboard command center.</p>
      <a routerLink="/dashboard" class="sb-btn sb-btn--primary sb-btn--sm">
        <app-icon name="home" [size]="15" />
        <span>Back to Dashboard</span>
      </a>
    </div>
  `,
  styles: [
    `
      .not-found {
        max-width: 460px;
        margin: var(--space-12) auto;
        padding: var(--space-8) var(--space-6);
        text-align: center;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--space-3);

        &__icon {
          width: 52px;
          height: 52px;
          border-radius: var(--radius-md);
          background-color: var(--accent-soft);
          color: var(--accent-text);
          display: flex;
          align-items: center;
          justify-content: center;
        }

        h1 {
          font-size: 1.25rem;
          font-weight: 700;
        }

        p {
          font-size: 0.875rem;
          color: var(--text-secondary);
          margin-bottom: var(--space-2);
        }
      }
    `
  ]
})
export class NotFoundComponent {}
